import { useRef, useState } from "react";
import { AnimatePresence, motion, MotionValue, useMotionValueEvent, useScroll, useTransform } from "framer-motion";
import { PO } from "../data";

type Sig = { id: string; tag: string; title: string; detail: string; src: string; at: number; ox: number; rot: number; role: string };

// listed in the order a person would *notice* them
const SIGNALS: Sig[] = [
  { id: "prod", tag: "Production", title: "Production behind pace", detail: "Line 7 · 74% of plan, third day running", src: "Line report", at: 0.1, ox: 70, rot: -1.8, role: "Consequence" },
  { id: "fabric", tag: "Material", title: "Fabric short for cutting", detail: `${PO.fabricShort} still to arrive · cutting stops ${PO.cuttingStops}`, src: "Store report", at: 0.28, ox: -90, rot: 1.4, role: "Consequence" },
  { id: "eta", tag: "Supplier", title: "Supplier promise moved", detail: `${PO.etaWas} → ${PO.etaNow} · ${PO.supplier}`, src: "Phone · recorded by Nadia", at: 0.44, ox: 110, rot: -1.1, role: "Root cause" },
  { id: "ship", tag: "Shipment", title: "Ex-factory projected late", detail: `${PO.exf} → ${PO.exfProj} · +${PO.slip} days · Estimated`, src: "Computed from the three above", at: 0.6, ox: -60, rot: 1.9, role: "Impact" },
];
const CAUSAL = ["eta", "fabric", "prod", "ship"];

const STATUS = [
  { k: "ok", label: "On track", color: "#55805a" },
  { k: "warn", label: "Watch", color: "#e8892f" },
  { k: "risk", label: "At risk", color: "#e5452c" },
];

function SignalCard({ s, p, causal, rank, compact }: { s: Sig; p: MotionValue<number>; causal: boolean; rank: number; compact: boolean }) {
  const x = useTransform(p, [0.68, 0.78], [s.ox * (compact ? 0.2 : 1), 0]);
  const rotate = useTransform(p, [0.68, 0.78], [s.rot, 0]);
  const sev = s.id === "ship" || s.id === "eta" || s.id === "fabric" ? "#e5452c" : "#e8892f";
  return (
    <motion.div
      layout
      initial={{ opacity: 0, scale: 0.94, filter: "blur(6px)" }}
      animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
      transition={{ layout: { type: "spring", stiffness: 140, damping: 22 }, duration: 0.6 }}
      style={{ x, rotate }}
      className="cc-line relative border bg-[color-mix(in_srgb,currentColor_5%,transparent)]"
    >
      <span className="absolute inset-y-0 left-0 w-[3px]" style={{ background: sev }} />
      <div className="flex items-start justify-between gap-4 py-3 pl-5 pr-4 md:py-4">
        <div className="min-w-0">
          <p className="mono flex items-center gap-2 opacity-55">
            {s.tag}
            <AnimatePresence>
              {causal && (
                <motion.span initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} className="text-[#e8892f]">
                  · {String(rank + 1).padStart(2, "0")} {s.role}
                </motion.span>
              )}
            </AnimatePresence>
          </p>
          <p className="mt-1 text-[1.02rem] font-medium leading-tight tracking-tight md:text-[1.15rem]">{s.title}</p>
          <p className="mt-1 text-[0.85rem] opacity-60">{s.detail}</p>
        </div>
        <p className="mono hidden shrink-0 pt-0.5 text-right opacity-40 sm:block">{s.src}</p>
      </div>
    </motion.div>
  );
}

