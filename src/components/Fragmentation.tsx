import { ReactNode, useRef, useState } from "react";
import { AnimatePresence, motion, MotionValue, useMotionValueEvent, useScroll, useTransform } from "framer-motion";
import { smoothPath, useMedia } from "../lib";

type Frag = {
  id: string;
  group: "orders" | "suppliers" | "production" | "shipping";
  title: string;
  app: string;
  d: [number, number]; // desktop x,y (%)
  m: [number, number]; // mobile x,y (%)
  rot: number;
  body: ReactNode;
};

const Rows = ({ rows }: { rows: [string, string, string?][] }) => (
  <div className="space-y-[3px]">
    {rows.map((r, i) => (
      <div key={i} className="flex justify-between gap-2 border-b border-ink/10 pb-[3px] font-mono text-[9.5px] text-ink/70">
        <span>{r[0]}</span>
        <span className={r[2] ?? ""}>{r[1]}</span>
      </div>
    ))}
  </div>
);

const FRAGS: Frag[] = [
  {
    id: "orders",
    group: "orders",
    title: "Orders_Master_FINAL_v7.xlsx",
    app: "Spreadsheet",
    d: [3, 2],
    m: [2, 0],
    rot: -1.2,
    body: (
      <Rows
        rows={[
          ["PO-2048", "18,000"],
          ["PO-2051", "32,400"],
          ["PO-2057", "18,000"],
          ["PO-2060", "36,000"],
        ]}
      />
    ),
  },
  {
    id: "pdf",
    group: "orders",
    title: "TechPack_rev3_(copy).pdf",
    app: "Document",
    d: [38, 8],
    m: [52, 21],
    rot: 1.4,
    body: (
      <div className="space-y-1.5">
        <div className="h-[3px] w-4/5 bg-ink/25" />
        <div className="h-[3px] w-full bg-ink/15" />
        <div className="h-[3px] w-3/5 bg-ink/15" />
        <div className="font-mono text-[9.5px] text-risk">REV 3 · or is it REV 4?</div>
      </div>
    ),
  },
  {
    id: "whatsapp",
    group: "suppliers",
    title: "Rashid · Fabric",
    app: "Messages",
    d: [70, 0],
    m: [52, 0],
    rot: 1,
    body: (
      <div className="space-y-1.5 text-[11px] leading-snug text-ink/80">
        <div className="w-fit max-w-[90%] bg-ink/[0.07] px-2 py-1">Sir remaining fabric Monday</div>
        <div className="ml-auto w-fit max-w-[90%] bg-amber/25 px-2 py-1">Which Monday?</div>
      </div>
    ),
  },
  {
    id: "email",
    group: "orders",
    title: "Re: Re: Fwd: PO-2048 ex-factory?",
    app: "Email · Buyer",
    d: [15, 38],
    m: [2, 42],
    rot: -0.8,
    body: (
      <div className="space-y-1 text-[10.5px] leading-snug text-ink/70">
        <p>Can you confirm the ex-factory date by EOD?</p>
        <p className="text-ink/40">— 14 earlier messages —</p>
      </div>
    ),
  },
  {
    id: "notes",
    group: "suppliers",
    title: "Notes",
    app: "Handwritten",
    d: [47, 40],
    m: [52, 63],
    rot: 3,
    body: <p className="display text-[1.25rem] italic leading-[1.05] text-ink/80">call Rashid!! — then Line 7 — ask about booking</p>,
  },
  {
    id: "material",
    group: "suppliers",
    title: "Material_Requirements",
    app: "ERP",
    d: [76, 34],
    m: [2, 21],
    rot: -1.6,
    body: (
      <Rows
        rows={[
          ["Shell fabric", "-4,000 m", "text-risk"],
          ["Interlining", "ok"],
          ["Trims", "in transit"],
        ]}
      />
    ),
  },
  {
    id: "production",
    group: "production",
    title: "Line 7 · Daily output",
    app: "Production board",
    d: [4, 66],
    m: [2, 63],
    rot: 1.1,
    body: (
      <div className="flex items-end gap-[3px]">
        {[40, 55, 48, 62, 44, 36, 30].map((h, i) => (
          <div key={i} className="w-3 bg-ink/50" style={{ height: h * 0.55 }} />
        ))}
        <span className="mono ml-2 !text-[11px] text-risk">74%</span>
      </div>
    ),
  },
  {
    id: "shipping",
    group: "shipping",
    title: "Booking CGP → HAM",
    app: "Forwarder portal",
    d: [62, 68],
    m: [27, 84],
    rot: -1.3,
    body: (
      <Rows
        rows={[
          ["ETD", "31 DEC"],
          ["Vessel", "TBC", "text-amber"],
          ["Cargo cut-off", "29 DEC"],
        ]}
      />
    ),
  },
];

