"""Unit tests for Meridian's Python Pipecat voice tools and FastAPI endpoints."""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from config import VoiceConfig, build_llm, build_stt, build_tts
from meridian_client import MeridianClient
from server import create_voice_app
from tools import MeridianTools, build_system_prompt


class FakeParams:
    def __init__(self, arguments: dict[str, Any]):
        self.arguments = arguments
        self.result: Any = None

    async def result_callback(self, result: Any) -> None:
        self.result = result


def _sample_summary() -> dict[str, Any]:
    return {
        "persona": {"id": "jahid", "name": "Jahid", "role": "operator", "factoryId": "dhk3"},
        "today": "2026-12-21",
        "own": False,
        "aiMode": "live",
        "orders": [
            {
                "poNumber": "PO-2048",
                "style": "Utility jacket",
                "severity": "watch",
                "stages": [{"stage": "packing", "good": 6300, "target": 18000, "pct": 35}],
            }
        ],
    }


def _mock_client(handler) -> MeridianClient:
    transport = httpx.MockTransport(handler)
    async_client = httpx.AsyncClient(transport=transport)
    return MeridianClient("http://127.0.0.1:8787", "voice-tok", client=async_client)


@pytest.mark.asyncio
async def test_read_and_navigate_tools_emit_events_and_strip_nothing_beyond_api():
    def handler(request: httpx.Request) -> httpx.Response:
        assert request.headers["authorization"] == "Bearer voice-tok"
        assert request.headers["x-meridian"] == "1"
        if request.url.path == "/api/voice/summary":
            return httpx.Response(200, json=_sample_summary())
        return httpx.Response(404, json={"error": "Not found"})

    emitted: list[dict[str, Any]] = []

    async def emit(payload: dict[str, Any]) -> None:
        emitted.append(payload)

    client = _mock_client(handler)
    tools = MeridianTools(client=client, emit_ui=emit)

    assert not hasattr(client, "post_command")

    p1 = FakeParams({"po": "po 2048"})
    await tools.handle_order_detail(p1)
    assert p1.result["poNumber"] == "PO-2048"

    p2 = FakeParams({"screen": "order", "po": "PO-2048"})
    await tools.handle_navigate(p2)
    assert emitted == [{"type": "meridian:navigate", "path": "/app/order/PO-2048"}]
    await client.aclose()


@pytest.mark.asyncio
async def test_stage_command_validates_via_preview_and_never_auto_saves():
    seen_paths: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen_paths.append(request.url.path)
        body = json.loads(request.content.decode("utf-8"))
        if body["draft"]["good"] == 18500:
            return httpx.Response(
                400,
                json={"ok": False, "status": 400, "error": "Packing would reach 24,800, above the order's 18,000 pieces."},
            )
        return httpx.Response(
            200,
            json={
                "ok": True,
                "command": body,
                "summary": "Packing: 1,850 good on Packing",
                "po": "PO-2048",
                "warnings": [],
                "preview": {"stageProgress": "35% → 45%"},
            },
        )

    emitted: list[dict[str, Any]] = []

    async def emit(payload: dict[str, Any]) -> None:
        emitted.append(payload)

    client = _mock_client(handler)
    tools = MeridianTools(client=client, emit_ui=emit)

    bad = FakeParams(
        {
            "command": {
                "type": "report",
                "po": "PO-2048",
                "draft": {
                    "stage": "packing",
                    "lineId": "dhk3-packing",
                    "reportDate": "2026-12-21",
                    "good": 18500,
                    "reject": 0,
                    "rework": 0,
                    "downtimeMin": 0,
                },
            }
        }
    )
    await tools.handle_stage_command(bad)
    assert bad.result["ok"] is False
    assert "18,000" in bad.result["error"]
    assert emitted == []

    good = FakeParams(
        {
            "command": {
                "type": "report",
                "po": "PO-2048",
                "draft": {
                    "stage": "packing",
                    "lineId": "dhk3-packing",
                    "reportDate": "2026-12-21",
                    "good": 1850,
                    "reject": 0,
                    "rework": 0,
                    "downtimeMin": 0,
                },
            }
        }
    )
    await tools.handle_stage_command(good)
    assert good.result["ok"] is True
    pid = good.result["proposalId"]
    assert pid in tools.pending_proposals
    assert emitted[0]["type"] == "meridian:proposal"
    assert seen_paths == ["/api/voice/preview", "/api/voice/preview"]

    cancel = FakeParams({"proposal_id": pid})
    await tools.handle_cancel(cancel)
    assert cancel.result["cancelled"] is True
    assert pid not in tools.pending_proposals
    assert emitted[-1] == {"type": "meridian:cancelled", "proposalId": pid}
    await client.aclose()