export default function Risk() {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress: p } = useScroll({ target: ref, offset: ["start start", "end end"] });
  const [status, setStatus] = useState(0);
  const [shown, setShown] = useState(0);
  const [causal, setCausal] = useState(false);
  const [dark, setDark] = useState(false);
  const [end, setEnd] = useState(false);

  useMotionValueEvent(p, "change", (v) => {
    setStatus(v < 0.24 ? 0 : v < 0.58 ? 1 : 2);
    setShown(SIGNALS.filter((s) => v >= s.at).length);
    setCausal(v > 0.76);
    setDark(v > 0.6);
    setEnd(v > 0.9);
  });

  const bg = useTransform(p, [0, 0.22, 0.4, 0.6], ["#f1ece1", "#f1ece1", "#efdcba", "#0f0e0c"]);
  const fg = useTransform(p, [0, 0.5, 0.6], ["#0f0e0c", "#0f0e0c", "#f1ece1"]);
  const slipV = useTransform(p, [0, 0.22, 0.3, 0.5, 0.64, 0.74], [0, 0, 1, 2, 3, PO.slip]);
  const slip = useTransform(slipV, (v) => `+${Math.round(v)}`);
  const markerLeft = useTransform(slipV, (v) => `${10 + (v / PO.slip) * 80}%`);

  const st = STATUS[status];
  const ordered = causal ? CAUSAL.map((id) => SIGNALS.find((s) => s.id === id)!) : SIGNALS;
  const visible = ordered.filter((s) => causal || SIGNALS.findIndex((x) => x.id === s.id) < shown);

  const lineProgress = useTransform(p, [0.8, 0.9], [0, 1]);

  return (
    <section id="risk" data-theme={dark ? "dark" : "light"} ref={ref} className="relative h-[560vh]">
      <motion.div className="sticky top-0 h-[100svh] overflow-hidden" style={{ backgroundColor: bg, color: fg }}>
        <div className="mx-auto grid h-full max-w-[1400px] grid-rows-[auto_1fr] px-5 pb-6 pt-16 md:px-8 md:pt-20 lg:grid-cols-[1.05fr_1fr] lg:grid-rows-1 lg:gap-14 lg:pb-10">
          {/* left — status */}
          <div className="relative flex flex-col lg:justify-between lg:py-6">
            <div>
              <p className="mono opacity-75">
                <span className="text-amber">04</span> · See what’s at risk
              </p>
              <div className="mt-4 flex items-end gap-5 md:mt-8">
                <div>
                  <p className="mono opacity-75">Purchase order</p>
                  <p className="display whitespace-nowrap text-[clamp(2rem,5vw,4.4rem)] leading-none">PO-2048</p>
                </div>
                <div className="pb-1">
                  <p className="text-sm font-medium">18,000 pieces</p>
                  <p className="text-xs opacity-70">Northgate Apparel · Utility jacket · ex-factory {PO.exf}</p>
                </div>
              </div>
            </div>

            <div className="my-4 lg:my-0">
              <div className="relative h-[clamp(4rem,13vw,10.5rem)] overflow-hidden">
                <AnimatePresence mode="popLayout">
                  <motion.p
                    key={st.k}
                    initial={{ y: "100%", opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    exit={{ y: "-100%", opacity: 0 }}
                    transition={{ duration: 0.6, ease: [0.2, 0.7, 0.2, 1] }}
                    className="display absolute inset-x-0 top-0 whitespace-nowrap text-[clamp(3.4rem,11.5vw,10rem)] uppercase leading-[1]"
                    style={{ color: st.color }}
                  >
                    {st.label}
                  </motion.p>
                </AnimatePresence>
              </div>

              <div className="mt-3 flex items-end gap-5">
                <div className="flex items-baseline gap-2">
                  <motion.span className="display text-[clamp(2.6rem,5vw,4.6rem)] leading-none tabular-nums">{slip}</motion.span>
                  <span className="mono opacity-70">days projected slip · Estimated</span>
                </div>
                <div className="relative mb-2 h-[5px] flex-1">
                  <div className="absolute inset-0 grid grid-cols-3 gap-[3px]">
                    <i className="bg-[#6f9a74]/70" />
                    <i className="bg-[#e8892f]/80" />
                    <i className="bg-[#e5452c]" />
                  </div>
                  <motion.span style={{ left: markerLeft }} className="absolute -top-2 h-[21px] w-px bg-current">
                    <span className="absolute -left-[3px] -top-[3px] h-[7px] w-[7px] rotate-45 bg-current" />
                  </motion.span>
                </div>
              </div>
            </div>

            <div className="min-h-[7rem] lg:min-h-[8.5rem]">
              <AnimatePresence mode="wait">
                {end ? (
                  <motion.p key="end" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.7 }} className="display max-w-[24ch] text-[clamp(1.5rem,2.8vw,2.5rem)] leading-[1.1]">
                    Each risk lists its reasons, <em className="text-amber">and each reason links to its evidence.</em>
                  </motion.p>
                ) : (
                  <motion.p key="hint" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="mono max-w-xs opacity-55">
                    {shown === 0 ? "Everything looks fine." : shown < 4 ? "Signals arrive one at a time. Each looks like its own problem." : "Four systems report four problems. All four trace back to one supplier promise."}
                  </motion.p>
                )}
              </AnimatePresence>
            </div>
          </div>

          {/* right — signals */}
          <div className="relative flex flex-col justify-start pt-2 lg:justify-center lg:pt-0">
            <div className="relative flex flex-col gap-2.5 md:gap-3.5">
              {/* causal spine */}
              {causal && (
                <motion.div className="pointer-events-none absolute bottom-6 left-[-14px] top-6 w-px origin-top bg-[#e5452c] max-lg:hidden" style={{ scaleY: lineProgress }} />
              )}
              <AnimatePresence initial={false}>
                {visible.map((s) => (
                  <SignalCard key={s.id} s={s} p={p} causal={causal} rank={CAUSAL.indexOf(s.id)} compact={false} />
                ))}
              </AnimatePresence>
              {shown === 0 && (
                <div className="mono cc-line border border-dashed p-5 opacity-75">No exceptions</div>
              )}
            </div>
            <AnimatePresence>
              {causal && (
                <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ delay: 0.5 }} className="mono mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 opacity-70">
                  <span>Supplier ETA</span>→<span>Fabric</span>→<span>Cutting</span>→<span>Output</span>→<span className="text-[#e5452c]">Ship date</span>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </motion.div>
    </section>
  );
}
