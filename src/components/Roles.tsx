import { useRef, useState } from "react";
import { AnimatePresence, motion, useMotionValueEvent, useScroll } from "framer-motion";
import { ORDERS, PO, WHOSE } from "../data";

const FLOOR_ORDERS = ORDERS.filter((o) => o.factory === PO.factory).length;

const ROLES = [
  { name: "Manager", q: "Where is the business exposed?", sees: "Orders at risk, what contributed, options and their cost." },
  { name: "Merchandiser", q: "What is waiting on me?", sees: "Supplier promises, buyer approvals, emails and cost requests." },
  { name: "Operator", q: "What did the floor make?", sees: "Line output, arrivals, ready quantities. No money." },
];

const LABELS: Record<string, string> = {
  risk: "Orders at risk",
  cost: "Added freight",
  ship: "Shipments",
  capacity: "Factories",
  orders: "Orders",
  pace: "Line pace",
  approvals: "Approvals",
  fabric: "Material",
  eta: "Supplier promise",
  quality: "Floor reports",
};

type Sz = "l" | "m" | "s";
/* size, value, caption, tone, and an optional label when the role needs its own */
type Cell = [Sz, string, string, ("risk" | "warn")?, string?];

const VIEW: Record<string, Cell>[] = [
  {
    risk: ["l", "1", "order at risk · 1 on watch", "risk"],
    cost: ["m", "$8k", "to split PO-2048, against $57.6k to air it all · Estimated", undefined],
    ship: ["m", "1", "booked vessel projected to be missed", "risk"],
    approvals: ["m", "1", "option waiting for you", "warn"],
    orders: ["s", "20", "in flight"],
    pace: ["s", "74%", "Line 7"],
    capacity: ["s", `${WHOSE.buyer} of ${PO.slip}`, "late days, from the supplier", undefined, "Contributing"],
    fabric: ["s", "1", "shortage"],
    eta: ["s", "1", "moved today"],
    quality: ["s", "0", "overdue"],
  },
  {
    approvals: ["l", "1", "buyer email to approve", "warn"],
    eta: ["m", "1", "supplier promise moved today", "risk"],
    fabric: ["m", "4,000 m", "olive twill short on PO-2048", "risk"],
    ship: ["m", "1", "shipment to split or move"],
    orders: ["s", "16", "my orders"],
    risk: ["s", "1", "at risk"],
    pace: ["s", "74%", "Line 7"],
    cost: ["s", "$8k", "to discuss if split", undefined, "With the buyer"],
    capacity: ["s", "3", "conditions", undefined, "To check"],
    quality: ["s", "0", "overdue"],
  },
  {
    pace: ["l", "74%", "Line 7 · of plan, on 20 Dec", "risk"],
    fabric: ["m", "4,000 m", "still to arrive on PO-2048", "risk"],
    capacity: ["m", "15,500", "jackets the fabric in hand could make", undefined, "Could be made"],
    quality: ["m", "1", "daily sheet, entered once"],
    orders: ["s", String(FLOOR_ORDERS), "on the floor"],
    risk: ["s", "1", "at risk"],
    eta: ["s", "28 Dec", "olive due"],
    approvals: ["s", "1", "to confirm", undefined, "Ready qty"],
    ship: ["s", "29 Dec", "cut-off"],
    cost: ["s", "0", "shown to the floor", undefined, "Money"],
  },
];

const ORDER_KEYS = Object.keys(LABELS);

const spanOf: Record<Sz, string> = {
  l: "col-span-2 row-span-2",
  m: "col-span-2 row-span-1 max-sm:col-span-2",
  s: "col-span-1 row-span-1",
};

function Bars({ seed, hot }: { seed: number; hot: boolean }) {
  return (
    <div className="flex h-10 items-end gap-[3px] md:h-14">
      {Array.from({ length: 26 }).map((_, i) => {
        const h = 20 + ((Math.sin(i * 1.7 + seed * 2.3) + 1) / 2) * 80;
        return (
          <motion.i
            key={i}
            className="block w-full"
            style={{ background: hot && i > 17 ? "#e5452c" : "rgba(241,236,225,0.55)" }}
            initial={false}
            animate={{ height: `${h}%` }}
            transition={{ duration: 0.8, delay: i * 0.012 }}
          />
        );
      })}
    </div>
  );
}

