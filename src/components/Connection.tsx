import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useMedia } from "../lib";
import { PO, WHOSE } from "../data";

const NODES = [
  { k: "Buyer", t: PO.buyer, s: `Season ${PO.season}` },
  { k: "Order", t: PO.id, s: `18,000 pcs · ex-factory ${PO.exf.slice(4)}` },
  { k: "Factory", t: PO.factory, s: "Sewing on Lines 5 to 7" },
  { k: "Production", t: "Line 7", s: `${PO.line7}% of plan` },
  { k: "Material", t: "Shell fabric", s: `${PO.fabricShort} due ${PO.etaNow.slice(4)}` },
  { k: "Shipment", t: "CGP → Hamburg", s: `ETD ${PO.etd.slice(4)}` },
];

const RELS: { a: number; b: number; text: string; arc?: boolean; word?: string }[] = [
  { a: 0, b: 1, text: "The buyer places the order and sets what must be true on delivery." },
  { a: 1, b: 2, text: "Before anyone says yes, the order is checked against the factory’s free days." },
  { a: 2, b: 3, text: "The factory runs it on a specific line, with a specific pace." },
  { a: 3, b: 4, text: "Output is only as fast as the material that reaches the line." },
  { a: 4, b: 5, text: "When material slips, the ship date slips with it." },
  { a: 1, b: 4, arc: true, word: "requires", text: "Every order carries a material requirement that must land before cutting." },
  { a: 0, b: 5, arc: true, word: "expects", text: "The buyer is ultimately waiting on one thing: the shipment." },
];