const THREAD_ORDER = ["orders", "whatsapp", "pdf", "material", "email", "production", "notes", "shipping"];

const LINES: { text: string; group: Frag["group"] | "all" }[] = [
  { text: "Orders live in one place.", group: "orders" },
  { text: "Supplier conversations, in another.", group: "suppliers" },
  { text: "Production updates, somewhere else.", group: "production" },
  { text: "Shipments, somewhere else again.", group: "shipping" },
  { text: "And people connect the dots by hand.", group: "all" },
];

function Card({ f, i, p, mobile, dim, hot }: { f: Frag; i: number; p: MotionValue<number>; mobile: boolean; dim: boolean; hot: boolean }) {
  const start = 0.02 + i * 0.012;
  const opacity = useTransform(p, [start, start + 0.08], [0, 1]);
  const y = useTransform(p, [0, 1], [30 + (i % 3) * 14, -40 - (i % 2) * 20]);
  const x = useTransform(p, [0, 1], [0, (i % 2 ? -1 : 1) * 14]);
  const pos = mobile ? f.m : f.d;
  return (
    <motion.div className="absolute" style={{ left: `${pos[0]}%`, top: `${pos[1]}%`, opacity, y, x, width: mobile ? "46%" : "21%", minWidth: mobile ? 0 : 220 }}>
      <div
        className={`border bg-[#f7f4ec] shadow-[0_14px_30px_-18px_rgba(15,14,12,0.45)] transition-all duration-500 ${
          hot ? "border-amber" : "border-ink/20"
        } ${dim ? "opacity-25" : "opacity-100"}`}
        style={{ transform: `rotate(${f.rot}deg) scale(${hot ? 1.04 : 1})` }}
      >
        <div className="flex items-center justify-between border-b border-ink/15 px-2.5 py-1.5">
          <span className="mono !text-[8.5px] text-ink/50">{f.app}</span>
          <span className="flex gap-[3px]">
            <i className="h-1 w-1 rounded-full bg-ink/25" />
            <i className="h-1 w-1 rounded-full bg-ink/25" />
          </span>
        </div>
        <div className="px-2.5 pb-2.5 pt-2">
          <p className="mb-2 truncate text-[11px] font-medium tracking-tight text-ink/85">{f.title}</p>
          {f.body}
        </div>
      </div>
    </motion.div>
  );
}

