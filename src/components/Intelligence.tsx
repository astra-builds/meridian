import { useEffect, useState } from "react";
import { motion } from "framer-motion";

const LAYERS = [
  {
    name: "Rules",
    verb: "Calculates",
    q: "Does PO-2048 have enough fabric to keep cutting?",
    a: "No: 4,000 m still to arrive. Code does this arithmetic, so no model is involved. Same inputs, same answer, every time.",
    does: ["Quantities and balances", "Dates and deadlines", "Capacity and pace"],
  },
  {
    name: "Decision models",
    verb: "Weighs",
    q: "Which order is this message about?",
    a: "A small model picks a category and one PO from the candidates code has already narrowed. If it refuses or is unsure, the rules-only fallback takes over.",
    does: ["Classify each message", "Match it to an order", "Fall back when unsure"],
  },
  {
    name: "Generative AI",
    verb: "Explains",
    q: "Explain why PO-2048 is at risk, for tomorrow’s buyer call.",
    a: "Drafts a plain-language account from confirmed facts. It explains and summarises. It does not do the arithmetic, and the whole loop still runs with it switched off.",
    does: ["Summaries and briefings", "Draft messages", "Plain-language answers"],
  },
  {
    name: "Human",
    verb: "Decides",
    q: "Overtime on Lines 5 to 8 for PO-2048? About $1,600.",
    a: "Consequential actions wait for a person. Meridian prepares the options with their cost and effect. A person approves one.",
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
    const pts = Array.from({ length: 46 }).map((_, k) => {
      const a = (k * 137.5 * Math.PI) / 180;
      const r = 6 + ((k * 53) % 70);
      return { x: 100 + Math.cos(a) * r * 1.25, y: 50 + Math.sin(a) * r * 0.62, hot: k % 9 === 0 };
    });
    return (
      <svg viewBox="0 0 200 120" className="h-full w-full">
        {pts.map((p, k) => (
          <motion.circle key={k} r={p.hot ? 3.2 : 1.8} animate={{ cx: p.x, cy: p.y, fill: p.hot && on ? amber : on ? "rgba(241,236,225,0.7)" : dim }} transition={{ duration: 0.6, delay: k * 0.008 }} />
        ))}
        {on && pts.filter((p) => p.hot).map((p, k) => <motion.circle key={"r" + k} cx={p.x} cy={p.y} fill="none" stroke={amber} strokeWidth="1" initial={{ r: 3, opacity: 0.9 }} animate={{ r: 11, opacity: 0 }} transition={{ duration: 1.6, repeat: Infinity, delay: k * 0.2 }} />)}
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
            Each question goes to the simplest layer that can answer it: code first, then a small model, then a language model. People make the decisions.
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
            ["Models answer narrow questions.", "They never change data on their own."],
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
