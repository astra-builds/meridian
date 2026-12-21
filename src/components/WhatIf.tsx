/* A supposed disruption: what lost days would cost one order, and what to
   protect when a factory loses output. The What if screen, with its figures. */
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useInView } from "framer-motion";
import { CLIFF, PO, PROTECT } from "../data";

const usd = (n: number) => `$${n.toLocaleString("en-US")}`;
const EASE = [0.2, 0.7, 0.2, 1] as const;
const TOP = Math.max(...CLIFF);
const FREE = CLIFF.filter((c) => c === 0).length;
const LONGEST = Math.max(...PROTECT.map((p) => p.buffer));

export default function WhatIf() {
  const ref = useRef<HTMLDivElement>(null);
  const seen = useInView(ref, { amount: 0.5 });
  const [day, setDay] = useState(FREE + 1);
  const [first, setFirst] = useState(false);
  const [manual, setManual] = useState(false);

  useEffect(() => {
    if (manual || !seen) return;
    const id = setInterval(() => setFirst((f) => !f), 3800);
    return () => clearInterval(id);
  }, [manual, seen]);

  const missed = PROTECT.filter((p) => (first ? p.first : p.equal) > p.buffer).length;
  return (
    <section id="whatif" data-theme="light" className="relative overflow-hidden bg-paper px-5 py-28 md:px-8 md:py-40">
      <div className="weave-light pointer-events-none absolute inset-0 opacity-70" />
      <div className="relative mx-auto max-w-[1280px]">
        <p className="mono text-ink/65">
          <span className="text-[#9a5410]">09</span> · What if
        </p>
        <div className="mt-8 grid gap-8 lg:grid-cols-[1.6fr_1fr] lg:items-end">
          <motion.h2 className="display text-[clamp(2.6rem,7.4vw,6.8rem)]" initial={{ opacity: 0, y: 40 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.4 }} transition={{ duration: 1, ease: EASE }}>
            Ask before it happens. <em className="text-amber">What would it hit?</em>
          </motion.h2>
          <p className="max-w-sm text-[1.05rem] leading-relaxed text-ink/70">Suppose a factory closes, loses power, or a supplier is late. Meridian tries it on every open order and saves nothing.</p>
        </div>
        <p className="mono mt-10 inline-block border border-dashed border-[#9a5410] px-3 py-2 text-[#9a5410]">Hypothetical · nothing here has happened</p>

        <div className="mt-10 grid gap-16 border-t hair pt-10 lg:grid-cols-2 lg:gap-14">
          {/* what lost days would cost */}
          <div>
            <p className="mono text-ink/65">{PO.id} · factory closed, by working days</p>
            <div className="mt-5 min-h-[9rem]">
              <AnimatePresence mode="wait">
                <motion.div key={day} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.3 }}>
                  <p className="display text-[clamp(2.2rem,4.4vw,3.8rem)] leading-none">
                    {CLIFF[day - 1] ? <>Day {day} brings it to <span className="text-[#c8321d]">{usd(CLIFF[day - 1])}</span></> : <>Day {day} adds <span className="text-[#3f6a45]">no freight</span></>}
                  </p>
                  <p className="mt-3 max-w-[44ch] text-[0.95rem] text-ink/70">
                    {CLIFF[day - 1] ? `The vessel is missed. This is the cheapest split between sea and air, if the buyer and the letter of credit allow it.` : `The order can stop for ${FREE} working days and still make its vessel.`}
                  </p>
                </motion.div>
              </AnimatePresence>
            </div>
            <div className="mt-6 grid h-52 grid-flow-col auto-cols-fr items-end gap-2 border-b border-ink/40" role="group" aria-label="Working days closed">
              {CLIFF.map((cost, i) => (
                <button key={i} type="button" aria-pressed={day === i + 1} aria-label={`${i + 1} working ${i ? "days" : "day"}: ${cost ? usd(cost) : "no added freight"}`} onClick={() => setDay(i + 1)} onMouseEnter={() => setDay(i + 1)} className="group relative flex h-full items-end">
                  <motion.i
                    aria-hidden
                    className="block w-full origin-bottom transition-colors"
                    style={{ height: `${Math.max(1.5, (cost / TOP) * 100)}%`, background: cost ? (day === i + 1 ? "#c8321d" : "#e07a2b") : day === i + 1 ? "#3f6a45" : "#8fb093" }}
                    initial={{ scaleY: 0 }}
                    whileInView={{ scaleY: 1 }}
                    viewport={{ once: true }}
                    transition={{ duration: 0.7, delay: 0.1 + i * 0.08, ease: EASE }}
                  />
                </button>
              ))}
            </div>
            <div aria-hidden className="mono mt-2 grid grid-flow-col auto-cols-fr gap-2 text-center !text-[10px] text-ink/70">
              {CLIFF.map((_, i) => (
                <span key={i}>{i + 1}</span>
              ))}
            </div>
          </div>

          {/* what to protect first */}
          <div ref={ref}>
            <p className="mono text-ink/65">{PO.factory} · half its output for 10 working days</p>
            <div className="mt-5 flex flex-wrap gap-2" role="group" aria-label="How the output left is shared">
              {[
                [false, "Cut every order equally"],
                [true, "Protect the smallest buffer"],
              ].map(([value, label]) => (
                <button
                  key={String(label)}
                  type="button"
                  aria-pressed={first === value}
                  onClick={() => {
                    setManual(true);
                    setFirst(value as boolean);
                  }}
                  className={`mono border px-3 py-2 transition-colors ${first === value ? "border-ink bg-ink text-ivory" : "border-ink/25 text-ink/70 hover:border-ink hover:text-ink"}`}
                >
                  {label}
                </button>
              ))}
            </div>
            <p className="display mt-6 text-[clamp(1.9rem,3.4vw,3rem)] leading-none" style={{ color: missed ? "#c8321d" : "#3f6a45" }}>
              {missed ? `${missed} order misses its vessel` : "No order misses, others wait"}
            </p>
            <ul className="mt-7 space-y-3.5">
              {PROTECT.map((p) => {
                const lost = first ? p.first : p.equal;
                const over = lost > p.buffer;
                return (
                  <li key={p.po} className="grid grid-cols-[4.6rem_minmax(0,1fr)_6.4rem] items-center gap-3 text-[0.85rem]">
                    <span className="font-mono text-[12px]">{p.po}</span>
                    <span className="relative block h-3">
                      <i aria-hidden className="absolute inset-y-0 left-0 border border-ink/35" style={{ width: `${(p.buffer / LONGEST) * 100}%` }} />
                      <motion.i aria-hidden className="absolute inset-y-0 left-0" initial={false} animate={{ width: `${(lost / LONGEST) * 100}%`, backgroundColor: over ? "#c8321d" : "#e07a2b" }} transition={{ duration: 0.7, ease: EASE }} />
                    </span>
                    <span className={over ? "font-medium text-[#c8321d]" : "text-ink/70"}>{lost ? `${lost} days later` : "no delay"}</span>
                  </li>
                );
              })}
            </ul>
            <p className="mt-6 max-w-[52ch] text-[0.85rem] leading-relaxed text-ink/65">Outline: the buffer, the working days the whole order could stop and still make its vessel. Filled: how many working days later it would finish. Red: it would miss its vessel. A simple rule checked on sample scenarios, not the best possible schedule.</p>
          </div>
        </div>
        <p className="mono mt-14 max-w-[110ch] !text-[10.5px] normal-case leading-relaxed tracking-normal text-ink/60">Illustrative data. Estimated, with each order tried by itself. Washing, printing and embroidery are not modelled.</p>
      </div>
    </section>
  );
}