def test_system_prompt_and_health_endpoint(tmp_path: Path):
    prompt = build_system_prompt(_sample_summary())
    assert "Operator" in prompt
    assert "click Confirm" in prompt

    cfg = VoiceConfig(
        meridian_api_url="http://127.0.0.1:8787",
        voice_port=7860,
        llm_base_url="",
        llm_api_key="",
        llm_model="",
        whisper_backend="local",
        whisper_model="base.en",
        whisper_language="en",
        tts_backend="piper",
        piper_voice="en_US-lessac-medium",
        gemini_api_key="",
        gemini_tts_model="gemini-3.8-flash-tts",
        gemini_tts_voice="Kore",
        models_dir=tmp_path,
    )
    client = TestClient(create_voice_app(cfg))
    health = client.get("/voice/health")
    assert health.status_code == 200
    assert health.json()["llmConfigured"] is False
    assert health.json()["tts"] == "piper"
    assert health.json()["geminiTtsConfigured"] is False

    conn = client.post("/voice/connect", json={"token": "abc"})
    assert conn.status_code == 503


def test_gemini_tts_service_configuration_and_piper_fallback(tmp_path: Path):
    from pipecat.services.google.tts import GeminiTTSService
    from pipecat.services.piper.tts import PiperTTSService

    gemini_cfg = VoiceConfig(
        meridian_api_url="http://127.0.0.1:8787",
        voice_port=7860,
        llm_base_url="https://example.invalid/v1",
        llm_api_key="k",
        llm_model="m",
        whisper_backend="local",
        whisper_model="base.en",
        whisper_language="en",
        tts_backend="gemini",
        piper_voice="en_US-lessac-medium",
        gemini_api_key="test-gemini-key",
        gemini_tts_model="gemini-3.8-flash-tts",
        gemini_tts_voice="Kore",
        models_dir=tmp_path,
    )
    tts = build_tts(gemini_cfg)
    assert isinstance(tts, GeminiTTSService)
    assert tts._use_genai is True
    assert tts._settings.model == "gemini-3.8-flash-tts"
    assert tts._settings.voice == "Kore"

    override_cfg = VoiceConfig(**{**gemini_cfg.__dict__, "gemini_tts_model": "gemini-3.8-flash-lite-tts", "gemini_tts_voice": "Puck"})
    override_tts = build_tts(override_cfg)
    assert isinstance(override_tts, GeminiTTSService)
    assert override_tts._settings.model == "gemini-3.8-flash-lite-tts"
    assert override_tts._settings.voice == "Puck"

    no_key_cfg = VoiceConfig(**{**gemini_cfg.__dict__, "gemini_api_key": ""})
    fallback_tts = build_tts(no_key_cfg)
    assert isinstance(fallback_tts, PiperTTSService)
    client = TestClient(create_voice_app(no_key_cfg))
    assert client.get("/voice/health").json()["tts"] == "piper"


