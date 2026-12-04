import { useRef } from "react";
import { motion, MotionValue, useScroll, useTransform } from "framer-motion";
import { Mark } from "./Nav";

const LINE_A = "Your factory already has the data.".split(" ");
const LINE_B = "Meridian connects it to the orders it affects.".split(" ");

function Word({ w, i, total, p, accent }: { w: string; i: number; total: number; p: MotionValue<number>; accent?: boolean }) {
  const a = 0.08 + (i / total) * 0.7;
  const o = useTransform(p, [a, a + 0.1], [0.12, 1]);
  const y = useTransform(p, [a, a + 0.1], [14, 0]);
  return (
    <motion.span style={{ opacity: o, y }} className={`mr-[0.22em] inline-block ${accent ? "italic text-amber" : ""}`}>
      {w}
    </motion.span>
  );
}

export default function Finale({ onEnter }: { onEnter: (x: number, y: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const node = useRef<HTMLSpanElement>(null);
  const { scrollYProgress: p } = useScroll({ target: ref, offset: ["start start", "end end"] });
  const all = LINE_A.length + LINE_B.length;

  return (
    <div className="relative bg-ink text-ivory" data-theme="dark" id="finale">
      {/* statement */}
      <div ref={ref} className="relative h-[240vh]">
        <div className="sticky top-0 flex h-[100svh] items-center overflow-hidden px-5 md:px-8">
          <div className="weave-dark pointer-events-none absolute inset-0 opacity-50" />
          <h2 className="display relative mx-auto w-full max-w-[1280px] text-[clamp(2.8rem,9.2vw,9rem)] leading-[0.98]">
            <span className="block text-ivory/80">
              {LINE_A.map((w, i) => (
                <Word key={i} w={w} i={i} total={all} p={p} />
              ))}
            </span>
            <span className="mt-[0.15em] block">
              {LINE_B.map((w, i) => (
                <Word key={i} w={w} i={LINE_A.length + i} total={all} p={p} accent={w === "direction."} />
              ))}
            </span>
          </h2>
        </div>
      </div>

      {/* wordmark + CTA */}
      <div className="relative flex min-h-[100svh] flex-col items-center px-5 pb-10 pt-24 md:px-8">
        <motion.div className="absolute left-1/2 top-0 h-[22vh] w-px origin-top bg-gradient-to-b from-transparent via-amber/70 to-amber" initial={{ scaleY: 0 }} whileInView={{ scaleY: 1 }} viewport={{ once: true }} transition={{ duration: 1.4, ease: [0.2, 0.7, 0.2, 1] }} />

        <div className="mt-[14vh] w-full">
          <motion.h2
            className="display grid grid-cols-[1fr_0.5em_1fr] text-[clamp(3rem,12.2vw,11.5rem)] leading-[0.9]"
            initial={{ opacity: 0, filter: "blur(14px)", y: 30 }}
            whileInView={{ opacity: 1, filter: "blur(0px)", y: 0 }}
            viewport={{ once: true, amount: 0.5 }}
            transition={{ duration: 1.3, ease: [0.2, 0.7, 0.2, 1] }}
            aria-label="Meridian"
          >
            <span className="text-right">MERI</span>
            <span />
            <span className="text-left">DIAN</span>
          </motion.h2>
          <div className="relative mt-8 flex flex-col gap-3">
            {[
              ["Know what’s happening.", "01", "l"],
              ["See what’s at risk.", "02", "r"],
              ["Act on what’s next.", "03", "l"],
            ].map(([t, n, side], i) => (
              <motion.div
                key={n}
                className="grid grid-cols-[1fr_26px_1fr] items-center"
                initial={{ opacity: 0, y: 12 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.9, delay: 0.5 + i * 0.35 }}
              >
                {side === "l" ? (
                  <>
                    <p className="pr-3 text-right text-[clamp(0.95rem,1.75vw,1.45rem)] font-light text-ivory/90">
                      <span className="mono mr-3 text-amber">{n}</span>
                      {t}
                    </p>
                    <span className="mx-auto h-[5px] w-[5px] rotate-45 bg-amber" />
                    <span />
                  </>
                ) : (
                  <>
                    <span />
                    <span className="mx-auto h-[5px] w-[5px] rotate-45 bg-amber" />
                    <p className="pl-3 text-left text-[clamp(0.95rem,1.75vw,1.45rem)] font-light text-ivory/90">
                      {t}
                      <span className="mono ml-3 text-amber">{n}</span>
                    </p>
                  </>
                )}
              </motion.div>
            ))}
          </div>
        </div>

        {/* CTA — the line ends at a node you can enter */}
        <div className="relative mt-16 flex flex-1 flex-col items-center justify-start">
          <motion.div className="h-14 w-px origin-top bg-amber" initial={{ scaleY: 0 }} whileInView={{ scaleY: 1 }} viewport={{ once: true }} transition={{ delay: 1.6, duration: 0.8 }} />
          <motion.button
            onClick={() => {
              const r = node.current!.getBoundingClientRect();
              onEnter(r.left + r.width / 2, r.top + r.height / 2);
            }}
            className="group relative flex flex-col items-center"
            initial={{ opacity: 0 }}
            whileInView={{ opacity: 1 }}
            viewport={{ once: true }}
            transition={{ delay: 2.0, duration: 0.8 }}
            aria-label="Explore Meridian: enter the Command Center"
          >
            <span ref={node} className="relative grid h-[88px] w-[88px] place-items-center">
              <span className="absolute inset-0 rounded-full border border-amber/50 transition-transform duration-700 group-hover:scale-125" />
              <span className="absolute inset-0 animate-ping rounded-full border border-amber/40 [animation-duration:2.8s]" />
              <span className="h-[14px] w-[14px] rounded-full bg-amber shadow-[0_0_0_8px_rgba(224,122,43,0.18)] transition-transform duration-500 group-hover:scale-[2.2]" />
            </span>
            <span className="display mt-6 text-[clamp(1.9rem,4vw,3.2rem)] transition-colors group-hover:text-amber">
              Explore Meridian <span className="inline-block transition-transform duration-500 group-hover:translate-x-2">→</span>
            </span>
            <span className="mono mt-3 text-ivory/45">Enter the Command Center</span>
          </motion.button>
        </div>

        <footer className="mono mt-20 flex w-full max-w-[1280px] flex-col items-center justify-between gap-3 border-t hair-dark pt-5 text-ivory/40 md:flex-row">
          <span className="flex items-center gap-2">
            <Mark size={16} /> Meridian · Operational intelligence for ready-made garments
          </span>
          <span>Prototype · Sample data · 2026</span>
        </footer>
      </div>
    </div>
  );
}
