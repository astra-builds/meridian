import { ReactNode, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useInView, useScroll, useTransform } from "framer-motion";

import { OPTIONS as ALL_OPTIONS, PO, WHOSE } from "../data";

const OPTIONS = ALL_OPTIONS;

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

  const [choice, setChoice] = useState(OPTIONS[0].id);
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
    "Buyer email drafted from the approved figures",
    `${PO.recordedBy} approves it and sends it from their own mail`,
    /* Only an option that adds freight leaves something to share. */
    ...(opt.id === "next" ? [] : ["A request to share the added freight, with its dated records, ready for the manager"]),
    "Decision kept with the figures it was made on",
  ];

  return (
    <section id="loop" data-theme="dark" ref={ref} className="relative bg-ink px-5 pb-10 pt-28 text-ivory md:px-8 md:pt-40">
      <div className="weave-dark pointer-events-none absolute inset-0 opacity-60" />
      <div className="relative mx-auto max-w-[1200px]">
        <p className="mono text-ivory/50">
          <span className="text-amber">08</span> · From insight to action
        </p>
        <h2 className="display mt-8 max-w-[14ch] text-[clamp(2.8rem,8vw,7.6rem)] md:max-w-[18ch]">
          From one message <em className="text-amber">to an approved decision.</em>
        </h2>
        <p className="mt-6 max-w-md text-[1.05rem] leading-relaxed text-ivory/60">One loop, always in the same order, with a person at the one point that matters. Try it.</p>

        <div className="relative mt-20 md:mt-28">
          {/* the line */}
          <div className="absolute bottom-0 left-[13px] top-0 w-px bg-ivory/15 md:left-1/2 md:-ml-px" />
          <motion.div className="absolute bottom-0 left-[13px] top-0 w-px origin-top bg-amber md:left-1/2 md:-ml-px" style={{ scaleY: fill }} />

          <Stage n="01" word="Signal">
            <Card>
              <p className="mono text-ivory/60">Message · {PO.contact} · {PO.supplier} · {PO.recordedAt}</p>
              <p className="display mt-2 text-[1.6rem] leading-tight">The last {PO.fabricShort} of olive now comes {PO.etaNow}.</p>
            </Card>
          </Stage>

          <Stage n="02" word="Record">
            <Card>
              <p className="mono text-ivory/60">{PO.id} · recorded by {PO.recordedBy}, the merchandiser</p>
              <div className="mt-2 space-y-2 text-sm">
                <p className="flex justify-between border-b hair-dark pb-2">
                  <span className="text-ivory/65">Shell fabric</span>
                  <span>{PO.fabricShort} still to arrive</span>
                </p>
                <p className="flex justify-between">
                  <span className="text-ivory/65">Supplier promise</span>
                  <span className="text-ember">
                    {PO.etaWas} → {PO.etaNow}
                  </span>
                </p>
              </div>
            </Card>
          </Stage>

          <Stage n="03" word="Risk">
            <Card>
              <div className="flex items-end justify-between">
                <div>
                  <p className="mono text-ivory/60">PO-2048 · Northgate</p>
                  <p className="display mt-1 text-[2.4rem] uppercase leading-none text-[#ef5a43]">At risk</p>
                </div>
                <div className="text-right">
                  <p className="display text-[3.2rem] leading-none">+{PO.slip} days</p>
                  <p className="mono !text-[11px] text-ivory/60">Projected slip · Estimated</p>
                </div>
              </div>
              <p className="mt-3 text-sm text-ivory/70">
                Ex-factory {PO.exf} → {PO.exfProj}. The booked vessel’s cut-off is {PO.cutoff}. {WHOSE.buyer} of the {PO.slip} days follow the new date from the supplier the buyer chose. Estimated.
              </p>
            </Card>
          </Stage>

          <Stage n="04" word="Decision">
            <div className="max-w-md space-y-2">
              <p className="mono text-ivory/60">Four options · the manager chooses one</p>
              {OPTIONS.map((o) => (
                <button
                  key={o.id}
                  disabled={!o.possible}
                  onClick={() => {
                    setChoice(o.id);
                    reset();
                  }}
                  className={`block w-full border p-4 text-left transition-colors disabled:opacity-45 ${choice === o.id ? "border-amber bg-amber/10" : "hair-dark hover:bg-ivory/[0.04]"}`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[0.98rem]">{o.t}</span>
                    <span className="mono whitespace-nowrap !text-[11px] text-ivory/60">{o.cost}</span>
                  </div>
                  <p className="mt-1.5 text-[0.85rem] leading-snug text-ivory/65">{o.effect}</p>
                </button>
              ))}
            </div>
          </Stage>

          <Stage n="05" word="Human approval">
            <Card className="!max-w-md">
              <p className="mono text-ivory/60">Requires approval · Manager</p>
              <p className="display mt-2 text-[1.7rem] leading-tight">
                {opt.t}, <span className="text-ivory/65">{opt.cost}</span>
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
                  <span>{approved ? "Approved by the manager" : hold > 0 ? "Keep holding…" : "Hold to approve"}</span>
                  <span>{approved ? "✓" : "●"}</span>
                </span>
              </button>
              <p className="mt-2 text-xs text-ivory/60">Meridian never acts on its own, and it sends nothing.</p>
            </Card>
          </Stage>

          <Stage n="06" word="Action" dimmed={!approved}>
            <Card>
              <p className="mono text-ivory/60">{approved ? "What happens next" : "Waiting for approval"}</p>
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
                    <span className={approved ? "text-ivory" : "text-ivory/50"}>{d}</span>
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
                    ↺ Run it again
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
