"""Configuration and service factories for Meridian's local Pipecat voice sidecar."""

from __future__ import annotations

import io
import os
import re
import time
import wave
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path

from dotenv import dotenv_values
from loguru import logger

ROOT_DIR = Path(__file__).resolve().parent.parent
VOICE_DIR = Path(__file__).resolve().parent
_ALLOWED_PREFIXES = (
    "LLM_",
    "VOICE_",
    "WHISPER_",
    "TTS_",
    "PIPER_",
    "MERIDIAN_API_URL",
    "GEMINI_",
    "EDGE_",
    "GOOGLE_API_KEY",
    "GROQ_API_KEY",
    "OPENAI_API_KEY",
    "CARTESIA_API_KEY",
)


def load_local_env() -> None:
    """Load non-database AI/voice settings from .env.local if present."""
    env_file = ROOT_DIR / ".env.local"
    if not env_file.exists():
        return
    for key, value in dotenv_values(env_file).items():
        if value and any(key == p or key.startswith(p) for p in _ALLOWED_PREFIXES):
            os.environ.setdefault(key, value)


WHISPER_INITIAL_PROMPT = (
    "Meridian garment factory orders, PO-2048, cutting, sewing, finishing, packing, Alba Fabrics."
)
WHISPER_BN_INITIAL_PROMPT = (
    "মেরিডিয়ান গার্মেন্টস ফ্যাক্টরি অর্ডার, PO-2048, কাটিং, সুইং, ফিনিশিং, প্যাকিং, আলবা ফ্যাব্রিকস।"
)

_NON_SPEECH_RE = re.compile(
    r"^[\[\(\s]*(silence|inaudible|blank[_ ]audio|no[_ ]speech|background[_ ]noise|noise|music|\.{2,}|—|-+)[\]\)\s]*$",
    re.IGNORECASE,
)


def _whisper_initial_prompt(lang: str) -> str | None:
    if lang == "bn":
        return WHISPER_BN_INITIAL_PROMPT
    if lang == "en":
        return WHISPER_INITIAL_PROMPT
    return None


def _clean_stt_text(raw: str) -> str:
    text = (raw or "").strip()
    if len(text) >= 2 and text[0] == text[-1] and text[0] in ('"', "'"):
        text = text[1:-1].strip()
    if not text or _NON_SPEECH_RE.match(text):
        return ""
    return text


def _normalize_language(lang: str | None) -> str:
    raw = (lang or "").strip().lower()
    if raw in ("bn", "bn-bd", "bn_bd", "bn-in", "bn_in", "bangla", "bengali"):
        return "bn"
    if raw in ("en", "en-us", "en-gb", "english"):
        return "en"
    return "auto"


def _multilingual_whisper_model(model: str, lang: str) -> str:
    clean = model.strip() or "small"
    if lang != "en" and clean.endswith(".en"):
        return clean[:-3] or "small"
    return clean


def _has_bangla(text: str) -> bool:
    return bool(re.search(r"[\u0980-\u09ff]", text))


def _has_devanagari(text: str) -> bool:
    return bool(re.search(r"[\u0900-\u097f]", text))


def _needs_whisper_fallback(text: str, lang: str) -> bool:
    return not text or (lang != "en" and _has_devanagari(text) and not _has_bangla(text))


def _clean_tts_text(text: str) -> str:
    no_tags = re.sub(r"<[^>]+>", " ", text or "")
    no_md = re.sub(r"[*_`]+", "", no_tags)
    return re.sub(r"\s+", " ", no_md).strip()


def _split_tts_chunks(text: str, max_chars: int = 160) -> list[str]:
    clean = _clean_tts_text(text)
    if not clean:
        return []
    parts = [p.strip() for p in re.split(r"(?<=[।.?!])\s+", clean) if p.strip()]
    chunks: list[str] = []
    for part in parts:
        if len(part) <= max_chars:
            chunks.append(part)
            continue
        subparts = [s.strip() for s in re.split(r"(?<=[,;:])\s+", part) if s.strip()]
        for sub in subparts:
            if len(sub) <= max_chars:
                chunks.append(sub)
                continue
            words = sub.split()
            cur = ""
            for w in words:
                candidate = f"{cur} {w}".strip()
                if len(candidate) <= max_chars:
                    cur = candidate
                else:
                    if cur:
                        chunks.append(cur)
                    cur = w
            if cur:
                chunks.append(cur)
    return chunks