export default function Fragmentation() {
  const ref = useRef<HTMLDivElement>(null);
  const path = useRef<SVGPathElement>(null);
  const head = useRef<HTMLDivElement>(null);
  const mobile = useMedia("(max-width: 767px)");
  const { scrollYProgress: p } = useScroll({ target: ref, offset: ["start start", "end end"] });
  const [step, setStep] = useState(-1);

  useMotionValueEvent(p, "change", (v) => {
    const s = v < 0.08 ? -1 : v < 0.26 ? 0 : v < 0.44 ? 1 : v < 0.6 ? 2 : v < 0.74 ? 3 : 4;
    setStep((o) => (o === s ? o : s));
  });

  const draw = useTransform(p, [0.74, 0.97], [0, 1]);
  const threadOpacity = useTransform(p, [0.72, 0.76], [0, 1]);
  useMotionValueEvent(draw, "change", (v) => {
    const el = path.current;
    const h = head.current;
    if (!el || !h) return;
    const len = el.getTotalLength();
    const pt = el.getPointAtLength(len * v);
    h.style.left = `${pt.x / 10}%`;
    h.style.top = `${pt.y / 6}%`;
  });

  // thread through card centres (viewBox 1000 x 600)
  const cw = mobile ? 23 : 11.5;
  const ch = mobile ? 9 : 14;
  const pts = THREAD_ORDER.map((id) => {
    const f = FRAGS.find((x) => x.id === id)!;
    const q = mobile ? f.m : f.d;
    return [(q[0] + cw) * 10, (q[1] + ch) * 6] as [number, number];
  });
  const d = smoothPath([...pts]);

  const line = step >= 0 ? LINES[step] : null;
  const counterOpacity = useTransform(p, [0.9, 0.98], [0, 1]);

  return (
    <section id="fragmentation" data-theme="light" ref={ref} className="relative h-[480vh] bg-ivory">
      <div className="weave-light sticky top-0 h-[100svh] overflow-hidden">
        <div className="absolute left-5 top-16 md:left-8 md:top-20">
          <p className="mono text-ink/50">
            <span className="text-amber">01</span> · The fragmentation
          </p>
        </div>

        {/* stage */}
        <div className="absolute inset-x-[4%] top-[17%] h-[56%] md:inset-x-[5%] md:top-[14%] md:h-[60%]">
          {FRAGS.map((f, i) => {
            const active = line && (line.group === "all" || line.group === f.group);
            return <Card key={f.id} f={f} i={i} p={p} mobile={mobile} dim={!!line && !active} hot={!!line && line.group !== "all" && !!active} />;
          })}
          <motion.svg style={{ opacity: threadOpacity }} className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" viewBox="0 0 1000 600" preserveAspectRatio="none">
            <motion.path ref={path} d={d} fill="none" stroke="#d2432d" strokeWidth="1.6" vectorEffect="non-scaling-stroke" style={{ pathLength: draw }} strokeLinecap="round" />
          </motion.svg>
          <motion.div ref={head} style={{ opacity: threadOpacity }} className="pointer-events-none absolute -ml-1.5 -mt-1.5 h-3 w-3 rounded-full bg-risk shadow-[0_0_0_6px_rgba(210,67,45,0.18)]" />
        </div>

        {/* caption */}
        <div className="absolute inset-x-5 bottom-8 md:inset-x-8 md:bottom-10">
          <div className="relative h-[clamp(5.5rem,16vw,11rem)]">
            <AnimatePresence mode="wait">
              {line ? (
                <motion.p
                  key={step}
                  className="display absolute inset-x-0 bottom-0 max-w-[16ch] text-[clamp(2.4rem,7.2vw,6.6rem)] text-ink md:max-w-[22ch]"
                  initial={{ opacity: 0, y: 24, filter: "blur(8px)" }}
                  animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                  exit={{ opacity: 0, y: -18, filter: "blur(6px)" }}
                  transition={{ duration: 0.55, ease: [0.2, 0.7, 0.2, 1] }}
                >
                  {step === 4 ? (
                    <>
                      And people connect the dots <em className="text-risk">by hand.</em>
                    </>
                  ) : (
                    line.text
                  )}
                </motion.p>
              ) : (
                <motion.p key="intro" className="display absolute bottom-0 max-w-[18ch] text-[clamp(2rem,5vw,4.4rem)] italic text-ink/70" exit={{ opacity: 0 }}>
                  Every order lives in many places at once.
                </motion.p>
              )}
            </AnimatePresence>
          </div>
          <motion.div style={{ opacity: counterOpacity }} className="mono absolute -top-6 right-0 text-right text-ink/60 md:top-auto md:bottom-1">
            “Will PO-2048 ship on time? Whose delay is it?”
            <br />
            <span className="text-ink">{FRAGS.length} places to look</span>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