def test_build_llm_selects_google_for_gemini_and_openai_for_other_providers(tmp_path: Path):
    from pipecat.services.google.llm import GoogleLLMService
    from pipecat.services.openai.llm import OpenAILLMService

    gemini_cfg = VoiceConfig(
        meridian_api_url="http://127.0.0.1:8787",
        voice_port=7860,
        llm_base_url="https://generativelanguage.googleapis.com/v1beta/openai",
        llm_api_key="test-gemini-key",
        llm_model="gemini-3.5-flash-lite",
        whisper_backend="local",
        whisper_model="base.en",
        whisper_language="en",
        tts_backend="gemini",
        piper_voice="en_US-lessac-medium",
        gemini_api_key="test-gemini-key",
        gemini_tts_model="gemini-3.8-flash-tts",
        gemini_tts_voice="Kore",
        models_dir=tmp_path,
    )
    assert gemini_cfg.llm_configured is True
    assert isinstance(build_llm(gemini_cfg, "Sys"), GoogleLLMService)

    lite31_cfg = VoiceConfig(**{**gemini_cfg.__dict__, "llm_model": "gemini-3.1-flash-lite"})
    lite31_llm = build_llm(lite31_cfg, "Sys")
    assert isinstance(lite31_llm, GoogleLLMService)
    assert lite31_llm._settings.thinking.thinking_level == "minimal"

    gemini_no_base_cfg = VoiceConfig(**{**gemini_cfg.__dict__, "llm_base_url": "", "llm_api_key": ""})
    assert gemini_no_base_cfg.llm_configured is True
    assert isinstance(build_llm(gemini_no_base_cfg, "Sys"), GoogleLLMService)

    openai_cfg = VoiceConfig(
        **{
            **gemini_cfg.__dict__,
            "llm_base_url": "https://openrouter.ai/api/v1",
            "llm_model": "openai/gpt-4o-mini",
        }
    )
    assert isinstance(build_llm(openai_cfg, "Sys"), OpenAILLMService)


@pytest.mark.asyncio
async def test_resilient_gemini_tts_falls_back_to_piper_on_429(monkeypatch: pytest.MonkeyPatch, tmp_path: Path):
    from types import SimpleNamespace
    from pipecat.frames.frames import ErrorFrame, TTSAudioRawFrame, TTSStartedFrame, TTSStoppedFrame
    from pipecat.services.google.tts import GeminiTTSService

    cfg = VoiceConfig(
        meridian_api_url="http://127.0.0.1:8787",
        voice_port=7860,
        llm_base_url="https://generativelanguage.googleapis.com/v1beta/openai",
        llm_api_key="test-gemini-key",
        llm_model="gemini-3.5-flash-lite",
        whisper_backend="local",
        whisper_model="base.en",
        whisper_language="en",
        tts_backend="gemini",
        piper_voice="en_US-lessac-medium",
        gemini_api_key="test-gemini-key",
        gemini_tts_model="gemini-3.8-flash-tts",
        gemini_tts_voice="Kore",
        models_dir=tmp_path,
        fast_tts=False,
    )
    tts = build_tts(cfg)
    assert isinstance(tts, GeminiTTSService)

    async def fake_quota_429(_self, _text: str, _context_id: str):
        yield ErrorFrame(error="Gemini GenAI TTS generation error: 429 Too Many Requests. GenerateRequestsPerDayPerProjectPerModel-FreeTier")

    monkeypatch.setattr(GeminiTTSService, "run_tts", fake_quota_429)

    fake_voice = SimpleNamespace(
        config=SimpleNamespace(sample_rate=24000),
        synthesize=lambda _text: iter([SimpleNamespace(audio_int16_bytes=b"\x01\x02" * 600)]),
    )
    tts._piper_voice_obj = fake_voice

    frames = [frame async for frame in tts.run_tts("Hello <short pause> world.", "ctx-1")]
    assert not any(isinstance(f, ErrorFrame) for f in frames)
    assert all(isinstance(f, TTSAudioRawFrame) for f in frames)
    audio_bytes = sum(len(f.audio) for f in frames if isinstance(f, TTSAudioRawFrame))
    assert audio_bytes == 1200
    assert tts._gemini_cooldown_until == float("inf")


