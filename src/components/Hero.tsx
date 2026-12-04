import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";

/* ------------------------------------------------------------------ */
/*  Signal field → Meridian Line                                       */
/*  ~2,500 signals drift independently, then are drawn into one line.  */
/* ------------------------------------------------------------------ */

const NODE_Y = [0.075, 0.145, 0.215, 0.8, 0.87, 0.94];
const NODE_LABELS = ["Buyer", "Order", "Factory", "Production", "Material", "Shipment"];

// signal types: order, message, production, supplier, material, deadline, shipment
const TYPE_COLORS: [number, number, number][] = [
  [236, 228, 210], // order — ivory
  [150, 168, 176], // message — cool steel
  [224, 122, 43], // production — amber
  [186, 160, 112], // supplier — brass
  [120, 140, 120], // material — sage
  [210, 67, 45], // deadline — signal red
  [200, 196, 186], // shipment — grey
];

const LABELS = [
  "PO-2048",
  "Re: fabric ETA",
  "Line 7 · 74%",
  "Ex-factory 19 DEC",
  "Tech pack rev.3",
  "Booking confirmed?",
  "Short by 4,000 m",
  "QC hold",
  "Sample approved?",
  "Cut plan v4",
  "Trims delayed",
  "AQL fail · 2.5",
  "LC amendment",
  "ETA: Thursday?",
  "PO-2051",
  "Wash unit down",
  "Buyer comment",
  "Rework 340 pcs",
];

type Particle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  tx: number;
  ty: number;
  delay: number;
  type: number;
  kind: number; // 0 line, 1 ring, 2 tick
  seed: number;
  u: number;
};

type Label = { x: number; y: number; text: string; seed: number; vx: number; vy: number };

function mix(a: number[], b: number[], t: number) {
  return `rgb(${Math.round(a[0] + (b[0] - a[0]) * t)},${Math.round(a[1] + (b[1] - a[1]) * t)},${Math.round(
    a[2] + (b[2] - a[2]) * t
  )})`;
}

const IVORY = [241, 236, 225];
const AMBER = [240, 140, 60];
const LEVELS = 5;

// precomputed palettes: [kind][type][level]
const PALETTE: string[][][] = [0, 1, 2].map((kind) =>
  TYPE_COLORS.map((c) => {
    const target = kind === 1 ? AMBER : IVORY;
    return [
      mix(c, target, 0),
      mix(c, target, 0.35),
      mix(c, target, 0.75),
      kind === 1 ? mix(AMBER, [200, 100, 40], 0.2) : "rgba(241,236,225,0.55)",
      kind === 1 ? "rgb(255,176,96)" : "rgb(255,248,236)",
    ];
  })
);

const smooth = (x: number) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

