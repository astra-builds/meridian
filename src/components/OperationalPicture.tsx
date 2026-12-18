import { ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, MotionValue, useMotionValueEvent, useScroll, useSpring, useTransform } from "framer-motion";
import { useViewport } from "../lib";
import { ChangesPanel, ExceptionsPanel, MaterialsPanel, NetworkPanel, OrdersPanel, ProductionPanel, ShipmentsPanel } from "./panels";
import { ORDERS, byUrgency } from "../data";

const SORTED = [...ORDERS].sort(byUrgency);

type R = { k: string; x: number; y: number; w: number; h: number; node: ReactNode; title: string; copy: string; from: [number, number, number, number] };

const STAGE_W = 1800;
const STAGE_H = 980;

const RECTS: R[] = [
  { k: "orders", x: 40, y: 100, w: 620, h: 400, node: <OrdersPanel orders={SORTED} />, title: "Orders", copy: "Sorted by urgency, so the orders about to slip sit at the top. Each shows four stage bars: cutting, sewing, finishing, packing.", from: [-500, -300, -400, -8] },
  { k: "network", x: 680, y: 100, w: 640, h: 400, node: <NetworkPanel />, title: "Factory network", copy: "Suppliers, factories and buyers in one graph. A delay is marked at the supplier that caused it.", from: [0, -420, -700, 6] },
  { k: "production", x: 40, y: 520, w: 620, h: 420, node: <ProductionPanel />, title: "Production", copy: "Output against plan, as the floor reports it. Line 7 is at 74% of plan, on PO-2048.", from: [-420, 380, -500, 7] },
  { k: "materials", x: 680, y: 520, w: 420, h: 420, node: <MaterialsPanel />, title: "Materials", copy: "What you have, what each order needs, and when the rest actually arrives.", from: [-100, 480, -800, -6] },
  { k: "shipments", x: 1120, y: 520, w: 320, h: 420, node: <ShipmentsPanel limit={3} />, title: "Shipments", copy: "Ex-factory, cargo cut-off and ETD for each order, and the projected date when one moves.", from: [260, 440, -600, 9] },
  { k: "changes", x: 1460, y: 520, w: 300, h: 420, node: <ChangesPanel />, title: "Operational changes", copy: "Changes to dates, quantities and status, newest first.", from: [520, 360, -450, -7] },
  { k: "exceptions", x: 1340, y: 100, w: 420, h: 400, node: <ExceptionsPanel />, title: "Exceptions", copy: "The short list that needs a person. In the product, this is what opens your day.", from: [520, -320, -500, 8] },
];

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (t: number) => t * t * (3 - 2 * t);

function interp(v: number, stops: { p: number; x: number; y: number; s: number }[], key: "x" | "y" | "s") {
  if (v <= stops[0].p) return stops[0][key];
  for (let i = 1; i < stops.length; i++) {
    if (v <= stops[i].p) {
      const a = stops[i - 1];
      const b = stops[i];
      const t = ease((v - a.p) / (b.p - a.p || 1));
      return lerp(a[key], b[key], t);
    }
  }
  return stops[stops.length - 1][key];
}

function PanelWrap({ r, i, p, dim }: { r: R; i: number; p: MotionValue<number>; dim: boolean }) {
  const a = 0.015 + i * 0.012;
  const e = a + 0.13;
  const t = useTransform(p, [a, e], [0, 1]);
  const x = useTransform(t, [0, 1], [r.from[0], 0]);
  const y = useTransform(t, [0, 1], [r.from[1], 0]);
  const z = useTransform(t, [0, 1], [r.from[2], 0]);
  const rz = useTransform(t, [0, 1], [r.from[3], 0]);
  const opacity = useTransform(t, [0, 0.5, 1], [0, 0.7, 1]);
  return (
    <motion.div className="absolute" style={{ left: r.x, top: r.y, width: r.w, height: r.h, x, y, z, rotate: rz, opacity }}>
      <div className={`h-full w-full transition-opacity duration-700 ${dim ? "opacity-[0.22]" : "opacity-100"}`}>{r.node}</div>
    </motion.div>
  );
}