@pytest.mark.asyncio
async def test_resilient_gemini_stt_recognizes_bangla_and_falls_back_on_429(monkeypatch: pytest.MonkeyPatch, tmp_path: Path):
    from pipecat.frames.frames import ErrorFrame, TranscriptionFrame
    from pipecat.transcriptions.language import Language

    cfg = VoiceConfig(
        meridian_api_url="http://127.0.0.1:8787",
        voice_port=7860,
        llm_base_url="https://generativelanguage.googleapis.com/v1beta/openai",
        llm_api_key="test-gemini-key",
        llm_model="gemini-3.5-flash-lite",
        whisper_backend="gemini",
        whisper_model="base.en",
        whisper_language="auto",
        tts_backend="gemini",
        piper_voice="en_US-lessac-medium",
        gemini_api_key="test-gemini-key",
        gemini_tts_model="gemini-3.8-flash-tts",
        gemini_tts_voice="Kore",
        models_dir=tmp_path,
    )
    stt = build_stt(cfg, language="auto")
    assert stt._client._api_client._http_options.api_version == "v1beta"
    assert stt.segment_sample_rate == 16000
    pcm = b"\x00\x01" * 1600

    async def fake_bangla(_wav_bytes: bytes) -> str:
        return "PO-2048 এর অবস্থা কী?"

    monkeypatch.setattr(stt, "_transcribe_gemini", fake_bangla)
    frames = [f async for f in stt.run_stt(pcm)]
    assert len(frames) == 1
    assert isinstance(frames[0], TranscriptionFrame)
    assert frames[0].text == "PO-2048 এর অবস্থা কী?"
    assert frames[0].language == Language.BN_BD

    empty_fallback_inputs: list[bytes] = []
    for marker in ("[silence]", "(background noise)", ""):
        async def fake_silence(_wav_bytes: bytes, out: str = marker) -> str:
            return out

        async def fake_empty_fallback(raw_pcm: bytes):
            empty_fallback_inputs.append(raw_pcm)
            return "", None

        monkeypatch.setattr(stt, "_transcribe_gemini", fake_silence)
        monkeypatch.setattr(stt, "_transcribe_fallback", fake_empty_fallback)
        assert [f async for f in stt.run_stt(pcm)] == []
    assert empty_fallback_inputs == [pcm] * 3

    async def fake_unusable_gemini(_wav_bytes: bytes) -> str:
        return "आदेश २०४८ की स्थिति क्या है?"

    async def fake_bangla_fallback(raw_pcm: bytes):
        assert raw_pcm == pcm
        return "অর্ডার ২০৪৮ এর অবস্থা কী?", "bn"

    monkeypatch.setattr(stt, "_transcribe_gemini", fake_unusable_gemini)
    monkeypatch.setattr(stt, "_transcribe_fallback", fake_bangla_fallback)
    recovered = [f async for f in stt.run_stt(pcm)]
    assert len(recovered) == 1
    assert recovered[0].text == "অর্ডার ২০৪৮ এর অবস্থা কী?"
    assert recovered[0].language == Language.BN_BD

    async def fake_429(_wav_bytes: bytes) -> str:
        raise RuntimeError("429 RESOURCE_EXHAUSTED")

    async def fake_fallback(raw_pcm: bytes):
        assert raw_pcm[:4] != b"RIFF"
        return "অর্ডার ২০৪৮ রিস্কে আছে", "bn"

    monkeypatch.setattr(stt, "_transcribe_gemini", fake_429)
    monkeypatch.setattr(stt, "_transcribe_fallback", fake_fallback)
    fb_frames = [f async for f in stt.run_stt(pcm)]
    assert len(fb_frames) == 1
    assert not any(isinstance(f, ErrorFrame) for f in fb_frames)
    assert fb_frames[0].text == "অর্ডার ২০৪৮ রিস্কে আছে"
    assert fb_frames[0].language == Language.BN_BD
    assert stt._cooldown_until > 0


def test_local_whisper_strips_en_suffix_for_bangla_and_auto(monkeypatch: pytest.MonkeyPatch, tmp_path: Path):
    from pipecat.services.whisper.stt import WhisperSTTService

    monkeypatch.setattr(WhisperSTTService, "_load", lambda self: None)
    cfg = VoiceConfig(
        meridian_api_url="http://127.0.0.1:8787",
        voice_port=7860,
        llm_base_url="",
        llm_api_key="",
        llm_model="",
        whisper_backend="local",
        whisper_model="base.en",
        whisper_language="auto",
        tts_backend="piper",
        piper_voice="en_US-lessac-medium",
        gemini_api_key="",
        gemini_tts_model="gemini-3.8-flash-tts",
        gemini_tts_voice="Kore",
        models_dir=tmp_path,
    )
    auto_stt = build_stt(cfg, language="auto")
    assert auto_stt._settings.model == "base"
    assert auto_stt._settings.language is None
    assert auto_stt._settings.initial_prompt is None

    bn_stt = build_stt(cfg, language="bn")
    assert bn_stt._settings.model == "base"
    assert bn_stt._settings.language == "bn"
    assert bn_stt._settings.initial_prompt and "মেরিডিয়ান" in bn_stt._settings.initial_prompt

    en_stt = build_stt(cfg, language="en")
    assert en_stt._settings.model == "base.en"
    assert en_stt._settings.language == "en"
    assert en_stt._settings.initial_prompt and "Meridian" in en_stt._settings.initial_prompt


