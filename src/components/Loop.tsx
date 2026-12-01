import { ReactNode, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useInView, useScroll, useTransform } from "framer-motion";

const OPTIONS = [
  { id: "air", t: "Air-freight 40%", cost: "$18,400", gain: "Recovers 3 days", rec: true },
  { id: "split", t: "Split shipment", cost: "$4,100", gain: "Recovers 1 day", rec: false },
  { id: "talk", t: "Renegotiate ex-factory", cost: "No cost", gain: "Needs buyer’s agreement", rec: false },
];

function Stage({ n, word, children, onActive, dimmed }: { n: string; word: string; children: ReactNode; onActive?: (a: boolean) => void; dimmed?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const active = useInView(ref, { margin: "-42% 0px -42% 0px" });
  useEffect(() => onActive?.(active), [active, onActive]);
  return (
    <div ref={ref} className="relative grid min-h-[44vh] grid-cols-[28px_1fr] gap-x-5 py-8 md:min-h-[58vh] md:grid-cols-[1fr_56px_1fr] md:gap-x-10 md:py-10">
      <div className="hidden items-center justify-end md:flex">
        <motion.div animate={{ opacity: active ? 1 : 0.22, x: active ? 0 : -14 }} transition={{ duration: 0.7, ease: [0.2, 0.7, 0.2, 1] }} className="text-right">
          <p className="mono text-amber">{n}</p>
          <h3 className="display text-[clamp(3rem,7vw,6.5rem)]">{word}</h3>
        </motion.div>
      </div>
      {/* node on the line */}
      <div className="relative flex justify-center">
        <motion.span
          className="absolute top-1/2 -mt-[7px] h-[14px] w-[14px] rotate-45 border border-ivory/40"
          animate={{ backgroundColor: active ? "#e07a2b" : "#0f0e0c", scale: active ? 1.25 : 1, borderColor: active ? "#e07a2b" : "rgba(241,236,225,0.4)" }}
        />
      </div>
      <div className="flex flex-col justify-center">
        <div className="mb-3 md:hidden">
          <p className="mono text-amber">{n}</p>
          <h3 className="display text-[clamp(2.2rem,10vw,3.4rem)]">{word}</h3>
        </div>
        <motion.div animate={{ opacity: active ? 1 : dimmed ? 0.15 : 0.3, x: active ? 0 : 16 }} transition={{ duration: 0.7, ease: [0.2, 0.7, 0.2, 1] }}>
          {children}
        </motion.div>
      </div>
    </div>
  );
}

const Card = ({ children, className = "" }: { children: ReactNode; className?: string }) => (
  <div className={`max-w-md border hair-dark bg-coal p-4 md:p-5 ${className}`}>{children}</div>
);

export default function Loop() {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 55%", "end 55%"] });
  const fill = useTransform(scrollYProgress, [0, 1], [0, 1]);

  const [choice, setChoice] = useState("air");
  const [hold, setHold] = useState(0);
  const [approved, setApproved] = useState(false);
  const raf = useRef(0);
  const t0 = useRef(0);

  const stop = () => {
    cancelAnimationFrame(raf.current);
    if (!approved) setHold(0);
  };
  const start = () => {
    if (approved) return;
    t0.current = performance.now();
    const step = (now: number) => {
      const v = Math.min(1, (now - t0.current) / 1200);
      setHold(v);
      if (v >= 1) {
        setApproved(true);
        return;
      }
      raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
  };
  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  const opt = OPTIONS.find((o) => o.id === choice)!;
  const reset = () => {
    setApproved(false);
    setHold(0);
  };

  const done = [
    `Forwarder booked · ${opt.id === "air" ? "air, 14 Mar" : opt.id === "split" ? "split, 2 vessels" : "date change request"}`,
    "Northgate Apparel notified",
    "Line 7 overtime scheduled",
    "Plan and promised dates updated",
  ];

  return (
    <section id="loop" data-theme="dark" ref={ref} className="relative bg-ink px-5 pb-10 pt-28 text-ivory md:px-8 md:pt-40">
      <div className="weave-dark pointer-events-none absolute inset-0 opacity-60" />
      <div className="relative mx-auto max-w-[1200px]">
        <p className="mono text-ivory/50">
          <span className="text-amber">08</span> — From insight to action
        </p>
        <h2 className="display mt-8 max-w-[14ch] text-[clamp(2.8rem,8vw,7.6rem)] md:max-w-[18ch]">
          Understanding is only useful <em className="text-amber">when it moves.</em>
        </h2>
        <p className="mt-6 max-w-md text-[1.05rem] leading-relaxed text-ivory/60">One loop, always in the same order, with a person at the one point that matters. Try it.</p>

        <div className="relative mt-20 md:mt-28">
          {/* the line */}
          <div className="absolute bottom-0 left-[13px] top-0 w-px bg-ivory/15 md:left-1/2 md:-ml-px" />
          <motion.div className="absolute bottom-0 left-[13px] top-0 w-px origin-top bg-amber md:left-1/2 md:-ml-px" style={{ scaleY: fill }} />

          <Stage n="01" word="Signal">
            <Card>
              <p className="mono text-ivory/45">Supplier · Rashid · 09:41</p>
              <p className="display mt-2 text-[1.6rem] leading-tight">“The remaining fabric will arrive Wednesday.”</p>
            </Card>
          </Stage>

          <Stage n="02" word="Understanding">
            <Card>
              <p className="mono text-ivory/45">Matched to PO-2048</p>
              <div className="mt-2 space-y-2 text-sm">
                <p className="flex justify-between border-b hair-dark pb-2">
                  <span className="text-ivory/60">Shell fabric</span>
                  <span>3,200 m outstanding</span>
                </p>
                <p className="flex justify-between">
                  <span className="text-ivory/60">Supplier ETA</span>
                  <span className="text-ember">Mon 12 → Wed 14</span>
                </p>
              </div>
            </Card>
          </Stage>

          <Stage n="03" word="Risk">
            <Card>
              <div className="flex items-end justify-between">
                <div>
                  <p className="mono text-ivory/45">PO-2048 · Northgate</p>
                  <p className="display mt-1 text-[2.4rem] uppercase leading-none text-[#ef5a43]">At risk</p>
                </div>
                <p className="display text-[3.2rem] leading-none">87</p>
              </div>
              <p className="mt-3 text-sm text-ivory/60">Ship date moves 14 Mar → 18 Mar. Cutting on Line 7 stops Monday.</p>
            </Card>
          </Stage>

          <Stage n="04" word="Decision">
            <div className="max-w-md space-y-2">
              <p className="mono text-ivory/45">Options prepared · choose one</p>
              {OPTIONS.map((o) => (
                <button
                  key={o.id}
                  onClick={() => {
                    setChoice(o.id);
                    reset();
                  }}
                  className={`block w-full border p-4 text-left transition-colors ${choice === o.id ? "border-amber bg-amber/10" : "hair-dark hover:bg-ivory/[0.04]"}`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[0.98rem]">{o.t}</span>
                    {o.rec && <span className="mono !text-[9px] text-amber">Recommended</span>}
                  </div>
                  <div className="mono mt-1.5 flex gap-4 !text-[10px] text-ivory/50">
                    <span>{o.cost}</span>
                    <span>{o.gain}</span>
                  </div>
                </button>
              ))}
            </div>
          </Stage>

          <Stage n="05" word="Human approval">
            <Card className="!max-w-md">
              <p className="mono text-ivory/45">Requires approval · Merchandising lead</p>
              <p className="display mt-2 text-[1.7rem] leading-tight">
                {opt.t}, <span className="text-ivory/60">{opt.cost}</span>
              </p>
              <button
                onPointerDown={start}
                onPointerUp={stop}
                onPointerLeave={stop}
                onPointerCancel={stop}
                onKeyDown={(e) => {
                  if ((e.key === " " || e.key === "Enter") && !e.repeat) start();
                }}
                onKeyUp={(e) => {
                  if (e.key === " " || e.key === "Enter") stop();
                }}
                disabled={approved}
                className="mono relative mt-5 block w-full select-none overflow-hidden border border-amber px-4 py-4 text-left text-ivory touch-none"
              >
                <span className="absolute inset-y-0 left-0 bg-amber" style={{ width: `${hold * 100}%` }} />
                <span className={`relative flex items-center justify-between ${hold > 0.5 || approved ? "text-ink" : ""}`}>
                  <span>{approved ? "Approved by you" : hold > 0 ? "Keep holding…" : "Hold to approve"}</span>
                  <span>{approved ? "✓" : "●"}</span>
                </span>
              </button>
              <p className="mt-2 text-xs text-ivory/40">Meridian never executes a consequential action on its own.</p>
            </Card>
          </Stage>

          <Stage n="06" word="Action" dimmed={!approved}>
            <Card>
              <p className="mono text-ivory/45">{approved ? "Executed" : "Waiting for approval"}</p>
              <ul className="mt-3 space-y-2.5 text-sm">
                {done.map((d, i) => (
                  <li key={d} className="flex items-center gap-3">
                    <motion.span
                      className="grid h-4 w-4 place-items-center border text-[10px]"
                      animate={{ borderColor: approved ? "#e07a2b" : "rgba(241,236,225,0.25)", backgroundColor: approved ? "#e07a2b" : "rgba(0,0,0,0)", color: "#0f0e0c" }}
                      transition={{ delay: approved ? 0.25 + i * 0.35 : 0 }}
                    >
                      {approved ? "✓" : ""}
                    </motion.span>
                    <span className={approved ? "text-ivory" : "text-ivory/35"}>{d}</span>
                  </li>
                ))}
              </ul>
              <AnimatePresence>
                {approved && (
                  <motion.button
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 1.8 }}
                    onClick={() => {
                      reset();
                      const el = ref.current;
                      if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY + 300, behavior: "smooth" });
                    }}
                    className="mono mt-5 flex items-center gap-2 border-b border-amber pb-0.5 text-amber"
                  >
                    ↺ The outcome becomes the next signal
                  </motion.button>
                )}
              </AnimatePresence>
            </Card>
          </Stage>
        </div>
      </div>
    </section>
  );
}
