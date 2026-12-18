/* Local-only Pipecat + Whisper voice drawer. Reads scoped summaries and stages
   commands via dry-run preview; every write still requires clicking Confirm. */
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { PipecatClient } from "@pipecat-ai/client-js";
import { ProtobufFrameSerializer, WebSocketTransport } from "@pipecat-ai/websocket-transport";
import type { AiMode } from "../../shared/commands.js";
import type { VoiceProposal } from "../../shared/voice.js";
import { Button, Problem } from "../ui/controls";
import { requestVoiceToken } from "./api";
import { useWorld } from "./world";

type Status = "idle" | "connecting" | "listening" | "speaking" | "muted";
type VoiceLanguage = "auto" | "bn" | "en";
type Line = { id: string; who: "you" | "meridian"; text: string };
type Health = {
  ok: boolean;
  mode?: string;
  liveModel?: string;
  liveVoice?: string;
  stt?: string;
  sttModel?: string;
  whisperModel?: string;
  language?: string;
  tts?: string;
  ttsModel?: string;
  geminiTtsConfigured?: boolean;
  llmConfigured?: boolean;
  error?: string;
};

const LANG_LABEL: Record<VoiceLanguage, string> = {
  auto: "Auto (EN/বাংলা)",
  bn: "বাংলা",
  en: "English",
};