@pytest.mark.asyncio
async def test_hybrid_bangla_edge_tts_and_gemini_fallback_and_prompt(monkeypatch: pytest.MonkeyPatch, tmp_path: Path):
    from config import _clean_tts_text, _split_tts_chunks
    from pipecat.frames.frames import ErrorFrame, TTSAudioRawFrame
    from pipecat.services.google.tts import GeminiTTSService

    assert _clean_tts_text("হ্যালো <short pause> *প্যাকিং* `PO-2048`") == "হ্যালো প্যাকিং PO-2048"
    chunks = _split_tts_chunks("আজকে তিনটি অর্ডার ঝুঁকিতে আছে। পিও ২০৪৮ সুইং ধাপে দেরি হচ্ছে। অনুগ্রহ করে দেখুন।")
    assert len(chunks) == 3
    long_chunks = _split_tts_chunks("ক " * 120, max_chars=40)
    assert len(long_chunks) > 1 and all(len(c) <= 40 for c in long_chunks)

    bn_prompt = build_system_prompt(_sample_summary(), language="bn")
    assert "Bangla" in bn_prompt and "Banglish" in bn_prompt
    assert "বাংলা" in bn_prompt and "PO-2048" in bn_prompt
    auto_prompt = build_system_prompt(_sample_summary(), language="auto")
    assert "Bangla" in auto_prompt and "Banglish" in auto_prompt
    assert "পিও ২০৪৮" in auto_prompt and "cutting" in auto_prompt

    cfg = VoiceConfig(
        meridian_api_url="http://127.0.0.1:8787",
        voice_port=7860,
        llm_base_url="https://generativelanguage.googleapis.com/v1beta/openai",
        llm_api_key="test-gemini-key",
        llm_model="gemini-3.1-flash-lite",
        whisper_backend="gemini",
        whisper_model="small",
        whisper_language="auto",
        tts_backend="gemini",
        piper_voice="en_US-lessac-medium",
        gemini_api_key="test-gemini-key",
        gemini_tts_model="gemini-3.8-flash-lite-tts",
        gemini_tts_voice="Kore",
        models_dir=tmp_path,
        fast_tts=True,
    )
    assert cfg.edge_bn_voice == "bn-BD-PradeepNeural"
    tts = build_tts(cfg, language="auto")

    fast_calls: list[tuple[str, str]] = []
    edge_calls: list[tuple[str, str]] = []
    gemini_calls: list[tuple[str, str]] = []

    async def fake_fast(chunk: str, lang_code: str) -> bytes:
        fast_calls.append((lang_code, chunk))
        return b"\x05\x06" * 400

    async def fake_edge(text: str) -> bytes:
        edge_calls.append((tts._edge_bn_voice, text))
        return b"\x01\x02" * 600

    async def fake_gemini_run(self, _text: str, _context_id: str):
        gemini_calls.append((self._settings.language, self._settings.prompt or ""))
        yield TTSAudioRawFrame(audio=b"\x03\x04" * 200, sample_rate=24000, num_channels=1)

    monkeypatch.setattr(tts, "_synthesize_google_fast", fake_fast)
    monkeypatch.setattr(tts, "_synthesize_edge_bn", fake_edge)
    monkeypatch.setattr(GeminiTTSService, "run_tts", fake_gemini_run)

    # 1. Tier 1: Bangla routes to _synthesize_google_fast("bn"), English to _synthesize_google_fast("en")
    bn_frames = [f async for f in tts.run_tts("পিও ২০৪৮ এখন ঝুঁকিতে আছে।", "ctx-bn-fast")]
    assert any(isinstance(f, TTSAudioRawFrame) for f in bn_frames)
    en_frames = [f async for f in tts.run_tts("PO-2048 is on watch.", "ctx-en-fast")]
    assert any(isinstance(f, TTSAudioRawFrame) for f in en_frames)
    assert fast_calls == [("bn", "পিও ২০৪৮ এখন ঝুঁকিতে আছে।"), ("en", "PO-2048 is on watch.")]
    assert edge_calls == [] and gemini_calls == []

    # 2. Tier 2: When Google Fast fails on Bangla, falls back to Edge Bangla TTS
    async def broken_fast(_chunk: str, _lang_code: str) -> bytes:
        raise RuntimeError("fast tts unavailable")

    monkeypatch.setattr(tts, "_synthesize_google_fast", broken_fast)
    edge_fb_frames = [f async for f in tts.run_tts("পিও ২০৪৮ এখন ঝুঁকিতে আছে।", "ctx-bn-edge")]
    assert any(isinstance(f, TTSAudioRawFrame) for f in edge_fb_frames)
    assert edge_calls == [("bn-BD-PradeepNeural", "পিও ২০৪৮ এখন ঝুঁকিতে আছে।")]
    assert gemini_calls == []

    # 3. Tier 3: When both Google Fast and Edge fail on Bangla, falls back cleanly to Gemini bn-BD + Dhaka style prompt
    async def broken_edge(_text: str) -> bytes:
        raise RuntimeError("edge network unavailable")

    monkeypatch.setattr(tts, "_synthesize_edge_bn", broken_edge)
    fb_frames = [f async for f in tts.run_tts("অর্ডার এখন ঠিক আছে।", "ctx-fb")]
    assert not any(isinstance(f, ErrorFrame) for f in fb_frames)
    assert any(isinstance(f, TTSAudioRawFrame) for f in fb_frames)
    assert len(gemini_calls) == 1
    assert gemini_calls[0][0] == "bn-BD"
    assert "native Bangladeshi Bengali" in gemini_calls[0][1]


