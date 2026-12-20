import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useInView } from "framer-motion";
import { PO } from "../data";

type Part = { t: string; e?: "issue" | "timing" };
type Row = { label: string; value: string; sub: string };
type Msg = {
  tab: string;
  from: string;
  org: string;
  channel: string;
  time: string;
  thread: string;
  parts: Part[];
  rows: { po: Row; issue: Row; timing: Row; risk: Row };
  route: string;
  /** How it gets into the form. */
  entry: string;
};

const MSGS: Msg[] = [
  {
    tab: "Supplier promise",
    from: "Rashid",
    org: "Alba Fabrics",
    channel: "Message, pasted by Nadia",
    time: "09:41",
    thread: "PO-2048",
    parts: [{ t: "Sir, the last " }, { t: "4,000 m of olive", e: "issue" }, { t: " will come " }, { t: "next Monday", e: "timing" }, { t: ", not this Tuesday." }],
    rows: {
      po: { label: "Order", value: PO.id, sub: `${PO.buyer} · 18,000 pcs` },
      issue: { label: "Promise revised", value: `Olive twill · ${PO.fabricShort}`, sub: "The earlier promise is kept" },
      timing: { label: "New date", value: `${PO.etaWas.slice(4)} → ${PO.etaNow}`, sub: `Read from the note, checked by code, saved by ${PO.recordedBy}` },
      risk: { label: "Projected slip", value: `+${PO.slip} days · Estimated`, sub: `Ex-factory ${PO.exf} → ${PO.exfProj}` },
    },
    route: "rules recompute the order",
    entry: "Paste the note",
  },
  {
    tab: "Floor report",
    from: "Jahid",
    org: "Operator",
    channel: "Daily sheet",
    time: "18:00",
    thread: "PO-2048",
    parts: [{ t: "Line 7 sewed " }, { t: "740 good pieces", e: "issue" }, { t: " on " }, { t: "Sunday the 20th", e: "timing" }, { t: "." }],
    rows: {
      po: { label: "Order", value: PO.id, sub: "Sewing · Lines 5 to 7" },
      issue: { label: "Against plan", value: "740 of 1,000", sub: "Line 7" },
      timing: { label: "Reported", value: "20 Dec · 18:00", sub: "Entered once, by the person who compiles the sheet" },
      risk: { label: "Sewing", value: "14% behind plan", sub: "12,960 of 15,000 to date" },
    },
    route: "rules recompute the order",
    entry: "One short form",
  },
  {
    tab: "Delivery slip",
    from: "Challan",
    org: "Alba Fabrics",
    channel: "Photographed by Jahid",
    time: "09:57",
    thread: "PO-2048",
    parts: [{ t: "Olive twill, " }, { t: "4,000 m", e: "issue" }, { t: ". Challan no. " }, { t: "4471", e: "timing" }, { t: "." }],
    rows: {
      po: { label: "Order", value: PO.id, sub: "Shell fabric · olive twill" },
      issue: { label: "Received", value: "14,000 of 14,000 m", sub: "Copied from the photo, checked and saved by Jahid" },
      timing: { label: "Slip number", value: "Challan 4471", sub: "Kept with the arrival of 21 Dec" },
      risk: { label: "Material risk", value: "Cleared", sub: "The order is projected again" },
    },
    route: "rules recompute the order",
    entry: "Photograph the slip",
  },
];

const KEYS = ["po", "issue", "timing", "risk"] as const;
type K = (typeof KEYS)[number];

type Seg = { d: string; key: string; len?: number };