const voiceBase = () => {
  const configured = (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_VOICE_URL;
  return configured ? configured.replace(/\/$/, "") : "";
};

export default function VoiceDrawer({ open, aiMode, onEnableAi, onClose }: { open: boolean; aiMode: AiMode; onEnableAi?: () => void; onClose: () => void }) {
  const { persona, busy, run } = useWorld();
  const navigate = useNavigate();
  const clientRef = useRef<PipecatClient | null>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [health, setHealth] = useState<Health | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [proposal, setProposal] = useState<VoiceProposal | null>(null);
  const [muted, setMuted] = useState(false);
  const [language, setLanguage] = useState<VoiceLanguage>("auto");

  const aiOff = aiMode === "off";
  const connected = status !== "idle" && status !== "connecting";

  useEffect(() => {
    if (!open || aiOff) return;
    let active = true;
    fetch(`${voiceBase()}/voice/health`)
      .then((r) => r.json())
      .then((data: Health) => {
        if (active) setHealth(data);
      })
      .catch(() => {
        if (active) setHealth({ ok: false, error: "Local voice service is not running. Start npm run voice to connect." });
      });
    return () => {
      active = false;
    };
  }, [open, aiOff]);

  useEffect(() => {
    if (!open && clientRef.current) {
      void disconnect();
    }
  }, [open]);

  useEffect(() => {
    return () => {
      clientRef.current?.disconnect().catch(() => {});
      clientRef.current = null;
    };
  }, []);

  const appendLine = (who: Line["who"], text: string) => {
    const clean = text.trim();
    if (!clean) return;
    setLines((prev) => {
      const last = prev.at(-1);
      if (last && last.who === who && last.text === clean) return prev;
      return [...prev.slice(-24), { id: `${Date.now()}-${Math.random()}`, who, text: clean }];
    });
  };

  const disconnect = async () => {
    try {
      await clientRef.current?.disconnect();
    } catch {
      /* ignore disconnect errors */
    } finally {
      clientRef.current = null;
      setStatus("idle");
      setMuted(false);
    }
  };

  const connect = async () => {
    if (aiOff || status !== "idle") return;
    setProblem(null);
    setStatus("connecting");
    try {
      const { token } = await requestVoiceToken(persona.id);
      const res = await fetch(`${voiceBase()}/voice/connect`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, language }),
      });
      const data = (await res.json().catch(() => null)) as { ws_path?: string; ws_url?: string; detail?: string; error?: string } | null;
      if (!res.ok || !data?.ws_url) throw new Error(data?.detail ?? data?.error ?? "Could not start the voice session.");

      const proto = location.protocol === "https:" ? "wss:" : "ws:";
      const wsUrl = !voiceBase() && location.port === "5173" && data.ws_path ? `${proto}//${location.host}${data.ws_path}` : data.ws_url;
      const isLiveMode = health?.mode === "gemini_live";

      const client = new PipecatClient({
        transport: new WebSocketTransport({ serializer: new ProtobufFrameSerializer() }),
        enableMic: true,
        enableCam: false,
        callbacks: {
          onBotReady: () => {
            setStatus("listening");
            setMuted(false);
          },
          onUserStartedSpeaking: () => setStatus((s) => (s === "muted" ? s : "listening")),
          onBotStartedSpeaking: () => {
            setProblem(null);
            setStatus("speaking");
          },
          onBotStoppedSpeaking: () => setStatus((s) => (s === "muted" ? s : "listening")),
          onUserInput: (u) => {
            if (!isLiveMode && u.final && u.text) appendLine("you", u.text);
          },
          onBotOutput: (b) => {
            if (!isLiveMode && b.text && b.output_type !== "token" && b.output_type !== "word" && b.output_type !== "expression_sound" && b.output_type !== "expression_pause") appendLine("meridian", b.text);
          },
          onServerMessage: (msg: Record<string, unknown>) => {
            if (msg?.type === "meridian:navigate" && typeof msg.path === "string") navigate(msg.path);
            else if (msg?.type === "meridian:proposal" && msg.proposalId) setProposal(msg as unknown as VoiceProposal);
            else if (msg?.type === "meridian:cancelled") setProposal((cur) => (cur?.proposalId === msg.proposalId ? null : cur));
            else if (msg?.type === "meridian:transcript" && typeof msg.text === "string") {
              appendLine(msg.role === "user" ? "you" : "meridian", msg.text);
            }
          },
          onDisconnected: () => {
            clientRef.current = null;
            setStatus("idle");
            setMuted(false);
          },
          onError: (err) => {
            const raw = err as { data?: { error?: string; message?: string }; message?: string };
            setProblem(String(raw?.data?.error ?? raw?.data?.message ?? raw?.message ?? "Voice error."));
          },
        },
      });
      clientRef.current = client;
      await client.connect({ wsUrl });
    } catch (error) {
      clientRef.current = null;
      setStatus("idle");
      setProblem((error as Error).message);
    }
  };

  const toggleMute = () => {
    const client = clientRef.current;
    if (!client || !connected) return;
    const next = !muted;
    client.enableMic(!next);
    setMuted(next);
    setStatus(next ? "muted" : "listening");
  };

  const confirmProposal = async () => {
    if (!proposal) return;
    const current = proposal;
    const ok = await run(current.command, current.summary);
    if (ok) {
      setProposal(null);
      clientRef.current?.sendClientMessage("meridian:confirmed", { proposalId: current.proposalId, summary: current.summary });
      if (current.command.type === "order_create") {
        navigate(`/app/order/${current.command.order.poNumber}`);
      }
    }
  };

  const cancelProposal = () => {
    if (!proposal) return;
    const id = proposal.proposalId;
    setProposal(null);
    clientRef.current?.sendClientMessage("meridian:dismissed", { proposalId: id });
  };

  if (!open) return null;

  const unavailableReason = aiOff
    ? "Voice is unavailable while AI mode is off."
    : health && !health.ok
      ? (health.error ?? "Local voice service is not running.")
      : health && !health.llmConfigured
        ? "No LLM is set up in .env.local (LLM_BASE_URL, LLM_API_KEY, LLM_MODEL)."
        : null;

  return (
    <aside aria-label="Voice assistant" className="fixed bottom-4 right-4 z-[115] flex max-h-[82vh] w-[min(25rem,calc(100vw-2rem))] flex-col border hair-dark bg-coal shadow-2xl">
      <header className="flex items-center justify-between gap-3 border-b hair-dark px-4 py-3">
        <div>
          <p className="mono !text-[11px] text-amber">Voice · {persona.name}</p>
          <p className="text-[12px] text-ivory/60">
            {status === "idle"
              ? health?.ok
                ? health.mode === "gemini_live"
                  ? `Gemini 3.8 Live (${health.liveVoice ?? "Aoede"}) · ${LANG_LABEL[language]}`
                  : `${health.tts === "gemini" ? health.ttsModel ?? "gemini-3.8-flash-tts" : "Piper"} · ${health.stt === "gemini" ? "Gemini STT" : `Whisper ${health.whisperModel ?? "small"}`} · ${LANG_LABEL[language]}`
                : "Pipecat + Bangla/EN (local)"
              : status === "connecting"
                ? "Connecting…"
                : status === "listening"
                  ? "Listening"
                  : status === "speaking"
                    ? "Speaking"
                    : "Microphone muted"}
          </p>
        </div>
        <button type="button" onClick={onClose} className="mono !text-[11px] text-ivory/60 hover:text-ivory">
          Close
        </button>
      </header>

      <div className="thin-scroll flex-1 space-y-3 overflow-y-auto p-4 text-[13px]">
        <div role="group" aria-label="Voice language" className="flex items-center gap-1 border hair-dark p-1">
          {(["auto", "bn", "en"] as const).map((code) => {
            const active = language === code;
            return (
              <button
                key={code}
                type="button"
                aria-pressed={active}
                disabled={status !== "idle"}
                onClick={() => setLanguage(code)}
                className={`mono flex-1 px-2 py-1 !text-[10.5px] transition-colors disabled:opacity-50 ${
                  active ? "bg-amber text-ink" : "text-ivory/70 hover:text-ivory"
                }`}
              >
                {LANG_LABEL[code]}
              </button>
            );
          })}
        </div>
        {unavailableReason && <p className="border-l-2 border-amber pl-3 text-ivory/75">{unavailableReason}</p>}
        {aiOff && onEnableAi && (
          <Button look="outline" disabled={busy} onClick={onEnableAi}>
            Switch AI to Live
          </Button>
        )}
        {problem && <Problem>{problem}</Problem>}

        {proposal && (
          <div className="space-y-2 border border-amber bg-amber/10 p-3">
            <p className="mono !text-[10.5px] text-amber">Staged by voice · click Confirm to save</p>
            <p className="font-medium text-ivory">{proposal.summary}</p>
            {proposal.po && <p className="mono !text-[10.5px] text-ivory/65">{proposal.po}</p>}
            {proposal.preview && (
              <p className="text-[12px] text-ivory/75">
                {proposal.preview.stageProgress && <span>Progress {proposal.preview.stageProgress}</span>}
                {proposal.preview.projectedAfter && <span> · Packed by {proposal.preview.projectedAfter}</span>}
              </p>
            )}
            {proposal.warnings.map((w) => (
              <p key={w} className="text-[12px] text-amber">
                {w}
              </p>
            ))}
            <div className="flex flex-wrap gap-2 pt-1">
              <Button disabled={busy} onClick={confirmProposal}>
                Confirm
              </Button>
              <Button look="quiet" disabled={busy} onClick={cancelProposal}>
                Cancel
              </Button>
            </div>
          </div>
        )}

        {lines.length > 0 ? (
          <ol className="space-y-2">
            {lines.map((l) => (
              <li key={l.id} className="border-l hair-dark pl-2.5">
                <span className="mono block !text-[10px] text-ivory/50">{l.who === "you" ? persona.name : "Meridian"}</span>
                <span className="text-ivory/85">{l.text}</span>
              </li>
            ))}
          </ol>
        ) : (
          !unavailableReason && <p className="text-[12px] text-ivory/55">Connect to ask about orders, risks, materials, or stage a report, promise, or arrival. Every change waits for your Confirm click.</p>
        )}
      </div>

      <footer className="flex flex-wrap gap-2 border-t hair-dark p-3">
        {connected ? (
          <>
            <Button look="outline" className="flex-1" onClick={toggleMute}>
              {muted ? "Unmute" : "Mute"}
            </Button>
            <Button look="quiet" className="flex-1" onClick={disconnect}>
              Disconnect
            </Button>
          </>
        ) : (
          <Button className="w-full" disabled={!!unavailableReason || !health?.ok || status === "connecting"} onClick={connect}>
            {status === "connecting" ? "Connecting…" : "Start voice"}
          </Button>
        )}
      </footer>
    </aside>
  );
}