def test_gemini_live_mode_config_and_health(tmp_path: Path):
    from config import build_live_llm
    from pipecat.services.google.gemini_live.llm import GeminiLiveLLMService

    live_cfg = VoiceConfig(
        meridian_api_url="http://127.0.0.1:8787",
        voice_port=7860,
        llm_base_url="https://generativelanguage.googleapis.com/v1beta/openai",
        llm_api_key="test-gemini-key",
        llm_model="gemini-3.1-flash-lite",
        whisper_backend="gemini",
        whisper_model="small",
        whisper_language="auto",
        tts_backend="gemini",
        piper_voice="en_US-lessac-medium",
        gemini_api_key="test-gemini-key",
        gemini_tts_model="gemini-3.8-flash-lite-tts",
        gemini_tts_voice="Kore",
        models_dir=tmp_path,
    )
    assert live_cfg.use_gemini_live is True
    assert live_cfg.gemini_live_model == "models/gemini-3.8-live"
    assert live_cfg.gemini_live_voice == "Aoede"

    live_llm = build_live_llm(live_cfg, "Sys")
    assert isinstance(live_llm, GeminiLiveLLMService)
    assert live_llm._settings.model == "models/gemini-3.8-live"
    assert live_llm._settings.voice == "Aoede"

    live_health = TestClient(create_voice_app(live_cfg)).get("/voice/health").json()
    assert live_health["mode"] == "gemini_live"
    assert live_health["liveVoice"] == "Aoede"

    pipeline_cfg = VoiceConfig(**{**live_cfg.__dict__, "voice_mode": "pipeline"})
    assert pipeline_cfg.use_gemini_live is False
    pipeline_health = TestClient(create_voice_app(pipeline_cfg)).get("/voice/health").json()
    assert pipeline_health["mode"] == "pipeline"

    no_key_cfg = VoiceConfig(**{**live_cfg.__dict__, "gemini_api_key": "", "llm_api_key": ""})
    assert no_key_cfg.use_gemini_live is False