export default function Communication() {
  const stageRef = useRef<HTMLDivElement>(null);
  const inView = useInView(stageRef, { amount: 0.45, once: true });
  const [mi, setMi] = useState(0);
  const [run, setRun] = useState(0);
  const [stage, setStage] = useState(-1); // 0 typing,1 scan,2 po,3 issue,4 timing,5 risk,6 done
  const [chars, setChars] = useState(0);
  const [paths, setPaths] = useState<Seg[]>([]);
  const msg = MSGS[mi];
  const total = msg.parts.reduce((a, p) => a + p.t.length, 0);

  const els = useRef<Record<string, HTMLElement | null>>({});
  const reg = (k: string) => (el: HTMLElement | null) => {
    els.current[k] = el;
  };

  // choreography
  useEffect(() => {
    if (!inView) return;
    setStage(0);
    setChars(0);
    const timers: number[] = [];
    const t = (ms: number, fn: () => void) => timers.push(window.setTimeout(fn, ms));
    const iv = window.setInterval(() => setChars((c) => Math.min(total, c + 1)), 1300 / total);
    t(1450, () => {
      clearInterval(iv);
      setChars(total);
      setStage(1);
    });
    t(2900, () => setStage(2));
    t(3900, () => setStage(3));
    t(4900, () => setStage(4));
    t(5900, () => setStage(5));
    t(7100, () => setStage(6));
    return () => {
      timers.forEach(clearTimeout);
      clearInterval(iv);
    };
  }, [inView, mi, run, total]);

  const measure = useCallback(() => {
    const stg = stageRef.current;
    if (!stg) return;
    const sr = stg.getBoundingClientRect();
    const pt = (k: string, mode: "src" | "dst") => {
      const el = els.current[k];
      if (!el) return null;
      const r = el.getBoundingClientRect();
      if (mode === "src") return k === "src-po" ? { x: r.right - sr.left, y: r.top + r.height / 2 - sr.top } : { x: r.left + r.width / 2 - sr.left, y: r.bottom - sr.top };
      return { x: r.left + r.width / 2 - sr.left, y: r.top + r.height / 2 - sr.top };
    };
    const segs: Seg[] = [];
    (["po", "issue", "timing"] as K[]).forEach((k) => {
      const a = pt(k === "po" ? "src-po" : `src-${k}`, "src");
      const b = pt(`row-${k}`, "dst");
      if (a && b) {
        const dx = Math.abs(b.x - a.x);
        const c = Math.max(60, dx * 0.45);
        segs.push({ key: k, d: k === "po" ? `M${a.x},${a.y} C${a.x + c},${a.y} ${b.x - c},${b.y} ${b.x},${b.y}` : `M${a.x},${a.y} C${a.x},${a.y + c} ${b.x - c},${b.y} ${b.x},${b.y}` });
      }
    });
    const ri = pt("row-risk", "dst");
    (["issue", "timing"] as K[]).forEach((k) => {
      const a = pt(`row-${k}`, "dst");
      if (a && ri) segs.push({ key: `inf-${k}`, d: `M${a.x},${a.y} C${a.x - 34},${a.y} ${a.x - 34},${ri.y} ${ri.x},${ri.y}` });
    });
    setPaths(segs);
  }, []);

  useLayoutEffect(() => {
    measure();
  }, [measure, mi, stage >= 1]);
  useEffect(() => {
    window.addEventListener("resize", measure);
    const id = window.setTimeout(measure, 400);
    return () => {
      window.removeEventListener("resize", measure);
      clearTimeout(id);
    };
  }, [measure, mi]);

  const rowShown = (k: K) => stage >= { po: 3, issue: 4, timing: 5, risk: 6 }[k];
  const pathOn = (key: string) => {
    if (key === "po") return stage >= 2;
    if (key === "issue") return stage >= 3;
    if (key === "timing") return stage >= 4;
    return stage >= 5;
  };

  let seen = 0;

  return (
    <section id="language" data-theme="light" className="relative overflow-hidden bg-paper px-5 py-28 md:px-8 md:py-40">
      <div className="weave-light pointer-events-none absolute inset-0 opacity-70" />
      <div className="relative mx-auto max-w-[1280px]">
        <p className="mono text-ink/50">
          <span className="text-amber">05</span> · A message becomes a record
        </p>
        <div className="mt-8 grid gap-8 lg:grid-cols-[1.6fr_1fr] lg:items-end">
          <h2 className="display text-[clamp(2.6rem,7.4vw,6.8rem)]">
            One message often means <em className="text-amber">a date has moved.</em>
          </h2>
          <p className="max-w-sm text-[1.05rem] leading-relaxed text-ink/70">
            Paste the supplier’s note, photograph the delivery slip, or fill in a short form. A person checks and saves it. Code works out which order moves, and by how much.
          </p>
        </div>

        {/* tabs */}
        <div className="mono mt-14 flex flex-wrap items-center gap-2">
          {MSGS.map((m, i) => (
            <button
              key={m.tab}
              onClick={() => {
                setMi(i);
                setRun((r) => r + 1);
                setStage(0);
              }}
              className={`border px-3 py-2 transition-colors ${mi === i ? "border-ink bg-ink text-ivory" : "border-ink/25 text-ink/60 hover:border-ink hover:text-ink"}`}
            >
              {m.tab}
            </button>
          ))}
          <button onClick={() => setRun((r) => r + 1)} className="ml-auto flex items-center gap-2 px-2 py-2 text-ink/60 hover:text-ink" aria-label="Replay">
            <span className="text-base leading-none">↺</span> Replay
          </button>
        </div>

        <div ref={stageRef} className="relative mt-5 grid gap-14 lg:grid-cols-[5fr_1fr_6fr] lg:gap-0">
          {/* message */}
          <div className="relative self-start">
            <div className="relative overflow-hidden border border-ink/25 bg-[#f8f5ee] shadow-[0_30px_60px_-40px_rgba(15,14,12,0.5)]">
              <div className="flex items-center gap-3 border-b border-ink/15 px-4 py-3">
                <span className="grid h-8 w-8 place-items-center bg-ink font-display text-lg text-ivory">{msg.from[0]}</span>
                <div className="min-w-0 leading-tight">
                  <p className="text-sm font-medium">
                    {msg.from} · <span className="text-ink/60">{msg.org}</span>
                  </p>
                  <p className="mono !text-[9.5px] text-ink/45">
                    {msg.channel} · {msg.time}
                  </p>
                </div>
                <span
                  ref={reg("src-po")}
                  className={`mono ml-auto border px-2 py-1 !text-[9.5px] transition-colors duration-500 ${stage >= 1 ? "border-amber bg-amber/15 text-ink" : "border-ink/20 text-ink/40"}`}
                >
                  order · {msg.thread}
                </span>
              </div>
              <div className="relative px-5 pb-8 pt-7 md:px-7">
                <p className="display text-[clamp(1.7rem,3.2vw,2.7rem)] leading-[1.18] text-ink">
                  <span className="text-ink/30">“</span>
                  {msg.parts.map((p, i) => {
                    const start = seen;
                    seen += p.t.length;
                    const vis = Math.max(0, Math.min(p.t.length, chars - start));
                    const content = (
                      <>
                        {p.t.slice(0, vis)}
                        <span className="opacity-0">{p.t.slice(vis)}</span>
                      </>
                    );
                    if (!p.e) return <span key={i}>{content}</span>;
                    const on = stage >= 1;
                    return (
                      <span
                        key={i}
                        ref={reg(`src-${p.e}`)}
                        className="relative inline-block whitespace-pre-wrap transition-colors duration-500"
                        style={{
                          backgroundColor: on ? "rgba(224,122,43,0.22)" : "transparent",
                          boxShadow: on ? "inset 0 -2px 0 #e07a2b" : "none",
                          transitionDelay: on ? `${p.e === "issue" ? 0.3 : 0.8}s` : "0s",
                        }}
                      >
                        {content}
                      </span>
                    );
                  })}
                  <span className="text-ink/30">”</span>
                  {stage === 0 && <span className="caret ml-0.5 inline-block h-[0.8em] w-[2px] translate-y-[0.1em] bg-ink" />}
                </p>
                {stage === 1 && (
                  <div className="pointer-events-none absolute inset-y-0 left-0 w-full">
                    <div className="absolute inset-y-0 w-24 bg-gradient-to-r from-transparent to-amber/30" style={{ animation: "scan 1.4s ease-in-out forwards" }} />
                    <div className="absolute inset-y-0 w-px bg-amber" style={{ animation: "scan 1.4s ease-in-out forwards", marginLeft: "6rem" }} />
                  </div>
                )}
              </div>
              <div className="mono flex items-center justify-between border-t border-ink/15 px-4 py-2.5 !text-[9.5px] text-ink/45">
                <span>{msg.entry}</span>
                <span>{stage >= 1 ? "Saved" : "Entering…"}</span>
              </div>
            </div>
          </div>

          <div className="hidden lg:block" />

          {/* structured record */}
          <div className="relative">
            <div className="overflow-hidden border border-ink bg-ink text-ivory shadow-[0_40px_70px_-40px_rgba(15,14,12,0.8)]">
              <div className="flex items-center justify-between border-b hair-dark px-5 py-3">
                <span className="mono flex items-center gap-2 text-ivory/80">
                  <span className={`h-1.5 w-1.5 rounded-full bg-amber ${stage >= 2 && stage < 6 ? "pulse-dot" : ""}`} />
                  Computed by code
                </span>
                <span className="mono text-ivory/40">{stage >= 6 ? "Order updated" : stage >= 2 ? "Calculating…" : "Waiting"}</span>
              </div>
              <div>
                {KEYS.map((k) => {
                  const r = msg.rows[k];
                  const shown = rowShown(k);
                  return (
                    <div key={k} className="relative flex min-h-[5.2rem] items-center gap-4 border-b hair-dark px-5 py-4 last:border-b-0">
                      <span ref={reg(`row-${k}`)} className="absolute left-[-1px] top-1/2 h-[9px] w-[9px] -ml-[4px] -translate-y-1/2 rotate-45 border border-amber bg-ink" />
                      <AnimatePresence mode="wait">
                        {shown ? (
                          <motion.div key={msg.tab + k} initial={{ opacity: 0, x: -18, filter: "blur(6px)" }} animate={{ opacity: 1, x: 0, filter: "blur(0px)" }} transition={{ duration: 0.7, delay: 0.35 }} className="w-full">
                            <div className="flex items-center justify-between">
                              <p className="mono" style={{ color: k === "risk" ? "#ef5a43" : "#f09a4d" }}>
                                {r.label}
                              </p>
                              {k === "risk" && <span className="mono !text-[9px] text-ivory/45">Computed</span>}
                              {k === "po" && <span className="mono !text-[9px] text-ivory/45">Chosen on the form</span>}
                            </div>
                            <p className="display mt-1 text-[clamp(1.5rem,2.4vw,2.1rem)] leading-none">{r.value}</p>
                            <p className="mt-1 text-[0.8rem] text-ivory/50">{r.sub}</p>
                          </motion.div>
                        ) : (
                          <div key="ph" className="flex w-full items-center gap-3 opacity-40">
                            <span className="h-2 w-20 bg-ivory/20" />
                            <span className="h-2 flex-1 bg-ivory/10" />
                          </div>
                        )}
                      </AnimatePresence>
                    </div>
                  );
                })}
              </div>
              <div className="mono flex items-center justify-between border-t hair-dark px-5 py-3 !text-[9.5px] text-ivory/50">
                <AnimatePresence mode="wait">
                  {stage >= 6 ? (
                    <motion.span key="d" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                      1 entry → 4 facts · {msg.route}
                    </motion.span>
                  ) : (
                    <span key="w">Waiting to save</span>
                  )}
                </AnimatePresence>
                <span className="text-amber">{stage >= 6 ? "Kept as evidence" : ""}</span>
              </div>
            </div>
          </div>

          {/* connecting lines */}
          <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" aria-hidden>
            {paths.map((s) => {
              const on = pathOn(s.key);
              const inf = s.key.startsWith("inf");
              return (
                <g key={s.key + mi}>
                  <motion.path
                    d={s.d}
                    fill="none"
                    stroke={inf ? "#ef5a43" : "#e07a2b"}
                    strokeWidth={inf ? 1.2 : 1.6}
                    strokeDasharray={inf ? "3 5" : undefined}
                    initial={{ pathLength: 0, opacity: 0 }}
                    animate={on ? { pathLength: 1, opacity: 1 } : { pathLength: 0, opacity: 0 }}
                    transition={{ duration: inf ? 0.8 : 1, ease: [0.5, 0, 0.2, 1] }}
                  />
                  {on && !inf && (
                    <rect width="7" height="7" x="-3.5" y="-3.5" fill="#e07a2b" transform="rotate(45)">
                      <animateMotion dur="1s" fill="freeze" path={s.d} rotate="0" keyPoints="0;1" keyTimes="0;1" calcMode="linear" />
                    </rect>
                  )}
                </g>
              );
            })}
          </svg>
        </div>
      </div>
    </section>
  );
}
