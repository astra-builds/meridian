import { useEffect, useState } from "react";
import { motion } from "framer-motion";

const LAYERS = [
  {
    name: "Rules",
    verb: "Calculates",
    q: "Will PO-2048 make its vessel?",
    a: "No: 4,000 m of olive is still to come. Code projects the date, then runs it again without each delay to estimate what it adds. Same records, same answer.",
    does: ["Quantities and balances", "Dates and projections", "Risks with evidence", "What each delay adds"],
  },
  {
    name: "Options",
    verb: "Compares",
    q: "What does each way out cost?",
    a: "Overtime, air, a split or the next vessel, each against the booked shipment. Still code: every figure opens to its inputs, and a missing condition blocks the option.",
    does: ["Added freight and overtime", "Break-even discount", "Conditions to meet"],
  },
  {
    name: "Generative AI",
    verb: "Reads and phrases",
    q: "What do we gain and give up with a split?",
    a: "A language model words the trade-offs and the opening of the buyer email. It also reads a supplier’s note or a delivery slip, for a person to check. The whole loop runs with it switched off.",
    does: ["Explain trade-offs", "Draft the email opening", "Read a supplier’s note", "Read a delivery slip"],
  },
  {
    name: "Human",
    verb: "Decides",
    q: "Split PO-2048? About $8,000 of extra freight.",
    a: "The manager approves the option and any request to share its cost. The merchandiser approves the email. Meridian sends nothing.",
    does: ["Approve or decline", "Own the trade-off", "Stay accountable"],
  },
];