@pytest.mark.asyncio
async def test_stage_new_order_and_shorthand_order_create():
    seen_posts: list[tuple[str, dict[str, Any]]] = []

    def summary_payload(role: str = "manager") -> dict[str, Any]:
        return {
            "persona": {"id": "manager" if role == "manager" else "jahid", "name": "Farid", "role": role, "factoryId": "dhk3"},
            "today": "2026-12-21",
            "own": False,
            "aiMode": "live",
            "orders": [],
            "buyers": [{"id": "northgate", "name": "Northgate Apparel"}],
            "suppliers": [],
            "factories": [{"id": "dhk3", "name": "Dhaka Unit 3"}],
            "lines": [],
            "merchandisers": [{"id": "nadia", "name": "Nadia"}],
            "holidays": [{"date": "2026-12-16", "name": "Victory Day"}, {"date": "2027-01-05", "name": "Test Holiday"}],
        }

    def make_handler(role: str = "manager"):
        def handler(request: httpx.Request) -> httpx.Response:
            if request.url.path == "/api/voice/summary":
                return httpx.Response(200, json=summary_payload(role))
            if request.url.path == "/api/voice/preview":
                body = json.loads(request.content.decode("utf-8"))
                seen_posts.append((request.url.path, body))
                o = body["order"]
                return httpx.Response(
                    200,
                    json={
                        "ok": True,
                        "command": body,
                        "summary": f"Order created: {o['qty']:,} {o['style']} for Northgate Apparel",
                        "po": o["poNumber"],
                        "warnings": [],
                    },
                )
            return httpx.Response(404, json={"error": "Not found"})

        return handler

    emitted: list[dict[str, Any]] = []

    async def emit(payload: dict[str, Any]) -> None:
        emitted.append(payload)

    client = _mock_client(make_handler("manager"))
    tools = MeridianTools(client=client, emit_ui=emit)

    # 1. Friday ex-factory date is caught before preview with next working day suggestion
    friday = FakeParams(
        {"po_number": "PO-2110", "buyer": "Northgate", "style": "Cargo pant", "qty": 4000, "ex_factory_date": "2027-01-08"}
    )
    await tools.handle_stage_new_order(friday)
    assert friday.result["ok"] is False
    assert "2027-01-09" in friday.result["error"]

    # 2. Valid stage_new_order resolves entities by name/default, builds 4 stages, skips Friday/holiday, stages via /voice/preview
    ok_call = FakeParams(
        {"po_number": "PO 2110", "buyer": "Northgate", "style": "Cargo pant", "qty": 4000, "ex_factory_date": "2027-01-12"}
    )
    await tools.handle_stage_new_order(ok_call)
    assert ok_call.result["ok"] is True
    assert len(seen_posts) == 1
    assert seen_posts[0][0] == "/api/voice/preview"
    order = seen_posts[0][1]["order"]
    assert order["poNumber"] == "PO-2110"
    assert order["buyerId"] == "northgate"
    assert order["factoryId"] == "dhk3"
    assert order["merchandiserId"] == "nadia"
    assert [s["stage"] for s in order["stages"]] == ["cutting", "sewing", "finishing", "packing"]
    assert order["shipment"]["cutoff"] >= order["exFactoryDate"]
    assert order["shipment"]["etd"] >= order["shipment"]["cutoff"]
    assert emitted[-1]["type"] == "meridian:proposal"
    assert emitted[-1]["command"]["type"] == "order_create"

    # 3. Shorthand stage_command({"type": "order_create", ...}) normalizes cleanly too
    shorthand = FakeParams(
        {"command": {"type": "order_create", "po_number": "PO-2111", "buyer": "Northgate", "style": "Polo shirt", "qty": 2400, "ex_factory_date": "2027-01-13"}}
    )
    await tools.handle_stage_command(shorthand)
    assert shorthand.result["ok"] is True
    assert seen_posts[-1][1]["order"]["poNumber"] == "PO-2111"
    await client.aclose()

    # 4. Operator role is rejected cleanly
    op_client = _mock_client(make_handler("operator"))
    op_tools = MeridianTools(client=op_client, emit_ui=emit)
    op_call = FakeParams(
        {"po_number": "PO-2112", "buyer": "Northgate", "style": "Polo shirt", "qty": 2400, "ex_factory_date": "2027-01-13"}
    )
    await op_tools.handle_stage_new_order(op_call)
    assert op_call.result["ok"] is False
    assert "cannot enter orders" in op_call.result["error"].lower()
    await op_client.aclose()