def _decode_mp3_to_pcm24k(mp3_bytes: bytes) -> bytes:
    import av

    resampler = av.AudioResampler(format="s16", layout="mono", rate=24000)
    pcm = bytearray()
    with av.open(io.BytesIO(mp3_bytes), format="mp3") as container:
        for frame in container.decode(audio=0):
            for out in resampler.resample(frame):
                pcm.extend(out.to_ndarray().tobytes())
    for out in resampler.resample(None):
        pcm.extend(out.to_ndarray().tobytes())
    return bytes(pcm)


_GEMINI_BN_STYLE_PROMPT = (
    "Speak as a native Bangladeshi Bengali speaker from Dhaka with natural authentic Bangla pronunciation, "
    "cadence, and intonation — calm, clear, and conversational, never with an English accent."
)
_GEMINI_EN_STYLE_PROMPT = "Clear, concise, calm voice for a garment factory operations desk."


def _pcm_to_wav_bytes(pcm: bytes, sample_rate: int = 16000) -> bytes:
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        wf.writeframes(pcm)
    return buf.getvalue()


def _extract_pcm_bytes(audio: bytes) -> bytes:
    if audio[:4] != b"RIFF":
        return audio
    try:
        with wave.open(io.BytesIO(audio), "rb") as wf:
            return wf.readframes(wf.getnframes())
    except wave.error:
        return audio[44:] if len(audio) > 44 else audio


@dataclass(frozen=True)
class VoiceConfig:
    meridian_api_url: str
    voice_port: int
    llm_base_url: str
    llm_api_key: str
    llm_model: str
    whisper_backend: str
    whisper_model: str
    whisper_language: str
    tts_backend: str
    piper_voice: str
    gemini_api_key: str
    gemini_tts_model: str
    gemini_tts_voice: str
    models_dir: Path
    gemini_stt_model: str = "gemini-3.5-flash-lite"
    edge_bn_voice: str = "bn-BD-PradeepNeural"
    fast_tts: bool = True
    voice_mode: str = "auto"
    gemini_live_model: str = "models/gemini-3.8-live"
    gemini_live_voice: str = "Aoede"

    @property
    def effective_gemini_key(self) -> str:
        return self.gemini_api_key or (self.llm_api_key if self.llm_model.lower().startswith("gemini-") else "")

    @property
    def use_gemini_live(self) -> bool:
        mode = self.voice_mode.strip().lower()
        if mode == "pipeline":
            return False
        if mode in ("auto", "gemini_live", "live"):
            return bool(self.effective_gemini_key)
        return False

    @property
    def active_stt_backend(self) -> str:
        if self.whisper_backend == "gemini" and not self.effective_gemini_key:
            return "local"
        return self.whisper_backend

    @property
    def llm_configured(self) -> bool:
        if self.use_gemini_live:
            return True
        if self.llm_model.lower().startswith("gemini-") and (self.llm_api_key or self.gemini_api_key):
            return True
        return bool(self.llm_base_url and self.llm_api_key and self.llm_model)