export default function Connection() {
  const vertical = useMedia("(max-width: 1023px)");
  const [sel, setSel] = useState(4);
  const [manual, setManual] = useState(false);

  useEffect(() => {
    if (manual) return;
    const id = setInterval(() => setSel((s) => (s + 1) % NODES.length), 2800);
    return () => clearInterval(id);
  }, [manual]);

  const geo = useMemo(() => {
    if (vertical) {
      const pos = NODES.map((_, i) => ({ x: 34, y: 40 + i * 104 }));
      return { w: 360, h: 640, pos };
    }
    const pos = NODES.map((_, i) => ({ x: 100 + i * 200, y: 170 }));
    return { w: 1200, h: 290, pos };
  }, [vertical]);

  const pathFor = (r: (typeof RELS)[number]) => {
    const A = geo.pos[r.a];
    const B = geo.pos[r.b];
    if (!r.arc) return `M${A.x},${A.y} L${B.x},${B.y}`;
    if (vertical) {
      const bulge = r.a === 0 ? 352 : 322;
      return `M${A.x + 8},${A.y} C${bulge},${A.y} ${bulge},${B.y} ${B.x + 8},${B.y}`;
    }
    const c = r.a === 0 ? -20 : 40;
    return `M${A.x},${A.y - 10} C${A.x},${c} ${B.x},${c} ${B.x},${B.y - 10}`;
  };

  const active = (r: (typeof RELS)[number]) => r.a === sel || r.b === sel;

  return (
    <section id="connection" data-theme="light" className="relative bg-ivory px-5 py-28 md:px-8 md:py-40">
      <div className="mx-auto max-w-[1280px]">
        <p className="mono text-ink/50">
          <span className="text-amber">02</span> · The connection
        </p>
        <div className="mt-8 grid gap-10 lg:grid-cols-[1.5fr_1fr] lg:items-end">
          <motion.h2
            className="display text-[clamp(2.8rem,8vw,7.6rem)]"
            initial={{ opacity: 0, y: 40 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.4 }}
            transition={{ duration: 1, ease: [0.2, 0.7, 0.2, 1] }}
          >
            One line <em className="text-amber">through</em> everything.
          </motion.h2>
          <motion.p
            className="max-w-sm text-[1.05rem] leading-relaxed text-ink/70"
            initial={{ opacity: 0 }}
            whileInView={{ opacity: 1 }}
            viewport={{ once: true }}
            transition={{ duration: 1, delay: 0.3 }}
          >
            Meridian works beside an ERP and replaces none of it. It links each supplier promise, floor report and date to the order it affects.
          </motion.p>
        </div>

        {/* relational diagram */}
        <div className="mt-16 border-y hair py-8 md:mt-24 md:py-12">
          <div className="mono mb-6 flex items-center justify-between text-ink/50">
            <span>Buyer → Order → Factory → Production → Material → Shipment</span>
            <span className="hidden md:block">{manual ? "Selected" : "Tracing"}</span>
          </div>
          <div className="mx-auto" style={{ maxWidth: vertical ? 420 : "none" }}>
            <svg viewBox={`0 0 ${geo.w} ${geo.h}`} className="h-auto w-full" role="img" aria-label="Relationship graph: buyer, order, factory, production, material, shipment">
              {/* arcs */}
              {RELS.filter((r) => r.arc).map((r, i) => (
                <g key={i}>
                  <motion.path
                    d={pathFor(r)}
                    fill="none"
                    strokeWidth={active(r) ? 1.6 : 1}
                    initial={{ pathLength: 0 }}
                    whileInView={{ pathLength: 1 }}
                    viewport={{ once: true, amount: 0.4 }}
                    transition={{ duration: 1.6, delay: 1.2 + i * 0.3, ease: "easeInOut" }}
                    className={active(r) ? "stroke-amber" : "stroke-ink/25"}
                    strokeDasharray={active(r) ? undefined : "2 5"}
                    style={{ transition: "stroke .4s" }}
                  />
                  {!vertical && (
                    <text x={(geo.pos[r.a].x + geo.pos[r.b].x) / 2} y={(r.a === 0 ? 25 : 70) - 8} textAnchor="middle" className={`mono ${active(r) ? "fill-amber" : "fill-ink/35"}`} style={{ fontSize: 11 }}>
                      {r.word}
                    </text>
                  )}
                </g>
              ))}
              {/* chain */}
              {RELS.filter((r) => !r.arc).map((r, i) => (
                <g key={i}>
                  <motion.path
                    d={pathFor(r)}
                    fill="none"
                    strokeWidth={active(r) ? 2 : 1.2}
                    initial={{ pathLength: 0 }}
                    whileInView={{ pathLength: 1 }}
                    viewport={{ once: true, amount: 0.4 }}
                    transition={{ duration: 0.8, delay: 0.3 + i * 0.22 }}
                    className={active(r) ? "stroke-ink" : "stroke-ink/30"}
                    style={{ transition: "stroke .4s" }}
                  />
                  <circle r="2.6" className="fill-amber">
                    <animateMotion dur={`${2.4 + (i % 3) * 0.4}s`} begin={`${i * 0.5}s`} repeatCount="indefinite" path={pathFor(r)} />
                  </circle>
                </g>
              ))}
              {/* nodes */}
              {NODES.map((n, i) => {
                const P = geo.pos[i];
                const isSel = sel === i;
                const connected = RELS.some((r) => active(r) && (r.a === i || r.b === i));
                const lx = vertical ? P.x + 26 : P.x;
                const ly = vertical ? P.y - 8 : P.y + 50;
                const anchor = vertical ? "start" : "middle";
                return (
                  <g
                    key={n.k}
                    className="cursor-pointer"
                    onMouseEnter={() => {
                      setManual(true);
                      setSel(i);
                    }}
                    onClick={() => {
                      setManual(true);
                      setSel(i);
                    }}
                    onMouseLeave={() => setManual(false)}
                  >
                    <circle cx={P.x} cy={P.y} r="34" fill="transparent" />
                    <motion.circle
                      cx={P.x}
                      cy={P.y}
                      initial={{ r: 0 }}
                      animate={{ r: isSel ? 11 : 7 }}
                      transition={{ type: "spring", stiffness: 260, damping: 18 }}
                      className={isSel ? "fill-amber stroke-ink" : connected ? "fill-ink stroke-ink" : "fill-ivory stroke-ink"}
                      strokeWidth="1.4"
                    />
                    {isSel && (
                      <circle cx={P.x} cy={P.y} r="18" fill="none" className="stroke-amber" strokeWidth="1">
                        <animate attributeName="r" values="12;24" dur="1.8s" repeatCount="indefinite" />
                        <animate attributeName="opacity" values="0.8;0" dur="1.8s" repeatCount="indefinite" />
                      </circle>
                    )}
                    <text x={lx} y={ly} textAnchor={anchor} className={`mono ${isSel ? "fill-amber" : "fill-ink/45"}`} style={{ fontSize: 11 }}>
                      0{i + 1} · {n.k.toUpperCase()}
                    </text>
                    <text x={lx} y={ly + 24} textAnchor={anchor} className="fill-ink" style={{ fontSize: vertical ? 19 : 20, fontFamily: "var(--font-display)" }}>
                      {n.t}
                    </text>
                    <text x={lx} y={ly + 43} textAnchor={anchor} className={isSel && i === 4 ? "fill-risk" : "fill-ink/55"} style={{ fontSize: 12.5, fontFamily: "var(--font-sans)" }}>
                      {n.s}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
          <div className="mt-4 min-h-[5.5rem] border-t hair pt-4">
            <AnimatePresence mode="wait">
              <motion.ul key={sel} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.3 }} className="grid gap-x-10 gap-y-1.5 md:grid-cols-2">
                {RELS.filter((r) => active(r)).map((r, i) => (
                  <li key={i} className="flex gap-3 text-[0.95rem] leading-snug text-ink/75">
                    <span className="mono mt-[3px] shrink-0 text-amber">
                      {NODES[r.a].k.slice(0, 3)} → {NODES[r.b].k.slice(0, 3)}
                    </span>
                    {r.text}
                  </li>
                ))}
              </motion.ul>
            </AnimatePresence>
          </div>
        </div>

        {/* event pipeline */}
        <Pipeline />
      </div>
    </section>
  );
}

const STEPS = [
  { k: "Message", v: `${PO.contact}: the last olive fabric now comes ${PO.etaNow}`, c: "text-ink/70" },
  { k: "Record", v: `${PO.id} · promise ${PO.etaWas} → ${PO.etaNow}, the old one kept`, c: "text-ink" },
  { k: "Risk", v: `Ex-factory projected ${PO.exfProj}. ${WHOSE.buyer} of the ${PO.slip} late days follow the supplier’s new date · Estimated`, c: "text-risk" },
  { k: "Options", v: "Four ways out, each with its cost and conditions", c: "text-ink" },
  { k: "Decision", v: "The manager approves one and the buyer email is drafted", c: "text-[#9a5410]" },
];

function Pipeline() {
  return (
    <div className="mt-20 md:mt-28">
      <div className="grid gap-6 md:grid-cols-[1fr_2fr] md:gap-16">
        <div>
          <p className="mono text-ink/50">The same layer, one event at a time</p>
          <h3 className="display mt-4 text-[clamp(1.9rem,3.6vw,3.2rem)]">
            A message becomes <em>a decision.</em>
          </h3>
        </div>
        <div className="relative grid gap-0 md:grid-cols-5">
          {STEPS.map((s, i) => (
            <motion.div
              key={s.k}
              className="relative border-l hair pb-8 pl-5 md:pb-0 md:pr-4"
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.6 }}
              transition={{ delay: i * 0.25, duration: 0.8 }}
            >
              <span className="absolute -left-[4px] top-0 h-2 w-2 rotate-45 bg-ink" />
              <p className="mono text-ink/50">
                {`0${i + 1}`} {s.k}
              </p>
              <p className={`mt-3 text-[0.95rem] leading-snug ${s.c}`}>{s.v}</p>
              {i < STEPS.length - 1 && (
                <svg className="absolute right-0 top-[3px] hidden h-2 w-6 translate-x-1/2 md:block" viewBox="0 0 24 8" aria-hidden>
                  <path d="M0 4H22M18 1L22 4L18 7" fill="none" className="stroke-amber flow" strokeWidth="1" />
                </svg>
              )}
            </motion.div>
          ))}
        </div>
      </div>
    </div>
  );
}