export default function Roles() {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress: p } = useScroll({ target: ref, offset: ["start start", "end end"] });
  const [role, setRole] = useState(0);

  useMotionValueEvent(p, "change", (v) => {
    const r = Math.min(ROLES.length - 1, Math.max(0, Math.floor(v * ROLES.length + 0.0001)));
    setRole((o) => (o === r ? o : r));
  });

  const go = (i: number) => {
    const el = ref.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY;
    const range = el.offsetHeight - window.innerHeight;
    window.scrollTo({ top: top + range * ((i + 0.5) / ROLES.length), behavior: "smooth" });
  };

  const view = VIEW[role];
  const ordered = [...ORDER_KEYS].sort((a, b) => {
    const rank = (k: string) => (view[k][0] === "l" ? 0 : view[k][0] === "m" ? 1 : 2);
    return rank(a) - rank(b);
  });

  return (
    <section id="people" data-theme="light" ref={ref} className="relative h-[320vh] bg-ivory">
      <div className="sticky top-0 flex h-[100svh] flex-col overflow-hidden px-5 pb-6 pt-16 md:px-8 md:pb-10 md:pt-20">
        <div className="weave-light pointer-events-none absolute inset-0 opacity-70" />
        <div className="relative mx-auto flex w-full max-w-[1320px] flex-1 flex-col lg:grid lg:grid-cols-[0.8fr_1.4fr] lg:gap-14">
          {/* roles */}
          <div className="flex flex-col lg:justify-between lg:py-4">
            <div>
              <p className="mono text-ink/50">
                <span className="text-amber">07</span> · One operation, different people
              </p>
              <h2 className="display mt-5 text-[clamp(1.8rem,3.6vw,3.4rem)] max-lg:hidden">
                The same world, <em className="text-amber">seen differently.</em>
              </h2>
            </div>

            <div className="mt-4 flex gap-1.5 overflow-x-auto pb-1 lg:mt-0 lg:flex-col lg:gap-0 lg:overflow-visible">
              {ROLES.map((r, i) => (
                <button
                  key={r.name}
                  onClick={() => go(i)}
                  className={`group flex shrink-0 items-baseline gap-3 text-left transition-all duration-500 max-lg:border max-lg:px-3 max-lg:py-2 lg:border-b lg:py-3 ${
                    role === i ? "text-ink max-lg:border-ink max-lg:bg-ink max-lg:text-ivory lg:border-ink" : "text-ink/35 max-lg:border-ink/20 lg:border-ink/10 hover:text-ink/70"
                  }`}
                >
                  <span className="mono hidden lg:block">0{i + 1}</span>
                  <span className="display whitespace-nowrap text-[1.05rem] max-lg:!font-sans max-lg:text-[0.8rem] max-lg:uppercase max-lg:tracking-wider lg:text-[clamp(2rem,3.6vw,3.4rem)]">{r.name}</span>
                </button>
              ))}
            </div>

            <div className="mt-4 min-h-[5.5rem] lg:mt-0">
              <AnimatePresence mode="wait">
                <motion.div key={role} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.4 }}>
                  <p className="mono text-amber">Their question</p>
                  <p className="display mt-1 text-[clamp(1.4rem,2.4vw,2.2rem)] italic leading-[1.1]">“{ROLES[role].q}”</p>
                  <p className="mt-2 text-sm text-ink/55 max-sm:hidden">{ROLES[role].sees}</p>
                </motion.div>
              </AnimatePresence>
            </div>
          </div>

          {/* the world */}
          <div className="mt-4 flex min-h-0 flex-1 flex-col lg:mt-0">
            <div className="mono mb-2 flex items-center justify-between text-ink/45">
              <span>PO-2048 · same data · {ROLES[role].name} lens</span>
              <span className="flex gap-1">
                {ROLES.map((_, i) => (
                  <i key={i} className={`h-[3px] w-6 transition-colors ${i === role ? "bg-amber" : "bg-ink/15"}`} />
                ))}
              </span>
            </div>
            <div className="grid min-h-0 flex-1 grid-cols-2 gap-1.5 [grid-auto-rows:minmax(0,1fr)] md:grid-cols-4 md:gap-2 max-h-[34rem] md:[grid-template-rows:repeat(4,minmax(0,1fr))] max-md:[grid-template-rows:repeat(8,minmax(0,1fr))]">
              {ordered.map((k) => {
                const [sz, value, cap, tone] = view[k];
                const isL = sz === "l";
                return (
                  <motion.div
                    key={k}
                    layout
                    transition={{ type: "spring", stiffness: 170, damping: 26 }}
                    className={`relative flex flex-col justify-between overflow-hidden border p-2 md:p-4 ${spanOf[sz]} ${
                      isL ? "border-ink bg-ink text-ivory" : sz === "m" ? "border-ink/30 bg-[#f8f5ee]" : "border-ink/12 bg-transparent"
                    }`}
                    style={{ opacity: sz === "s" ? 0.78 : 1 }}
                  >
                    <motion.p layout="position" className={`mono !text-[10px] md:!text-[11px] ${isL ? "text-ivory/70" : "text-ink/65"}`}>
                      {view[k][4] ?? LABELS[k]}
                    </motion.p>
                    {isL && <div className="max-md:hidden"><Bars seed={role * 3 + k.length} hot={tone === "risk"} /></div>}
                    <div>
                      <motion.p
                        layout="position"
                        className={`display leading-none ${isL ? "text-[clamp(3.5rem,8vw,7.5rem)] max-md:text-[3.4rem]" : sz === "m" ? "text-[1.35rem] md:text-[clamp(1.8rem,3.2vw,3rem)]" : "text-[1.1rem] md:text-[1.7rem]"}`}
                        style={{ color: tone === "risk" ? (isL ? "#f27a63" : "#c8321d") : tone === "warn" ? (isL ? "#f09a4d" : "#c4691b") : undefined }}
                      >
                        {value}
                      </motion.p>
                      <motion.p layout="position" className={`mt-1 leading-tight ${isL ? "text-sm text-ivory/70" : "text-[10px] leading-none text-ink/65 md:text-xs"}`}>
                        {cap}
                      </motion.p>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
