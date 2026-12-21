"""FastAPI + Pipecat WebSocket server for Meridian local voice access."""

from __future__ import annotations

import asyncio
import time
import uuid
from dataclasses import dataclass
from typing import Any, Literal

from fastapi import FastAPI, HTTPException, WebSocket
from fastapi.middleware.cors import CORSMiddleware
from pipecat.audio.vad.silero import SileroVADAnalyzer
from pipecat.audio.vad.vad_analyzer import VADParams
from pipecat.frames.frames import InputTextRawFrame, LLMMessagesAppendFrame, LLMRunFrame
from pipecat.pipeline.pipeline import Pipeline
from pipecat.pipeline.runner import PipelineRunner
from pipecat.pipeline.task import PipelineParams, PipelineTask
from pipecat.processors.aggregators.llm_context import LLMContext
from pipecat.processors.aggregators.llm_response_universal import (
    AssistantTurnStoppedMessage,
    LLMContextAggregatorPair,
    LLMUserAggregatorParams,
    UserTurnMessageAddedMessage,
)
from pipecat.turns.user_stop import SpeechTimeoutUserTurnStopStrategy
from pipecat.turns.user_turn_strategies import UserTurnStrategies
from pipecat.processors.frameworks.rtvi import (
    RTVIObserver,
    RTVIProcessor,
)
from pipecat.serializers.protobuf import ProtobufFrameSerializer
from pipecat.transports.websocket.fastapi import (
    FastAPIWebsocketParams,
    FastAPIWebsocketTransport,
)
from pydantic import BaseModel

from config import VoiceConfig, _normalize_language, build_live_llm, build_live_vocab, build_llm, build_stt, build_tts, get_config
from meridian_client import MeridianApiError, MeridianClient
from tools import MeridianTools, build_system_prompt

TICKET_TTL_SECS = 60.0


@dataclass
class Ticket:
    token: str
    summary: dict[str, Any]
    expires_at: float
    language: str = "auto"


class ConnectBody(BaseModel):
    token: str
    language: Literal["auto", "bn", "en"] | None = None


