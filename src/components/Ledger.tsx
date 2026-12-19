/* What late orders cost, and the question that comes before the next yes. Both
   are screens of the product: Analytics, and "Can we take it?". */
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useInView } from "framer-motion";
import { CHECKS, CHECK_QTY, LATE, PO, type Status } from "../data";

const usd = (n: number) => `$${n.toLocaleString("en-US")}`;
const EASE = [0.2, 0.7, 0.2, 1] as const;

const SHARES: { label: string; value: number; fill: string }[] = [
  { label: "Our own delays", value: LATE.factory, fill: "rgba(15,14,12,0.78)" },
  { label: "Buyer’s supplier, they agreed to share", value: LATE.agreed, fill: "#55805a" },
  { label: "Buyer’s supplier, asked but not agreed", value: LATE.refused, fill: "rgba(15,14,12,0.28)" },
  { label: "Buyer’s supplier, never raised", value: LATE.neverRaised, fill: "#e07a2b" },
];

/* Dark enough to read as text on ivory. */
const TONE: Record<Status, string> = { ok: "#3f6a45", warn: "#9a5410", risk: "#c8321d" };
/* The chart's full height, as a percentage of normal hours. */
const TOP = 160;

export default function Ledger() {
  const ref = useRef<HTMLDivElement>(null);
  const seen = useInView(ref, { amount: 0.5 });
  const [pick, setPick] = useState(0);
  const [manual, setManual] = useState(false);
  const check = CHECKS[pick];

  useEffect(() => {
    if (manual || !seen) return;
    const id = setInterval(() => setPick((i) => (i + 1) % CHECKS.length), 3600);
    return () => clearInterval(id);
  }, [manual, seen]);

  return (
    <section id="ledger" data-theme="light" className="relative overflow-hidden bg-ivory px-5 py-28 md:px-8 md:py-40">
      <div className="weave-light pointer-events-none absolute inset-0 opacity-70" />
      <div className="relative mx-auto max-w-[1280px]">
        <p className="mono text-ink/65">
          <span className="text-[#9a5410]">10</span> · The next order
        </p>
        <div className="mt-8 grid gap-8 lg:grid-cols-[1.6fr_1fr] lg:items-end">
          <motion.h2 className="display text-[clamp(2.6rem,7.4vw,6.8rem)]" initial={{ opacity: 0, y: 40 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.4 }} transition={{ duration: 1, ease: EASE }}>
            Know what late cost you, <em className="text-amber">before you say yes again.</em>
          </motion.h2>
          <p className="max-w-sm text-[1.05rem] leading-relaxed text-ink/70">Every decision is kept, so what late orders cost adds up to a figure you can discuss with the buyer. The same records show if the next order fits.</p>
        </div>

        <div className="mt-16 grid gap-16 border-t hair pt-10 md:mt-24 lg:grid-cols-2 lg:gap-14">
          {/* Analytics */}
          <div>
            <p className="mono text-ink/65">Analytics · six months</p>
            <p className="display mt-5 text-[clamp(3.4rem,7vw,6rem)] leading-none">{usd(LATE.total)}</p>
            <p className="mt-3 max-w-[44ch] text-[0.95rem] leading-relaxed text-ink/70">
              added to rescue {LATE.rescued} of {LATE.shipped} shipped orders. That is about {LATE.wages.toLocaleString("en-US")} months of the recommended minimum wage.
            </p>
            <div className="mt-8 flex h-12 gap-[3px]" aria-hidden>
              {SHARES.map((s, i) => (
                <motion.i key={s.label} className="block h-full origin-left" style={{ background: s.fill, width: `${(s.value / LATE.total) * 100}%` }} initial={{ scaleX: 0 }} whileInView={{ scaleX: 1 }} viewport={{ once: true, amount: 0.8 }} transition={{ duration: 0.7, delay: 0.2 + i * 0.25, ease: EASE }} />
              ))}
            </div>
            <dl className="mt-5">
              {SHARES.map((s, i) => (
                <div key={s.label} className="flex items-center justify-between gap-4 border-b hair py-2.5 text-[0.95rem]">
                  <dt className={`flex items-center gap-3 ${i === 3 ? "font-medium" : "text-ink/70"}`}>
                    <i aria-hidden className="h-2.5 w-2.5 shrink-0 rotate-45" style={{ background: s.fill }} />
                    {s.label}
                  </dt>
                  <dd className={`tabular-nums ${i === 3 ? "font-medium" : ""}`}>{usd(s.value)}</dd>
                </div>
              ))}
            </dl>
          </div>

          {/* Can we take it? */}
          <div ref={ref}>
            <p className="mono text-ink/65">Can we take it? · {PO.factory} · {CHECK_QTY.toLocaleString("en-US")} pieces</p>
            <div className="mt-5 flex flex-wrap gap-2" role="group" aria-label="The date the buyer wants">
              {CHECKS.map((c, i) => (
                <button
                  key={c.date}
                  type="button"
                  aria-pressed={pick === i}
                  onClick={() => {
                    setManual(true);
                    setPick(i);
                  }}
                  className={`mono border px-3 py-2 transition-colors ${pick === i ? "border-ink bg-ink text-ivory" : "border-ink/25 text-ink/70 hover:border-ink hover:text-ink"}`}
                >
                  {c.date}
                </button>
              ))}
            </div>
            <div className="mt-6 min-h-[7.5rem]">
              <AnimatePresence mode="wait">
                <motion.div key={pick} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.35 }}>
                  <p className="display text-[clamp(2rem,3.8vw,3.3rem)] leading-none" style={{ color: TONE[check.status] }}>{check.verdict}</p>
                  <p className="mt-3 text-[0.95rem] text-ink/70">{check.note}</p>
                </motion.div>
              </AnimatePresence>
            </div>
            {/* sewing load by week, against a normal week and the set limit */}
            <div className="relative mt-6 h-56 border-b border-ink/40">
              {[
                [100, "Normal hours"],
                [125, "Set limit"],
              ].map(([at, label]) => (
                <div key={label} className={`absolute inset-x-0 border-t ${at === 125 ? "border-[#c8321d]/60" : "border-dashed border-ink/35"}`} style={{ bottom: `${(Number(at) / TOP) * 100}%` }}>
                  <span className={`mono absolute bottom-1 right-0 !text-[10px] ${at === 125 ? "text-[#c8321d]" : "text-ink/65"}`}>{label}</span>
                </div>
              ))}
              <div className="absolute inset-y-0 left-0 grid w-[68%] grid-cols-3 gap-4">
                {[0, 1, 2].map((i) => {
                  const w = check.weeks[i];
                  return (
                    <div key={i} className="relative h-full">
                      <motion.i aria-hidden className="absolute inset-x-0 bottom-0 block" initial={false} animate={{ height: `${((w?.after ?? 0) / TOP) * 100}%`, backgroundColor: !w || w.after <= 100 ? "#55805a" : w.after <= 125 ? "#e8892f" : "#e5452c" }} transition={{ duration: 0.8, ease: EASE }} />
                      <motion.i aria-hidden className="absolute inset-x-0 bottom-0 block bg-ink/75" initial={false} animate={{ height: `${((w?.before ?? 0) / TOP) * 100}%` }} transition={{ duration: 0.8, ease: EASE }} />
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="mt-2 grid w-[68%] grid-cols-3 gap-4">
              {[0, 1, 2].map((i) => (
                <p key={i} className="mono min-h-[2.4em] !text-[10px] text-ink/70">
                  {check.weeks[i] && (
                    <>
                      Week of {check.weeks[i].start}
                      <span className="block text-ink">{check.weeks[i].after}%</span>
                    </>
                  )}
                </p>
              ))}
            </div>
            <p className="mt-4 text-[0.85rem] text-ink/65">Dark: sewing already booked. Colour: this order. Estimated, and sewing only.</p>
          </div>
        </div>
        <p className="mono mt-14 max-w-[110ch] !text-[10.5px] normal-case leading-relaxed tracking-normal text-ink/60">
          Illustrative sample history, not real factory performance. Minimum wage of Tk 17,000 (US$136) a month, as recommended by the wage board in November 2026, via Human Rights Watch.
        </p>
      </div>
    </section>
  );
}