def get_config() -> VoiceConfig:
    load_local_env()
    models_dir = VOICE_DIR / "models"
    models_dir.mkdir(parents=True, exist_ok=True)
    gemini_api_key = (os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY") or "").strip()
    llm_base_url = os.environ.get("LLM_BASE_URL", "").strip()
    llm_api_key = os.environ.get("LLM_API_KEY", "").strip()
    llm_model = os.environ.get("LLM_MODEL", "").strip()
    has_gemini_stt = bool(gemini_api_key or (llm_model.lower().startswith("gemini-") and llm_api_key))
    default_stt = "gemini" if has_gemini_stt else "local"
    default_tts = "gemini" if gemini_api_key else "piper"
    default_gemini_stt = llm_model if llm_model.lower().startswith("gemini-") else "gemini-3.5-flash-lite"
    fast_tts = os.environ.get("VOICE_FAST_TTS", "1").strip().lower() not in ("0", "false", "no", "off")
    voice_mode = os.environ.get("VOICE_MODE", "auto").strip().lower() or "auto"
    raw_live_model = os.environ.get("GEMINI_LIVE_MODEL", "models/gemini-3.8-live").strip() or "models/gemini-3.8-live"
    gemini_live_model = raw_live_model if raw_live_model.startswith("models/") else f"models/{raw_live_model}"
    gemini_live_voice = os.environ.get("GEMINI_LIVE_VOICE", "Aoede").strip() or "Aoede"
    return VoiceConfig(
        meridian_api_url=os.environ.get("MERIDIAN_API_URL", "http://127.0.0.1:8787").rstrip("/"),
        voice_port=int(os.environ.get("VOICE_PORT", "7860")),
        llm_base_url=llm_base_url,
        llm_api_key=llm_api_key,
        llm_model=llm_model,
        whisper_backend=os.environ.get("WHISPER_BACKEND", default_stt).strip().lower(),
        whisper_model=os.environ.get("WHISPER_MODEL", "small").strip(),
        whisper_language=_normalize_language(os.environ.get("WHISPER_LANGUAGE", "auto")),
        tts_backend=os.environ.get("TTS_BACKEND", default_tts).strip().lower(),
        piper_voice=os.environ.get("PIPER_VOICE", "en_US-lessac-medium").strip(),
        gemini_api_key=gemini_api_key,
        gemini_tts_model=os.environ.get("GEMINI_TTS_MODEL", "gemini-3.8-flash-lite-tts").strip(),
        gemini_tts_voice=os.environ.get("GEMINI_TTS_VOICE", "Kore").strip(),
        models_dir=models_dir,
        gemini_stt_model=os.environ.get("GEMINI_STT_MODEL", default_gemini_stt).strip(),
        edge_bn_voice=os.environ.get("EDGE_TTS_BN_VOICE", "bn-BD-PradeepNeural").strip(),
        fast_tts=fast_tts,
        voice_mode=voice_mode,
        gemini_live_model=gemini_live_model,
        gemini_live_voice=gemini_live_voice,
    )


def _whisper_language_enum(lang: str):
    from pipecat.transcriptions.language import Language

    if lang == "bn":
        return Language.BN
    if lang == "en":
        return Language.EN
    return None


def _build_local_whisper(cfg: VoiceConfig, lang: str):
    from pipecat.services.whisper.stt import WhisperSTTService

    return WhisperSTTService(
        device="cpu",
        compute_type="int8",
        settings=WhisperSTTService.Settings(
            model=_multilingual_whisper_model(cfg.whisper_model, lang),
            language=_whisper_language_enum(lang),
            initial_prompt=_whisper_initial_prompt(lang),
        ),
    )


def build_stt(cfg: VoiceConfig, language: str | None = None):
    lang = _normalize_language(language if language is not None else cfg.whisper_language)
    if cfg.whisper_backend == "gemini" and cfg.effective_gemini_key:
        import asyncio
        import numpy as np
        from google import genai
        from google.genai import types
        from pipecat.frames.frames import TranscriptionFrame
        from pipecat.services.google.utils import gemini_api_http_options
        from pipecat.services.stt_service import SegmentedSTTService, STTSettings
        from pipecat.transcriptions.language import Language

        class ResilientGeminiSTTService(SegmentedSTTService):
            """Multilingual Bangla/Banglish/English STT via Gemini with local Whisper fallback."""

            @property
            def segment_sample_rate(self) -> int:
                return 16000

            def __init__(self, *, api_key: str, model: str, lang_mode: str, fallback_cfg: VoiceConfig):
                super().__init__(
                    settings=STTSettings(
                        model=model,
                        language=Language.BN_BD if lang_mode == "bn" else Language.EN,
                    ),
                    trailing_silence_secs=0.15,
                    ttfs_p99_latency=1.8,
                )
                self._api_key = api_key
                self._model_name = model
                self._lang_mode = lang_mode
                self._fallback_cfg = fallback_cfg
                self._client = genai.Client(
                    api_key=api_key,
                    http_options=gemini_api_http_options(types.HttpOptions(timeout=10000)),
                )
                self._cooldown_until = 0.0
                self._fallback_model = None

            def _get_fallback_model(self):
                if self._fallback_model is None:
                    from faster_whisper import WhisperModel

                    self._fallback_model = WhisperModel(
                        _multilingual_whisper_model(self._fallback_cfg.whisper_model, self._lang_mode),
                        device="cpu",
                        compute_type="int8",
                        cpu_threads=min(8, os.cpu_count() or 4),
                    )
                return self._fallback_model

            def _prompt(self) -> str:
                if self._lang_mode == "bn":
                    return "Transcribe verbatim in বাংলা script (keep PO numbers like PO-2048). Output ONLY the transcript, or empty if silent."
                if self._lang_mode == "en":
                    return "Transcribe verbatim in English (keep PO numbers like PO-2048). Output ONLY the transcript, or empty if silent."
                return "Transcribe verbatim. Write Bangla in বাংলা script, English in English (keep PO numbers like PO-2048). Output ONLY the transcript, or empty if silent."

            async def _transcribe_with_model(self, wav_bytes: bytes, model_name: str) -> str:
                cfg_kwargs: dict = {
                    "temperature": 0.0,
                    "max_output_tokens": 256,
                }
                if model_name.startswith(("gemini-3.1", "gemini-3.5-flash-lite")):
                    cfg_kwargs["thinking_config"] = types.ThinkingConfig(thinking_level="minimal")
                response = await self._client.aio.models.generate_content(
                    model=model_name,
                    contents=[
                        types.Part.from_bytes(data=wav_bytes, mime_type="audio/wav"),
                        self._prompt(),
                    ],
                    config=types.GenerateContentConfig(**cfg_kwargs),
                )
                return (response.text or "").strip()

            async def _transcribe_gemini(self, wav_bytes: bytes) -> str:
                return await self._transcribe_with_model(wav_bytes, self._model_name)

            async def _transcribe_fallback(self, pcm: bytes) -> tuple[str, str | None]:
                model = await asyncio.to_thread(self._get_fallback_model)
                audio_float = np.frombuffer(pcm, dtype=np.int16).astype(np.float32) / 32768.0
                lang_arg = "bn" if self._lang_mode == "bn" else ("en" if self._lang_mode == "en" else None)
                initial_prompt = _whisper_initial_prompt(self._lang_mode)

                def _run(lang_override: str | None, prompt_override: str | None):
                    segments, info = model.transcribe(
                        audio_float,
                        language=lang_override,
                        beam_size=1,
                        vad_filter=True,
                        condition_on_previous_text=False,
                        initial_prompt=prompt_override,
                    )
                    parts = [seg.text.strip() for seg in segments if seg.no_speech_prob < 0.6 and seg.text.strip()]
                    return " ".join(parts), getattr(info, "language", None)

                raw_text, detected_code = await asyncio.to_thread(_run, lang_arg, initial_prompt)
                if self._lang_mode != "en" and lang_arg != "bn" and _has_devanagari(raw_text) and not _has_bangla(raw_text):
                    raw_text, detected_code = await asyncio.to_thread(_run, "bn", WHISPER_BN_INITIAL_PROMPT)
                return _clean_stt_text(raw_text), detected_code

            async def run_stt(self, audio: bytes):
                if not audio:
                    return
                wav_bytes = audio if audio[:4] == b"RIFF" else _pcm_to_wav_bytes(audio, self.sample_rate or 16000)
                if time.monotonic() >= self._cooldown_until:
                    try:
                        await self.start_processing_metrics()
                        try:
                            raw_text = await self._transcribe_gemini(wav_bytes)
                        finally:
                            await self.stop_processing_metrics()
                        text = _clean_stt_text(raw_text)
                        if text and not _needs_whisper_fallback(text, self._lang_mode):
                            detected = Language.BN_BD if (self._lang_mode == "bn" or _has_bangla(text)) else Language.EN
                            yield TranscriptionFrame(
                                text,
                                self._user_id,
                                datetime.now(timezone.utc).isoformat(),
                                detected,
                            )
                            return
                    except Exception as exc:
                        err = str(exc)
                        if "_transcribe_gemini" not in self.__dict__:
                            alt_model = "gemini-3.5-flash-lite" if self._model_name == "gemini-3.5-flash-lite" else "gemini-3.1-flash-lite"
                            try:
                                raw_text = await self._transcribe_with_model(wav_bytes, alt_model)
                                text = _clean_stt_text(raw_text)
                                if text and not _needs_whisper_fallback(text, self._lang_mode):
                                    detected = Language.BN_BD if (self._lang_mode == "bn" or _has_bangla(text)) else Language.EN
                                    yield TranscriptionFrame(
                                        text,
                                        self._user_id,
                                        datetime.now(timezone.utc).isoformat(),
                                        detected,
                                    )
                                    return
                            except Exception as alt_exc:
                                err = str(alt_exc)
                        if "GenerateRequestsPerDay" in err:
                            self._cooldown_until = float("inf")
                        elif "429" in err or "RESOURCE_EXHAUSTED" in err:
                            self._cooldown_until = time.monotonic() + 60.0
                        else:
                            self._cooldown_until = time.monotonic() + 15.0
                        logger.warning(f"Gemini STT failed ({err[:300]}); falling back to local Whisper.")

                pcm = _extract_pcm_bytes(wav_bytes)
                text, detected_code = await self._transcribe_fallback(pcm)
                if text:
                    detected = (
                        Language.BN_BD
                        if (self._lang_mode == "bn" or detected_code == "bn" or _has_bangla(text))
                        else Language.EN
                    )
                    yield TranscriptionFrame(
                        text,
                        self._user_id,
                        datetime.now(timezone.utc).isoformat(),
                        detected,
                    )

        return ResilientGeminiSTTService(
            api_key=cfg.effective_gemini_key,
            model=cfg.gemini_stt_model,
            lang_mode=lang,
            fallback_cfg=cfg,
        )

    if cfg.whisper_backend == "groq":
        from pipecat.services.groq.stt import GroqSTTService

        return GroqSTTService(
            api_key=os.environ["GROQ_API_KEY"],
            model=os.environ.get("GROQ_WHISPER_MODEL", "whisper-large-v3-turbo"),
            language=_whisper_language_enum(lang),
            prompt=WHISPER_INITIAL_PROMPT,
        )
    if cfg.whisper_backend == "openai":
        from pipecat.services.openai.stt import OpenAISTTService

        return OpenAISTTService(
            api_key=os.environ.get("OPENAI_API_KEY") or cfg.llm_api_key,
            model=os.environ.get("OPENAI_WHISPER_MODEL", "gpt-4o-mini-transcribe"),
            language=_whisper_language_enum(lang),
            prompt=WHISPER_INITIAL_PROMPT,
        )
    return _build_local_whisper(cfg, lang)


_LIVE_BASE_VOCAB = [
    "Meridian", "PO-2048", "cutting", "sewing", "finishing", "packing", "rework", "reject",
    "downtime", "split shipment", "overtime", "next vessel", "air freight", "supplier promise",
    "receipt", "ex-factory", "Confirm",
]


def build_live_vocab(summary: dict | None) -> list[str]:
    """Domain words that bias speech recognition: PO numbers, buyers, suppliers, people."""
    words = list(_LIVE_BASE_VOCAB)
    s = summary or {}
    for o in s.get("orders", []) or []:
        for key in ("poNumber", "style", "buyer"):
            if o.get(key):
                words.append(str(o[key]))
    for key in ("buyers", "suppliers", "factories", "lines", "merchandisers"):
        for item in s.get(key, []) or []:
            if isinstance(item, dict) and item.get("name"):
                words.append(str(item["name"]))
    persona = (s.get("persona") or {}).get("name")
    if persona:
        words.append(str(persona))
    seen: set[str] = set()
    out: list[str] = []
    for w in words:
        w = w.strip()
        if w and w.lower() not in seen:
            seen.add(w.lower())
            out.append(w)
    return out[:80]


def build_live_llm(cfg: VoiceConfig, system_instruction: str, tools: Any = None, language: str = "auto", vocab: list[str] | None = None):
    from google.genai import types
    from pipecat.services.google.gemini_live.llm import GeminiLiveLLMService, GeminiVADParams

    model = cfg.gemini_live_model
    if not model.startswith("models/"):
        model = f"models/{model}"

    lang = _normalize_language(language)
    # Without language hints Gemini auto-detects and mishears Bangla as Spanish/Portuguese.
    tx_codes = ["en-US", "bn-BD"] if lang == "en" else ["bn-BD", "en-US"]
    tx_vocab = list(vocab or _LIVE_BASE_VOCAB)
    speech_lang = "en-US" if lang == "en" else "bn-BD"

    class TunedGeminiLive(GeminiLiveLLMService):
        """Gemini Live with Bangla/English-only transcription and domain vocabulary."""

        def create_client(self):
            super().create_client()
            live = self._client.aio.live
            original = live.connect

            def connect(*args, **kwargs):
                conf = kwargs.get("config")
                if conf is not None:
                    conf.input_audio_transcription = types.AudioTranscriptionConfig(
                        language_codes=tx_codes,
                        custom_vocabulary=tx_vocab,
                    )
                return original(*args, **kwargs)

            live.connect = connect  # type: ignore[method-assign]

    return TunedGeminiLive(
        api_key=cfg.effective_gemini_key,
        settings=TunedGeminiLive.Settings(
            model=model,
            system_instruction=system_instruction,
            voice=cfg.gemini_live_voice,
            language=speech_lang,
            vad=GeminiVADParams(
                start_sensitivity=types.StartSensitivity.START_SENSITIVITY_HIGH,
                end_sensitivity=types.EndSensitivity.END_SENSITIVITY_LOW,
                prefix_padding_ms=300,
                silence_duration_ms=800,
            ),
        ),
        tools=tools,
    )


def build_llm(cfg: VoiceConfig, system_instruction: str):
    if "generativelanguage.googleapis.com" in cfg.llm_base_url or cfg.llm_model.lower().startswith("gemini-"):
        from google.genai import types
        from pipecat.services.google.llm import GoogleLLMService
        from pipecat.services.google.utils import gemini_api_http_options

        settings_kwargs: dict = {
            "model": cfg.llm_model,
            "system_instruction": system_instruction,
            "temperature": 0.2,
            "max_tokens": 500,
        }
        if cfg.llm_model.lower().startswith(("gemini-3.1", "gemini-3.5-flash-lite")):
            settings_kwargs["thinking"] = GoogleLLMService.ThinkingConfig(thinking_level="minimal")
        return GoogleLLMService(
            api_key=cfg.llm_api_key or cfg.gemini_api_key,
            http_options=gemini_api_http_options(types.HttpOptions(timeout=25000)),
            stream_idle_timeout_secs=20.0,
            retry_timeout_secs=12.0,
            retry_on_timeout=True,
            settings=GoogleLLMService.Settings(**settings_kwargs),
        )

    from pipecat.services.openai.llm import OpenAILLMService

    extra: dict = {}
    if "openrouter.ai" in cfg.llm_base_url:
        extra["reasoning"] = {"enabled": False}
    return OpenAILLMService(
        api_key=cfg.llm_api_key,
        base_url=cfg.llm_base_url,
        settings=OpenAILLMService.Settings(
            model=cfg.llm_model,
            system_instruction=system_instruction,
            temperature=0.2,
            max_tokens=500,
            extra=extra,
        ),
    )


def build_tts(cfg: VoiceConfig, language: str | None = None):
    lang = _normalize_language(language if language is not None else cfg.whisper_language)
    if cfg.tts_backend == "gemini" and cfg.gemini_api_key:
        import httpx
        from pipecat.frames.frames import ErrorFrame, TTSAudioRawFrame, TTSStartedFrame
        from pipecat.services.google.tts import GeminiTTSService

        class ResilientGeminiTTSService(GeminiTTSService):
            """4-tier TTS: Google Fast Bangla/EN -> Edge Bangladeshi Bangla -> Gemini TTS -> local Piper."""

            def __init__(
                self,
                *args,
                fallback_models_dir: Path,
                fallback_piper_voice: str,
                preferred_language: str = "auto",
                edge_bn_voice: str = "bn-BD-PradeepNeural",
                fast_tts: bool = True,
                **kwargs,
            ):
                super().__init__(*args, **kwargs)
                self._fallback_models_dir = fallback_models_dir
                self._fallback_piper_voice = fallback_piper_voice
                self._preferred_language = preferred_language
                self._edge_bn_voice = edge_bn_voice
                self._fast_tts = fast_tts
                self._last_was_bangla = preferred_language == "bn"
                self._piper_voice_obj = None
                self._http_client: httpx.AsyncClient | None = None
                self._gemini_cooldown_until = 0.0

            def _get_http_client(self) -> httpx.AsyncClient:
                if self._http_client is None:
                    self._http_client = httpx.AsyncClient(
                        timeout=8.0,
                        http2=False,
                        headers={"User-Agent": "Mozilla/5.0"},
                    )
                return self._http_client

            async def cleanup(self):
                if self._http_client is not None:
                    await self._http_client.aclose()
                    self._http_client = None
                await super().cleanup()

            def _is_bangla_utterance(self, text: str) -> bool:
                if _has_bangla(text):
                    self._last_was_bangla = True
                    return True
                if self._preferred_language == "bn":
                    return True
                if re.search(r"[A-Za-z]{4,}", text):
                    self._last_was_bangla = False
                    return False
                return self._last_was_bangla

            async def _synthesize_google_fast(self, chunk: str, lang_code: str) -> bytes:
                import asyncio

                client = self._get_http_client()
                resp = await client.get(
                    "https://translate.google.com/translate_tts",
                    params={"ie": "UTF-8", "client": "tw-ob", "tl": lang_code, "q": chunk},
                )
                if resp.status_code != 200 or not resp.content:
                    raise RuntimeError(f"Google Fast TTS HTTP {resp.status_code}")
                return await asyncio.to_thread(_decode_mp3_to_pcm24k, resp.content)

            async def _run_google_fast_tts(self, text: str, context_id: str, lang_code: str):
                chunks = _split_tts_chunks(text, max_chars=160)
                if not chunks:
                    return
                first_pcm = await self._synthesize_google_fast(chunks[0], lang_code)
                if not first_pcm:
                    raise RuntimeError("Empty Google Fast TTS audio")

                step = max(2, (self.chunk_size or 4096) & ~1)

                async def _pcm_iter():
                    for offset in range(0, len(first_pcm), step):
                        yield first_pcm[offset : offset + step]
                    for part in chunks[1:]:
                        part_pcm = await self._synthesize_google_fast(part, lang_code)
                        if not part_pcm:
                            continue
                        for offset in range(0, len(part_pcm), step):
                            yield part_pcm[offset : offset + step]

                await self.start_tts_usage_metrics(_clean_tts_text(text) or text)
                first = True
                async for frame in self._stream_audio_frames_from_iterator(
                    _pcm_iter(),
                    in_sample_rate=24000,
                    context_id=context_id,
                ):
                    if first:
                        await self.stop_ttfb_metrics()
                        first = False
                    yield frame

            async def _synthesize_edge_bn(self, text: str) -> bytes:
                import asyncio
                import edge_tts

                clean = _clean_tts_text(text) or text
                comm = edge_tts.Communicate(clean, voice=self._edge_bn_voice)
                mp3 = bytearray()

                async def _collect():
                    async for chunk in comm.stream():
                        if chunk.get("type") == "audio":
                            mp3.extend(chunk["data"])

                await asyncio.wait_for(_collect(), timeout=6.0)
                if not mp3:
                    return b""
                return await asyncio.to_thread(_decode_mp3_to_pcm24k, bytes(mp3))

            async def _run_edge_bn_tts(self, text: str, context_id: str):
                clean = _clean_tts_text(text) or text
                pcm = await self._synthesize_edge_bn(clean)
                if not pcm:
                    raise RuntimeError("Empty Edge TTS audio")
                step = max(2, (self.chunk_size or 4096) & ~1)

                async def _chunks():
                    for offset in range(0, len(pcm), step):
                        yield pcm[offset : offset + step]

                await self.start_tts_usage_metrics(clean)
                first = True
                async for frame in self._stream_audio_frames_from_iterator(
                    _chunks(),
                    in_sample_rate=24000,
                    context_id=context_id,
                ):
                    if first:
                        await self.stop_ttfb_metrics()
                        first = False
                    yield frame

            def _load_piper_voice(self):
                if self._piper_voice_obj is not None:
                    return self._piper_voice_obj
                from piper import PiperVoice
                from pipecat.services.piper.tts import PiperTTSService

                onnx_path = self._fallback_models_dir / f"{self._fallback_piper_voice}.onnx"
                if onnx_path.exists():
                    self._piper_voice_obj = PiperVoice.load(onnx_path, use_cuda=False)
                else:
                    helper = PiperTTSService(
                        download_dir=self._fallback_models_dir,
                        settings=PiperTTSService.Settings(voice=self._fallback_piper_voice),
                    )
                    self._piper_voice_obj = helper._voice
                return self._piper_voice_obj

            async def _run_piper_fallback(self, text: str, context_id: str, skip_started: bool = False):
                import asyncio

                clean = _clean_tts_text(text) or text
                voice = await asyncio.to_thread(self._load_piper_voice)

                def async_next(it):
                    try:
                        return next(it)
                    except StopIteration:
                        return None

                async def async_iterator(iterator):
                    step = max(2, (self.chunk_size or 4096) & ~1)
                    while True:
                        item = await asyncio.to_thread(async_next, iterator)
                        if item is None:
                            return
                        pcm = item.audio_int16_bytes
                        for offset in range(0, len(pcm), step):
                            yield pcm[offset : offset + step]

                await self.start_tts_usage_metrics(clean)
                async for frame in self._stream_audio_frames_from_iterator(
                    async_iterator(voice.synthesize(clean)),
                    in_sample_rate=voice.config.sample_rate,
                    context_id=context_id,
                ):
                    if skip_started and isinstance(frame, TTSStartedFrame):
                        continue
                    await self.stop_ttfb_metrics()
                    yield frame

            async def run_tts(self, text: str, context_id: str):
                is_bangla = self._is_bangla_utterance(text)
                if self._fast_tts:
                    yielded_audio = False
                    try:
                        async for frame in self._run_google_fast_tts(text, context_id, "bn" if is_bangla else "en"):
                            if isinstance(frame, TTSAudioRawFrame):
                                yielded_audio = True
                            yield frame
                        return
                    except Exception as exc:
                        if yielded_audio:
                            return
                        logger.warning(f"Google Fast TTS failed ({str(exc)[:180]}); trying next TTS backend.")

                if is_bangla and self._edge_bn_voice:
                    yielded_audio = False
                    try:
                        async for frame in self._run_edge_bn_tts(text, context_id):
                            if isinstance(frame, TTSAudioRawFrame):
                                yielded_audio = True
                            yield frame
                        return
                    except Exception as exc:
                        if yielded_audio:
                            return
                        logger.warning(f"Edge Bangla TTS failed ({str(exc)[:200]}); falling back to Gemini TTS.")

                self._settings.language = "bn-BD" if is_bangla else "en-US"
                self._settings.prompt = _GEMINI_BN_STYLE_PROMPT if is_bangla else _GEMINI_EN_STYLE_PROMPT
                if time.monotonic() >= self._gemini_cooldown_until:
                    yielded_audio = False
                    started_emitted = False
                    fallback_needed = False
                    async for frame in super().run_tts(text, context_id):
                        if isinstance(frame, TTSStartedFrame):
                            started_emitted = True
                            yield frame
                        elif isinstance(frame, TTSAudioRawFrame):
                            yielded_audio = True
                            yield frame
                        elif isinstance(frame, ErrorFrame) and not yielded_audio:
                            err = str(frame.error)
                            if "GenerateRequestsPerDay" in err:
                                self._gemini_cooldown_until = float("inf")
                            elif "429" in err or "RESOURCE_EXHAUSTED" in err:
                                self._gemini_cooldown_until = time.monotonic() + 60.0
                            logger.warning(f"Gemini TTS failed ({err[:140]}); falling back to local Piper.")
                            fallback_needed = True
                            break
                        else:
                            yield frame
                    if not fallback_needed:
                        return
                    async for frame in self._run_piper_fallback(text, context_id, skip_started=started_emitted):
                        yield frame
                    return

                async for frame in self._run_piper_fallback(text, context_id):
                    yield frame

        return ResilientGeminiTTSService(
            api_key=cfg.gemini_api_key,
            use_genai=True,
            fallback_models_dir=cfg.models_dir,
            fallback_piper_voice=cfg.piper_voice,
            preferred_language=lang,
            edge_bn_voice=cfg.edge_bn_voice,
            fast_tts=cfg.fast_tts,
            settings=GeminiTTSService.Settings(
                model=cfg.gemini_tts_model,
                voice=cfg.gemini_tts_voice,
                language="bn-BD" if lang == "bn" else "en-US",
                prompt=_GEMINI_BN_STYLE_PROMPT if lang == "bn" else _GEMINI_EN_STYLE_PROMPT,
            ),
        )
    if cfg.tts_backend == "openai":
        from pipecat.services.openai.tts import OpenAITTSService

        return OpenAITTSService(
            api_key=os.environ.get("OPENAI_API_KEY") or cfg.llm_api_key,
            voice=os.environ.get("OPENAI_TTS_VOICE", "alloy"),
        )
    if cfg.tts_backend == "cartesia":
        from pipecat.services.cartesia.tts import CartesiaTTSService

        return CartesiaTTSService(
            api_key=os.environ["CARTESIA_API_KEY"],
            voice_id=os.environ.get("CARTESIA_VOICE_ID", "79a125e8-cd45-4c13-8a67-188112f4dd22"),
        )
    from pipecat.services.piper.tts import PiperTTSService

    return PiperTTSService(
        download_dir=cfg.models_dir,
        settings=PiperTTSService.Settings(voice=cfg.piper_voice),
    )