def create_voice_app(cfg: VoiceConfig | None = None) -> FastAPI:
    config = cfg or get_config()
    tickets: dict[str, Ticket] = {}

    app = FastAPI(title="Meridian Voice Sidecar")
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[
            "http://localhost:5173",
            "http://127.0.0.1:5173",
            "http://localhost:8787",
            "http://127.0.0.1:8787",
        ],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.get("/voice/health")
    async def health():
        active_stt = config.active_stt_backend
        stt_model = config.gemini_stt_model if active_stt == "gemini" else config.whisper_model
        active_tts = "piper" if config.tts_backend == "gemini" and not config.gemini_api_key else config.tts_backend
        tts_model = config.gemini_tts_model if active_tts == "gemini" else config.piper_voice
        return {
            "ok": True,
            "mode": "gemini_live" if config.use_gemini_live else "pipeline",
            "liveModel": config.gemini_live_model,
            "liveVoice": config.gemini_live_voice,
            "stt": active_stt,
            "sttModel": stt_model,
            "whisperModel": config.whisper_model,
            "language": config.whisper_language,
            "tts": active_tts,
            "ttsModel": tts_model,
            "fastTts": config.fast_tts,
            "banglaTtsVoice": config.edge_bn_voice,
            "llmModel": config.llm_model,
            "geminiTtsConfigured": bool(config.gemini_api_key),
            "llmConfigured": config.llm_configured,
        }

    @app.post("/voice/connect")
    async def connect(body: ConnectBody):
        if not config.llm_configured:
            raise HTTPException(
                status_code=503,
                detail="No LLM is configured in .env.local (LLM_BASE_URL, LLM_API_KEY, LLM_MODEL).",
            )
        client = MeridianClient(config.meridian_api_url, body.token)
        try:
            summary = await client.get_summary()
        except MeridianApiError as exc:
            raise HTTPException(status_code=exc.status, detail=exc.message) from exc
        except Exception as exc:
            raise HTTPException(status_code=502, detail="Cannot reach Meridian API.") from exc
        finally:
            await client.aclose()

        if summary.get("aiMode") == "off":
            raise HTTPException(status_code=409, detail="Voice is unavailable while AI mode is off.")

        now = time.monotonic()
        for key in [k for k, v in tickets.items() if v.expires_at <= now]:
            tickets.pop(key, None)

        ticket_id = uuid.uuid4().hex
        tickets[ticket_id] = Ticket(
            token=body.token,
            summary=summary,
            expires_at=now + TICKET_TTL_SECS,
            language=_normalize_language(body.language or config.whisper_language),
        )
        return {
            "ticket": ticket_id,
            "ws_path": f"/voice/ws/{ticket_id}",
            "ws_url": f"ws://127.0.0.1:{config.voice_port}/voice/ws/{ticket_id}",
        }

    @app.websocket("/voice/ws/{ticket_id}")
    async def websocket_endpoint(websocket: WebSocket, ticket_id: str):
        ticket = tickets.pop(ticket_id, None)
        if not ticket or ticket.expires_at <= time.monotonic():
            await websocket.close(code=4401, reason="Voice ticket expired")
            return

        await websocket.accept()
        client = MeridianClient(config.meridian_api_url, ticket.token)
        task: PipelineTask | None = None
        rtvi = RTVIProcessor()

        async def emit_ui(payload: dict[str, Any]) -> None:
            await rtvi.send_server_message(payload)

        try:
            transport = FastAPIWebsocketTransport(
                websocket=websocket,
                params=FastAPIWebsocketParams(
                    audio_in_enabled=True,
                    audio_in_sample_rate=16000,
                    audio_out_enabled=True,
                    audio_out_sample_rate=24000,
                    serializer=ProtobufFrameSerializer(),
                ),
            )
            system_prompt = build_system_prompt(ticket.summary, ticket.language)
            tools = MeridianTools(client=client, emit_ui=emit_ui)
            use_live = config.use_gemini_live

            if use_live:
                llm = build_live_llm(config, system_prompt, tools.schemas(), ticket.language, build_live_vocab(ticket.summary))
                tools.register(llm)
                context = LLMContext()
                user_aggregator, assistant_aggregator = LLMContextAggregatorPair(context)
                pipeline = Pipeline(
                    [
                        transport.input(),
                        rtvi,
                        user_aggregator,
                        llm,
                        transport.output(),
                        assistant_aggregator,
                    ]
                )

                @user_aggregator.event_handler("on_user_turn_message_added")
                async def on_user_turn(_agg, message: UserTurnMessageAddedMessage):
                    text = (message.content or "").strip() if isinstance(message.content, str) else ""
                    if text:
                        await emit_ui({"type": "meridian:transcript", "role": "user", "text": text})

                @assistant_aggregator.event_handler("on_assistant_turn_stopped")
                async def on_assistant_turn(_agg, message: AssistantTurnStoppedMessage):
                    text = (message.content or "").strip() if isinstance(message.content, str) else ""
                    if text:
                        await emit_ui({"type": "meridian:transcript", "role": "assistant", "text": text})
            else:
                stt = build_stt(config, ticket.language)
                llm = build_llm(config, system_prompt)
                tts = build_tts(config, ticket.language)
                tools.register(llm)

                context = LLMContext(
                    messages=[],
                    tools=tools.schemas(),
                )
                context_aggregator = LLMContextAggregatorPair(
                    context,
                    user_params=LLMUserAggregatorParams(
                        vad_analyzer=SileroVADAnalyzer(params=VADParams(stop_secs=0.4, min_volume=0.35)),
                        user_turn_strategies=UserTurnStrategies(
                            stop=[SpeechTimeoutUserTurnStopStrategy(user_speech_timeout=0.4, wait_for_transcript=True)]
                        ),
                        user_turn_stop_timeout=8.0,
                    ),
                )

                pipeline = Pipeline(
                    [
                        transport.input(),
                        rtvi,
                        stt,
                        context_aggregator.user(),
                        llm,
                        tts,
                        transport.output(),
                        context_aggregator.assistant(),
                    ]
                )

            task = PipelineTask(
                pipeline,
                params=PipelineParams(
                    audio_in_sample_rate=16000,
                    audio_out_sample_rate=24000,
                    enable_metrics=False,
                    allow_interruptions=True,
                ),
                observers=[RTVIObserver(rtvi)],
            )

            @rtvi.event_handler("on_client_ready")
            async def on_client_ready(_rtvi):
                persona = ticket.summary.get("persona", {})
                orders = ticket.summary.get("orders", [])
                at_risk = sum(1 for o in orders if o.get("severity") == "at_risk")
                watch = sum(1 for o in orders if o.get("severity") == "watch")
                if ticket.language == "bn":
                    greet_prompt = (
                        f"Greet {persona.get('name', 'there')} warmly in one short, colloquial Bangladeshi Bangla sentence (বাংলা হরফে). "
                        f"Mention there are {at_risk} orders at risk and {watch} on watch using natural Bangla words (ঝুঁকিতে / নজরে) and spoken numbers, "
                        "and ask how you can help. Use no English words or markdown. Do not call any tools for this greeting."
                    )
                elif ticket.language == "auto":
                    greet_prompt = (
                        f"Greet {persona.get('name', 'there')} warmly in one short sentence (colloquial Bangladeshi Bangla or English). "
                        f"Mention there are {at_risk} orders at risk and {watch} on watch, and say you can speak in Bangla or English. "
                        "Do not call any tools for this greeting."
                    )
                else:
                    greet_prompt = (
                        f"Greet {persona.get('name', 'there')} warmly in one short sentence. "
                        f"Mention there are {at_risk} orders at risk and {watch} on watch, and ask how you can help. "
                        "Do not call any tools for this greeting."
                    )
                if use_live:
                    context.add_message({"role": "developer", "content": greet_prompt})
                    await task.queue_frames([LLMRunFrame()])
                else:
                    await task.queue_frames(
                        [
                            LLMMessagesAppendFrame(
                                messages=[
                                    {
                                        "role": "user",
                                        "content": greet_prompt,
                                    }
                                ],
                                run_llm=True,
                            )
                        ]
                    )

            @rtvi.event_handler("on_client_message")
            async def on_client_message(_rtvi, msg):
                msg_type = getattr(msg, "type", "")
                data = getattr(msg, "data", None) or {}
                proposal_id = str(data.get("proposalId", ""))
                if msg_type == "meridian:confirmed":
                    tools.mark_resolved(proposal_id)
                    summary = str(data.get("summary", "Change saved"))
                    ack = f"The user clicked Confirm on screen and saved: {summary}. Acknowledge briefly in the user's language."
                    if use_live:
                        await task.queue_frames([InputTextRawFrame(text=ack)])
                    else:
                        await task.queue_frames(
                            [
                                LLMMessagesAppendFrame(
                                    messages=[{"role": "user", "content": ack}],
                                    run_llm=True,
                                )
                            ]
                        )
                elif msg_type == "meridian:dismissed":
                    tools.mark_resolved(proposal_id)

            @transport.event_handler("on_client_disconnected")
            async def on_client_disconnected(_transport, _client):
                await task.cancel()

            runner = PipelineRunner(handle_sigint=False)
            await runner.run(task)
        except asyncio.CancelledError:
            pass
        finally:
            await client.aclose()

    return app


app = create_voice_app()