export default function Hero() {
  const wrap = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const statRef = useRef<HTMLSpanElement>(null);
  const pctRef = useRef<HTMLSpanElement>(null);
  const stateRef = useRef<HTMLSpanElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setReady(true), 3900);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const host = wrap.current!;
    const ctx = canvas.getContext("2d", { alpha: true })!;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let W = 0;
    let H = 0;
    let dpr = 1;
    let particles: Particle[] = [];
    let labels: Label[] = [];
    let raf = 0;
    let running = true;
    let t = reduce ? 9 : 0;
    let last = performance.now();
    let lastStat = 0;
    const mouse = { x: -9999, y: -9999, active: false };

    const build = () => {
      const rect = host.getBoundingClientRect();
      W = Math.max(rect.width, 320);
      H = Math.max(rect.height, 400);
      dpr = Math.min(window.devicePixelRatio || 1, W < 700 ? 1.5 : 1.75);
      canvas.width = Math.floor(W * dpr);
      canvas.height = Math.floor(H * dpr);
      canvas.style.width = W + "px";
      canvas.style.height = H + "px";
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const mobile = W < 700;
      const N = Math.floor(Math.min(mobile ? 1300 : 2700, Math.max(900, (W * H) / (mobile ? 260 : 620))));
      const cx = W / 2;
      particles = [];
      for (let i = 0; i < N; i++) {
        const r = Math.random();
        let kind = 0;
        if (r > 0.64) kind = 1;
        if (r > 0.9) kind = 2;
        let tx = cx;
        let ty = Math.random() * H;
        let u = ty / H;
        if (kind === 0) {
          // thin line with soft halo
          const g = (Math.random() + Math.random() + Math.random() - 1.5) * (Math.random() < 0.12 ? 7 : 1.1);
          tx = cx + g;
        } else if (kind === 1) {
          const ny = NODE_Y[Math.floor(Math.random() * NODE_Y.length)] * H;
          const a = Math.random() * Math.PI * 2;
          const rr = Math.random() < 0.7 ? 10 + Math.random() * 1.2 : 4 + Math.random() * 14;
          tx = cx + Math.cos(a) * rr;
          ty = ny + Math.sin(a) * rr;
          u = ny / H;
        } else {
          // graticule ticks branching from the line
          const step = 26;
          const k = Math.floor((Math.random() * H) / step);
          ty = k * step + step / 2;
          const side = Math.random() < 0.5 ? -1 : 1;
          const major = k % 4 === 0;
          tx = cx + side * (6 + Math.random() * (major ? 22 : 9));
          u = ty / H;
        }
        const startX = Math.random() * W;
        const startY = Math.random() * H;
        particles.push({
          x: reduce ? tx : startX,
          y: reduce ? ty : startY,
          vx: (Math.random() - 0.5) * 1.2,
          vy: (Math.random() - 0.5) * 1.2,
          tx,
          ty,
          delay: Math.random() * 2.4 + Math.abs(ty / H - 0.5) * 0.8,
          type: Math.floor(Math.random() * 7),
          kind,
          seed: Math.random() * 100,
          u,
        });
      }
      labels = LABELS.map((text, i) => ({
        x: Math.random() * W,
        y: Math.random() * H,
        text,
        seed: i * 7.3,
        vx: (Math.random() - 0.5) * 0.35,
        vy: (Math.random() - 0.5) * 0.25,
      }));
    };

    build();

    const bins: number[][] = Array.from({ length: 3 * 7 * LEVELS }, () => []);

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (!running) {
        last = now;
        return;
      }
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)) || 0.016;
      last = now;
      const f = dt * 60;
      t += dt;

      ctx.clearRect(0, 0, W, H);

      const T0 = 1.9;
      const DUR = 2.3;
      let sumA = 0;
      for (const b of bins) b.length = 0;

      const mx = mouse.x;
      const my = mouse.y;
      const mouseOn = mouse.active;

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        const a = smooth((t - T0 - p.delay) / DUR);
        sumA += a;
        const chaos = 1 - a;

        if (chaos > 0.001) {
          // independent drift through a slow flow-field
          const ax = Math.sin(p.y * 0.0065 + t * 0.45 + p.seed) + Math.cos(p.x * 0.004 - t * 0.2 + p.seed * 0.5) * 0.6;
          const ay = Math.cos(p.x * 0.006 - t * 0.35 + p.seed) + Math.sin(p.y * 0.004 + t * 0.25 + p.seed * 0.3) * 0.6;
          p.vx += ax * 0.055 * chaos * f;
          p.vy += ay * 0.055 * chaos * f;
        }
        if (a > 0) {
          const k = 0.012 + a * a * 0.02;
          p.vx += (p.tx - p.x) * k * f;
          p.vy += (p.ty - p.y) * k * f;
        }
        if (mouseOn) {
          const dx = p.x - mx;
          const dy = p.y - my;
          const d2 = dx * dx + dy * dy;
          if (d2 < 12000) {
            const d = Math.sqrt(d2) + 0.01;
            const s = (1 - d / 110) * 2.4 * f;
            p.vx += (dx / d) * s;
            p.vy += (dy / d) * s;
          }
        }
        const damp = Math.pow(0.93 - 0.1 * a, f);
        p.vx *= damp;
        p.vy *= damp;
        p.x += p.vx * f;
        p.y += p.vy * f;

        if (a < 0.02) {
          if (p.x < -10) p.x = W + 10;
          else if (p.x > W + 10) p.x = -10;
          if (p.y < -10) p.y = H + 10;
          else if (p.y > H + 10) p.y = -10;
        }

        let level = Math.min(2, Math.floor(a * 3));
        if (a > 0.97) {
          // pulses of data travelling down the line
          const pulse = Math.sin(p.u * 22 - t * 2.4 + (p.kind === 1 ? 0 : p.seed * 0.01));
          level = pulse > 0.86 ? 4 : 3;
        }
        bins[(p.kind * 7 + p.type) * LEVELS + level].push(i);
      }

      // draw
      for (let b = 0; b < bins.length; b++) {
        const arr = bins[b];
        if (!arr.length) continue;
        const level = b % LEVELS;
        const type = Math.floor(b / LEVELS) % 7;
        const kind = Math.floor(b / (LEVELS * 7));
        ctx.fillStyle = PALETTE[kind][type][level];
        ctx.beginPath();
        if (level >= 2) {
          const s = level === 4 ? 2.4 : kind === 1 ? 1.9 : 1.5;
          for (let j = 0; j < arr.length; j++) {
            const p = particles[arr[j]];
            ctx.rect(p.x - s / 2, p.y - s / 2, s, s);
          }
        } else {
          for (let j = 0; j < arr.length; j++) {
            const p = particles[arr[j]];
            const x = p.x;
            const y = p.y;
            switch (p.type) {
              case 0:
                ctx.rect(x - 1.2, y - 1.2, 2.4, 2.4);
                break;
              case 1:
                ctx.moveTo(x + 1.5, y);
                ctx.arc(x, y, 1.5, 0, 6.283);
                break;
              case 2:
                ctx.rect(x - 3.5, y - 0.6, 7, 1.2);
                break;
              case 3:
                ctx.rect(x - 0.6, y - 3.5, 1.2, 7);
                break;
              case 4:
                ctx.rect(x - 2.5, y - 0.5, 5, 1);
                ctx.rect(x - 0.5, y - 2.5, 1, 5);
                break;
              case 5:
                ctx.moveTo(x, y - 2.4);
                ctx.lineTo(x + 2.2, y + 1.6);
                ctx.lineTo(x - 2.2, y + 1.6);
                ctx.closePath();
                break;
              default:
                ctx.moveTo(x, y - 2.2);
                ctx.lineTo(x + 2.2, y);
                ctx.lineTo(x, y + 2.2);
                ctx.lineTo(x - 2.2, y);
                ctx.closePath();
            }
          }
        }
        ctx.fill();
      }

      // floating fragments of real operational language — they dissolve as order arrives
      const la = 1 - smooth((t - 2.0) / 2.2);
      if (la > 0.01) {
        ctx.font = '400 10px "JetBrains Mono", monospace';
        ctx.textBaseline = "middle";
        for (const l of labels) {
          l.x += l.vx * f + Math.sin(t * 0.4 + l.seed) * 0.12;
          l.y += l.vy * f + Math.cos(t * 0.33 + l.seed) * 0.1;
          if (l.x < -120) l.x = W + 20;
          if (l.x > W + 120) l.x = -20;
          if (l.y < -10) l.y = H + 10;
          if (l.y > H + 10) l.y = -10;
          const appear = smooth((t - 0.2 - l.seed * 0.02) / 1.2);
          ctx.globalAlpha = la * appear * 0.55;
          ctx.fillStyle = "#e9e3d5";
          ctx.fillText(l.text.toUpperCase(), l.x, l.y);
          ctx.globalAlpha = la * appear * 0.8;
          ctx.fillStyle = "#e07a2b";
          ctx.fillRect(l.x - 7, l.y - 2, 3, 3);
        }
        ctx.globalAlpha = 1;
      }

      if (now - lastStat > 90) {
        lastStat = now;
        const pct = Math.round((sumA / particles.length) * 100);
        if (statRef.current) statRef.current.textContent = particles.length.toLocaleString("en-US");
        if (pctRef.current) pctRef.current.textContent = String(pct).padStart(3, "0") + "%";
        if (stateRef.current) {
          stateRef.current.textContent = pct < 8 ? "Unconnected" : pct < 96 ? "Connecting" : "Connected";
          stateRef.current.style.color = pct >= 96 ? "#f09a4d" : "";
        }
      }
    };
    raf = requestAnimationFrame(frame);

    const onMove = (e: PointerEvent) => {
      const r = host.getBoundingClientRect();
      mouse.x = e.clientX - r.left;
      mouse.y = e.clientY - r.top;
      mouse.active = true;
    };
    const onLeave = () => {
      mouse.active = false;
    };
    host.addEventListener("pointermove", onMove);
    host.addEventListener("pointerleave", onLeave);

    let rt: number;
    const onResize = () => {
      clearTimeout(rt);
      rt = window.setTimeout(build, 200);
    };
    window.addEventListener("resize", onResize);

    const io = new IntersectionObserver(([e]) => {
      running = e.isIntersecting;
    });
    io.observe(host);

    return () => {
      cancelAnimationFrame(raf);
      host.removeEventListener("pointermove", onMove);
      host.removeEventListener("pointerleave", onLeave);
      window.removeEventListener("resize", onResize);
      io.disconnect();
    };
  }, []);

  const letter = (ch: string, i: number, base: number) => (
    <motion.span
      key={i}
      className="inline-block"
      initial={{ opacity: 0, y: "0.25em", filter: "blur(14px)" }}
      animate={ready ? { opacity: 1, y: 0, filter: "blur(0px)" } : {}}
      transition={{ duration: 1.1, delay: base + i * 0.07, ease: [0.2, 0.7, 0.2, 1] }}
    >
      {ch}
    </motion.span>
  );

  const tag = (text: string, n: string, side: "l" | "r", delay: number) => (
    <motion.div
      className="grid grid-cols-[1fr_26px_1fr] items-center"
      initial={{ opacity: 0, y: 12 }}
      animate={ready ? { opacity: 1, y: 0 } : {}}
      transition={{ duration: 0.9, delay, ease: [0.2, 0.7, 0.2, 1] }}
    >
      {side === "l" ? (
        <>
          <p className="text-right text-[clamp(0.95rem,1.75vw,1.45rem)] font-light tracking-tight text-ivory/90 pr-3">
            <span className="mono mr-3 text-amber">{n}</span>
            {text}
          </p>
          <span className="mx-auto h-[5px] w-[5px] rotate-45 bg-amber" />
          <span />
        </>
      ) : (
        <>
          <span />
          <span className="mx-auto h-[5px] w-[5px] rotate-45 bg-amber" />
          <p className="text-left text-[clamp(0.95rem,1.75vw,1.45rem)] font-light tracking-tight text-ivory/90 pl-3">
            {text}
            <span className="mono ml-3 text-amber">{n}</span>
          </p>
        </>
      )}
    </motion.div>
  );

  return (
    <section id="top" data-theme="dark" className="relative bg-ink text-ivory">
      <div ref={wrap} className="relative h-[100svh] min-h-[620px] w-full overflow-hidden touch-pan-y">
        <div className="weave-dark pointer-events-none absolute inset-0 opacity-60" />
        <canvas ref={canvasRef} className="absolute inset-0" />

        {/* prelude */}
        <motion.p
          className="display pointer-events-none absolute left-1/2 top-[44%] w-[86vw] max-w-3xl -translate-x-1/2 -translate-y-1/2 text-center text-[clamp(1.6rem,3.6vw,3rem)] italic text-ivory"
          initial={{ opacity: 0, filter: "blur(8px)" }}
          animate={{ opacity: [0, 0.9, 0.9, 0], filter: ["blur(8px)", "blur(0px)", "blur(0px)", "blur(10px)"] }}
          transition={{ duration: 3.4, delay: 0.5, times: [0, 0.25, 0.7, 1] }}
        >
          One order's status is spread across chats, sheets, email and the ERP.
        </motion.p>

        {/* node labels */}
        {NODE_LABELS.map((l, i) => (
          <motion.div
            key={l}
            className="mono pointer-events-none absolute text-ivory/55"
            style={{
              top: `calc(${NODE_Y[i] * 100}% - 6px)`,
              ...(i % 2 === 0 ? { left: "calc(50% + 24px)" } : { right: "calc(50% + 24px)", textAlign: "right" }),
            }}
            initial={{ opacity: 0 }}
            animate={ready ? { opacity: 1 } : {}}
            transition={{ delay: 0.6 + i * 0.18, duration: 0.8 }}
          >
            <span className="text-amber">0{i + 1}</span> {l}
          </motion.div>
        ))}

        {/* wordmark — the line passes between MERI | DIAN */}
        <div className="pointer-events-none absolute inset-x-0 top-[33%] flex flex-col items-stretch">
          <h1 className="display grid grid-cols-[1fr_0.5em_1fr] text-[clamp(3rem,12.2vw,11.5rem)] leading-[0.9] text-ivory" aria-label="Meridian">
            <span className="text-right">{"MERI".split("").map((c, i) => letter(c, i, 0))}</span>
            <span />
            <span className="text-left">{"DIAN".split("").map((c, i) => letter(c, i, 0.3))}</span>
          </h1>
          <div className="mt-[clamp(1.5rem,4vh,3rem)] flex flex-col gap-3">
            {tag("Know what’s happening.", "01", "l", 1.0)}
            {tag("See what’s at risk.", "02", "r", 1.45)}
            {tag("Act on what’s next.", "03", "l", 1.9)}
          </div>
        </div>

        {/* instrumentation */}
        <div className="mono absolute bottom-5 left-5 hidden flex-col gap-1.5 text-ivory/60 sm:flex md:bottom-7 md:left-8">
          <div>
            Signals <span ref={statRef} className="text-ivory/90">0</span>
          </div>
          <div>
            Connected <span ref={pctRef} className="text-ivory/90">000%</span>
          </div>
          <div>
            State <span ref={stateRef} className="text-ivory/90">Unconnected</span>
          </div>
        </div>
        <motion.div
          className="mono absolute bottom-5 right-5 hidden max-w-[16rem] text-right text-ivory/50 md:bottom-7 md:right-8 md:block"
          initial={{ opacity: 0 }}
          animate={ready ? { opacity: 1 } : {}}
          transition={{ delay: 2.2, duration: 1 }}
        >
          Operations coordination
          <br />
          for garment manufacturing
        </motion.div>
        <motion.div
          className="mono absolute bottom-5 left-1/2 flex -translate-x-1/2 flex-col items-center gap-2 text-ivory/50 md:bottom-7"
          initial={{ opacity: 0 }}
          animate={ready ? { opacity: 1 } : {}}
          transition={{ delay: 2.6, duration: 1 }}
        >
          <span className="hidden md:block">Scroll</span>
        </motion.div>
      </div>
    </section>
  );
}
