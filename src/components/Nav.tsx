import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";

export const CHAPTERS = [
  { id: "fragmentation", n: "01", label: "Fragmentation" },
  { id: "connection", n: "02", label: "Connection" },
  { id: "picture", n: "03", label: "Operational picture" },
  { id: "risk", n: "04", label: "What contributed" },
  { id: "language", n: "05", label: "Records" },
  { id: "intelligence", n: "06", label: "Intelligence" },
  { id: "people", n: "07", label: "People" },
  { id: "loop", n: "08", label: "Action" },
  { id: "whatif", n: "09", label: "What if" },
  { id: "ledger", n: "10", label: "The next order" },
];

export function Mark({ className = "", size = 22 }: { className?: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={className} fill="none" aria-hidden>
      <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.2" />
      <path d="M12 0.5V23.5" stroke="currentColor" strokeWidth="1.2" />
      <circle cx="12" cy="12" r="2.2" fill="#e07a2b" />
    </svg>
  );
}

export default function Nav({ onEnter }: { onEnter: (x: number, y: number) => void }) {
  const [dark, setDark] = useState(true);
  const [active, setActive] = useState(-1);
  const [shown, setShown] = useState(false);
  const raf = useRef(0);

  useEffect(() => {
    const check = () => {
      raf.current = 0;
      const probe = 38;
      const els = Array.from(document.querySelectorAll<HTMLElement>("[data-theme]"));
      for (const el of els) {
        const r = el.getBoundingClientRect();
        if (r.top <= probe && r.bottom > probe) {
          setDark(el.dataset.theme === "dark");
          break;
        }
      }
      const mid = window.innerHeight * 0.5;
      let a = -1;
      CHAPTERS.forEach((c, i) => {
        const el = document.getElementById(c.id);
        if (!el) return;
        const r = el.getBoundingClientRect();
        if (r.top <= mid && r.bottom > mid) a = i;
      });
      setActive(a);
      setShown(window.scrollY > window.innerHeight * 0.6);
    };
    const onScroll = () => {
      if (!raf.current) raf.current = requestAnimationFrame(check);
    };
    check();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    // sections such as Risk flip their data-theme from state after a jump; re-check then too
    const mo = new MutationObserver(onScroll);
    mo.observe(document.body, { subtree: true, attributes: true, attributeFilter: ["data-theme"] });
    return () => {
      mo.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  const go = (id: string) => {
    const el = document.getElementById(id);
    if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY, behavior: "smooth" });
  };

  const fg = dark ? "text-ivory" : "text-ink";

  return (
    <>
      {/* softens what scrolls under the header, whatever its colour */}
      <div aria-hidden className={`pointer-events-none fixed inset-x-0 top-0 z-[75] h-20 backdrop-blur-[14px] transition-opacity duration-500 [mask-image:linear-gradient(black_55%,transparent)] ${shown ? "opacity-100" : "opacity-0"}`} />
      <header className={`fixed inset-x-0 top-0 z-[80] flex items-center justify-between px-5 py-4 transition-colors duration-500 md:px-8 ${fg}`}>
        <button onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })} className="flex items-center gap-2.5" aria-label="Meridian, back to top">
          <Mark />
          <span className="mono tracking-[0.28em]">Meridian</span>
        </button>
        <motion.button
          tabIndex={shown ? 0 : -1}
          aria-hidden={!shown}
          onClick={(e) => {
            const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
            onEnter(r.left + r.width / 2, r.top + r.height / 2);
          }}
          initial={false}
          animate={{ opacity: shown ? 1 : 0, y: shown ? 0 : -8, pointerEvents: shown ? "auto" : "none" }}
          className={`mono group flex items-center gap-2 border px-3.5 py-2 transition-colors ${
            dark ? "border-ivory/30 hover:bg-ivory hover:text-ink" : "border-ink/30 hover:bg-ink hover:text-ivory"
          }`}
        >
          <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-amber pulse-dot" />
          Open Meridian
        </motion.button>
      </header>

      {/* chapter rail */}
      <nav className={`fixed right-4 top-1/2 z-[70] hidden -translate-y-1/2 flex-col items-end gap-3 transition-all duration-500 lg:flex ${fg} ${shown ? "opacity-100" : "pointer-events-none opacity-0"}`} aria-label="Chapters">
        {CHAPTERS.map((c, i) => (
          <button key={c.id} onClick={() => go(c.id)} tabIndex={shown ? 0 : -1} aria-current={active === i ? "true" : undefined} className="group flex items-center gap-3" aria-label={c.label}>
            {/* labels show on hover and focus, so they never sit on top of content; wide screens have room for the active one */}
            <span className={`mono whitespace-nowrap transition-all duration-300 ${active === i ? "opacity-0 min-[1680px]:opacity-100" : "translate-x-2 opacity-0"} group-hover:translate-x-0 group-hover:opacity-80 group-focus-visible:translate-x-0 group-focus-visible:opacity-100`}>
              {c.n} · {c.label}
            </span>
            <span className={`block h-px transition-all duration-300 ${active === i ? "w-8 bg-amber" : "w-3 bg-current opacity-40 group-hover:w-5"}`} />
          </button>
        ))}
      </nav>
    </>
  );
}