export default function OperationalPicture({ onEnter }: { onEnter: (x: number, y: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const { w: W, h: H } = useViewport();
  const mobile = W < 768;
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end end"] });
  const p = scrollYProgress;

  const cam = useRef<{ p: number; x: number; y: number; s: number }[]>([]);
  const [focus, setFocus] = useState(-1);

  // camera keyframes — recalculated for the viewport
  const stops = useMemo(() => {
    const out: { p: number; x: number; y: number; s: number }[] = [];
    const cxs = W / 2;
    const cys = H / 2;
    const overviewS = Math.min((W * 0.94) / STAGE_W, (H * (mobile ? 0.5 : 0.68)) / STAGE_H);
    const ov = { x: cxs - (STAGE_W / 2) * overviewS, y: cys - (STAGE_H / 2) * overviewS + (mobile ? -H * 0.1 : -H * 0.05), s: overviewS };
    out.push({ p: 0, ...ov }, { p: 0.15, ...ov });
    const seg = (0.9 - 0.17) / RECTS.length;
    RECTS.forEach((r, i) => {
      const s = mobile ? Math.min((W * 0.94) / r.w, (H * 0.5) / r.h) : Math.min((W * 0.58) / r.w, (H * 0.68) / r.h);
      const sx = mobile ? W / 2 : W * 0.6;
      const sy = mobile ? H * 0.4 : H * 0.5;
      const f = { x: sx - (r.x + r.w / 2) * s, y: sy - (r.y + r.h / 2) * s, s };
      const start = 0.17 + i * seg;
      out.push({ p: start + seg * 0.28, ...f }, { p: start + seg * 0.9, ...f });
    });
    out.push({ p: 0.96, ...ov }, { p: 1, ...ov });
    return out;
  }, [W, H, mobile]);

  useEffect(() => {
    cam.current = stops;
    p.set(p.get() + 1e-6);
  }, [stops, p]);

  const x = useTransform(p, (v) => interp(v, cam.current.length ? cam.current : stops, "x"));
  const y = useTransform(p, (v) => interp(v, cam.current.length ? cam.current : stops, "y"));
  const s = useTransform(p, (v) => interp(v, cam.current.length ? cam.current : stops, "s"));

  // cursor-reactive depth
  const mx = useSpring(0, { stiffness: 60, damping: 18 });
  const my = useSpring(0, { stiffness: 60, damping: 18 });
  useEffect(() => {
    if (mobile) return;
    const on = (e: PointerEvent) => {
      mx.set((e.clientX / window.innerWidth - 0.5) * 2);
      my.set((e.clientY / window.innerHeight - 0.5) * 2);
    };
    window.addEventListener("pointermove", on);
    return () => window.removeEventListener("pointermove", on);
  }, [mobile, mx, my]);
  const tiltBase = useTransform(p, [0, 0.15], [1, 0]);
  const rotX = useTransform([tiltBase, my] as MotionValue<number>[], ([b, m]: number[]) => b * 24 - m * 2.2);
  const rotY = useTransform([tiltBase, mx] as MotionValue<number>[], ([b, m]: number[]) => b * -16 + m * 2.8);

  useMotionValueEvent(p, "change", (v) => {
    const seg = (0.9 - 0.17) / RECTS.length;
    let f = -1;
    if (v >= 0.17 && v < 0.9) f = Math.min(RECTS.length - 1, Math.floor((v - 0.17) / seg));
    setFocus((o) => (o === f ? o : f));
  });

  const [atEnd, setAtEnd] = useState(false);
  useMotionValueEvent(p, "change", (v) => setAtEnd(v > 0.93));
  const intro = focus === -1 && !atEnd;
  const cur = focus >= 0 ? RECTS[focus] : null;

  const barW = useTransform(p, [0, 1], ["0%", "100%"]);

  return (
    <section id="picture" data-theme="dark" ref={ref} className="relative h-[820vh] bg-ink text-ivory">
      <div className="sticky top-0 h-[100svh] overflow-hidden">
        <div className="weave-dark absolute inset-0 opacity-70" />
        {/* the interface, spatially */}
        <div className="absolute inset-0" style={{ perspective: 2000, perspectiveOrigin: "50% 50%" }}>
          <motion.div className="absolute inset-0" style={{ rotateX: rotX, rotateY: rotY, transformStyle: "preserve-3d" }}>
            <motion.div className="absolute left-0 top-0" style={{ width: STAGE_W, height: STAGE_H, x, y, scale: s, transformOrigin: "0 0", transformStyle: "preserve-3d" }}>
              {/* stage header */}
              <div className="mono absolute left-[40px] top-[40px] flex w-[1720px] items-center justify-between !text-[13px] text-ivory/60">
                <span className="tracking-[0.3em] text-ivory">MERIDIAN · TODAY</span>
                <span>Mon 21 Dec · 09:41 · Dhaka · 4 factories · {ORDERS.length} orders · sample data</span>
              </div>
              <div className="absolute left-[40px] top-[72px] h-px w-[1720px] bg-ivory/15" />
              {RECTS.map((r, i) => (
                <PanelWrap key={r.k} r={r} i={i} p={p} dim={focus >= 0 && focus !== i} />
              ))}
            </motion.div>
          </motion.div>
        </div>

        {/* chapter label */}
        <div className="pointer-events-none absolute left-5 top-16 md:left-8 md:top-20">
          <p className="mono text-ivory/50">
            <span className="text-amber">03</span> · The operational picture
          </p>
        </div>

        {/* the caption sits over the panels, so the corner behind it is darkened */}
        <div aria-hidden className="pointer-events-none absolute bottom-0 left-0 h-[46%] w-full bg-[linear-gradient(0deg,rgba(15,14,12,0.95)_35%,transparent)] md:h-[75%] md:w-[62%] md:bg-[radial-gradient(100%_100%_at_0%_100%,rgba(15,14,12,0.97)_42%,transparent_78%)]" />

        {/* caption */}
        <div className="pointer-events-none absolute inset-x-5 bottom-6 md:inset-x-auto md:bottom-12 md:left-8 md:w-[min(30vw,26rem)]">
          <AnimatePresence mode="wait">
            <motion.div
              key={intro ? "intro" : atEnd ? "end" : focus}
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.4 }}
            >
              {intro ? (
                <>
                  <h2 className="display text-[clamp(1.9rem,3.6vw,3.5rem)]">
                    The whole operation, <em className="text-amber">as one surface.</em>
                  </h2>
                  <p className="mt-3 max-w-xs text-sm leading-relaxed text-ivory/65">Keep scrolling to move through it, one panel at a time.</p>
                </>
              ) : atEnd ? (
                <>
                  <h2 className="display text-[clamp(2.2rem,4.6vw,4.2rem)]">
                    This is the <em className="text-amber">Today screen.</em>
                  </h2>
                  <p className="pointer-events-auto mt-3 text-sm leading-relaxed text-ivory/60">
                    Meridian is live, here with sample data. Orders, floor entry, materials and analytics sit one click behind it.{" "}
                    <button
                      className="mono mt-3 block border-b border-amber pb-0.5 text-amber hover:text-ember"
                      onClick={(e) => {
                        const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
                        onEnter(r.left + 20, r.top + 6);
                      }}
                    >
                      Step inside →
                    </button>
                  </p>
                </>
              ) : (
                cur && (
                  <>
                    <p className="mono text-amber">
                      {String(focus + 1).padStart(2, "0")} / {String(RECTS.length).padStart(2, "0")}
                    </p>
                    <h3 className="display mt-2 text-[clamp(1.9rem,3.4vw,3.2rem)]">{cur.title}</h3>
                    <p className="mt-2 max-w-xs text-sm leading-relaxed text-ivory/65">{cur.copy}</p>
                  </>
                )
              )}
            </motion.div>
          </AnimatePresence>
        </div>

        {/* progress */}
        <div className="absolute inset-x-0 bottom-0 h-px bg-ivory/10">
          <motion.div className="h-full bg-amber" style={{ width: barW }} />
        </div>
      </div>
    </section>
  );
}