function Glyph({ i, on }: { i: number; on: boolean }) {
  const amber = "#f09a4d";
  const dim = "rgba(241,236,225,0.35)";
  if (i === 0) {
    return (
      <svg viewBox="0 0 200 120" className="h-full w-full">
        {Array.from({ length: 5 }).map((_, r) =>
          Array.from({ length: 9 }).map((__, c) => {
            const hot = r === 2;
            return (
              <motion.rect
                key={r + "-" + c}
                x={10 + c * 21}
                y={8 + r * 20}
                width="14"
                height="14"
                fill={hot && on ? amber : "none"}
                stroke={hot && on ? amber : dim}
                strokeWidth="1"
                animate={{ opacity: on ? 1 : 0.55 }}
                transition={{ delay: on && hot ? c * 0.05 : 0 }}
              />
            );
          })
        )}
        <text x="100" y="116" textAnchor="middle" fill={on ? amber : dim} style={{ fontSize: 10, fontFamily: "var(--font-mono)" }}>
          needed − on hand = 4,000 m
        </text>
      </svg>
    );
  }
  if (i === 1) {
    /* four options side by side, the one with the least added freight lit */
    return (
      <svg viewBox="0 0 200 120" className="h-full w-full">
        {[24, 92, 34, 12].map((h, k) => (
          <motion.rect key={k} x={28 + k * 40} width="24" y={104 - h} height={h} fill={on && k === 2 ? amber : "none"} stroke={on && k === 2 ? amber : dim} strokeWidth="1" strokeDasharray={k === 3 ? "3 3" : undefined} initial={false} animate={{ scaleY: on ? 1 : 0.55 }} style={{ originY: 1 }} transition={{ duration: 0.7, delay: on ? k * 0.12 : 0 }} />
        ))}
        <path d="M20 104H188" stroke={dim} />
      </svg>
    );
  }
  if (i === 2) {
    const w = [150, 170, 120, 160, 90];
    return (
      <svg viewBox="0 0 200 120" className="h-full w-full">
        {w.map((x, k) => (
          <motion.rect key={k} x="14" y={12 + k * 18} height="3" fill={on ? (k === 4 ? amber : "rgba(241,236,225,0.8)") : dim} initial={false} animate={{ width: on ? x : x * 0.55 }} transition={{ duration: 0.9, delay: on ? k * 0.18 : 0, ease: [0.2, 0.7, 0.2, 1] }} />
        ))}
        {on && <motion.rect y="86" width="6" height="12" fill={amber} animate={{ x: [104, 104], opacity: [1, 0] }} transition={{ duration: 0.9, repeat: Infinity }} />}
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 200 110" className="h-full w-full">
      <motion.circle cx="100" cy="55" r="38" fill="none" strokeWidth="1.4" animate={{ stroke: on ? amber : dim }} />
      <motion.circle cx="100" cy="55" r="30" animate={{ fill: on ? "rgba(240,154,77,0.15)" : "rgba(0,0,0,0)" }} />
      <motion.path d="M84 56 L96 68 L120 42" fill="none" strokeWidth="3" strokeLinecap="square" animate={{ pathLength: on ? 1 : 0.0, stroke: amber }} transition={{ duration: 0.7, delay: on ? 0.3 : 0 }} />
    </svg>
  );
}

export default function Intelligence() {
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused) return;
    const id = setInterval(() => setActive((a) => (a + 1) % LAYERS.length), 5200);
    return () => clearInterval(id);
  }, [paused]);

  return (
    <section id="intelligence" data-theme="dark" className="relative overflow-hidden bg-ink px-5 py-28 text-ivory md:px-8 md:py-40">
      <div className="weave-dark pointer-events-none absolute inset-0 opacity-60" />
      <div className="relative mx-auto max-w-[1280px]">
        <p className="mono text-ivory/50">
          <span className="text-amber">06</span> · Intelligence
        </p>
        <div className="mt-8 grid gap-8 lg:grid-cols-[1.6fr_1fr] lg:items-end">
          <h2 className="display text-[clamp(2.6rem,7.4vw,6.8rem)]">
            The simplest intelligence <em className="text-amber">that is right.</em>
          </h2>
          <p className="max-w-sm text-[1.05rem] leading-relaxed text-ivory/65">
            Code calculates and compares. A language model reads notes and drafts words. People make the decisions.
          </p>
        </div>

        <div className="mt-16 md:mt-24" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
          {/* rail */}
          <div className="relative mb-6 hidden h-6 lg:block">
            <div className="absolute left-0 right-0 top-1/2 h-px bg-ivory/20" />
            <motion.div className="absolute left-0 top-1/2 h-px bg-amber" animate={{ width: `${(active / (LAYERS.length - 1)) * 75 + 12.5}%` }} transition={{ duration: 0.9, ease: [0.2, 0.7, 0.2, 1] }} />
            <motion.span className="absolute top-1/2 -mt-[5px] h-[10px] w-[10px] rotate-45 bg-amber" animate={{ left: `calc(${active * 25 + 12.5}% - 5px)` }} transition={{ duration: 0.9, ease: [0.2, 0.7, 0.2, 1] }} />
          </div>

          <div className="grid border-y hair-dark lg:grid-cols-4">
            {LAYERS.map((l, i) => {
              const on = active === i;
              const feeds = i < active;
              return (
                <button
                  key={l.name}
                  onClick={() => {
                    setActive(i);
                    setPaused(true);
                  }}
                  className={`group relative flex flex-col border-b hair-dark p-5 text-left transition-colors duration-500 last:border-b-0 lg:min-h-[34rem] lg:border-b-0 lg:border-r lg:p-7 lg:last:border-r-0 ${on ? "bg-ivory/[0.05]" : "hover:bg-ivory/[0.03]"}`}
                  aria-pressed={on}
                >
                  <div className="flex items-center justify-between">
                    <span className="mono" style={{ color: on ? "#f09a4d" : "rgba(241,236,225,0.45)" }}>
                      0{i + 1} · {l.verb}
                    </span>
                    {feeds && <span className="mono !text-[11px] text-ivory/55">feeds ↓</span>}
                  </div>
                  <h3 className={`display mt-5 text-[clamp(2rem,3.2vw,3rem)] transition-opacity duration-500 ${on || feeds ? "opacity-100" : "opacity-60"}`}>{l.name}</h3>
                  <div className="my-5 h-24 lg:h-28">
                    <Glyph i={i} on={on || feeds} />
                  </div>
                  <ul className="mono space-y-1.5 !text-[11px] text-ivory/65">
                    {l.does.map((d) => (
                      <li key={d} className="flex gap-2">
                        <span className="text-amber">+</span> {d}
                      </li>
                    ))}
                  </ul>

                  <div className="mt-auto pt-6">
                    <div className={`overflow-hidden transition-all duration-700 ${on ? "max-h-72 opacity-100" : "max-h-0 opacity-0 lg:max-h-72 lg:opacity-25"}`}>
                      <p className="mono mb-2 text-ivory/45">Ask</p>
                      <p className="display text-[1.25rem] italic leading-[1.15] text-ivory">“{l.q}”</p>
                      <p className="mt-3 text-[0.9rem] leading-relaxed text-ivory/65">{l.a}</p>
                    </div>
                  </div>
                  {on && <motion.span layoutId="intel-underline" className="absolute inset-x-0 bottom-0 h-[2px] bg-amber" />}
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-10 grid gap-6 md:grid-cols-3">
          {[
            ["Arithmetic stays in code.", "Totals, dates and balances are computed, so the same inputs give the same answer."],
            ["The model does no sums.", "It can point at a quantity or a date in a note or slip. Code checks it, and a person saves it."],
            ["People keep the final say.", "Every consequential action waits for approval."],
          ].map(([a, b]) => (
            <div key={a} className="border-t border-amber/60 pt-4">
              <p className="text-[1rem] font-medium">{a}</p>
              <p className="mt-1 text-sm text-ivory/55">{b}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
