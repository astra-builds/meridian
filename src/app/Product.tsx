/* The product shell: rail, header, persona switch, screens. */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Navigate, Route, Routes, useLocation, useNavigate } from "react-router";
import { Mark } from "../components/Nav";
import { CCTheme, useStatusColor, type CCMode } from "../components/panels";
import { ThemeToggle } from "../ui/controls";
import { dayName } from "../../server/domain/format.js";
import type { Persona } from "../../server/domain/permissions.js";
import Floor from "./Floor";
import Materials from "./Materials";
import OrderPage from "./OrderPage";
import Today from "./Today";
import { TODAY, reset, useStore, type Result } from "./store";
import { WorldContext, assessAll, type World } from "./world";

type ViewId = "today" | "orders" | "materials" | "floor";
const NAV: { id: ViewId; label: string; path: string; icon: ReactNode }[] = [
  { id: "today", label: "Today", path: "/app", icon: <path d="M3 3h7v7H3zM14 3h7v4h-7zM14 11h7v10h-7zM3 14h7v7H3z" /> },
  { id: "orders", label: "Orders", path: "/app/order", icon: <path d="M4 5h16M4 10h16M4 15h10M4 20h6" /> },
  { id: "materials", label: "Materials", path: "/app/materials", icon: <path d="M3 7l9-4 9 4-9 4zM3 12l9 4 9-4M3 17l9 4 9-4" /> },
  { id: "floor", label: "Floor entry", path: "/app/floor", icon: <path d="M4 20h16M6 20V9l6-5 6 5v11M10 20v-6h4v6" /> },
];
const PERSONAS: Record<string, { label: string; q: string; views: ViewId[]; home: string }> = {
  nadia: { label: "Merchandiser", q: "What is waiting on me?", views: ["today", "orders", "materials", "floor"], home: "/app" },
  manager: { label: "Manager", q: "Where is the business exposed?", views: ["today", "orders", "materials", "floor"], home: "/app" },
  jahid: { label: "Operator", q: "What did the floor make?", views: ["floor", "orders", "materials", "today"], home: "/app/floor" },
};

const read = (key: string, fallback: string) => {
  try {
    return sessionStorage.getItem(key) ?? localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
};

export default function Product({ onExit }: { onExit: () => void }) {
  const state = useStore();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  /* Per window, so two windows can show two roles. */
  const [who, setWho] = useState(() => (PERSONAS[read("meridian-persona", "")] ? read("meridian-persona", "") : "nadia"));
  const [theme, setTheme] = useState<CCMode>(() => (read("mcc-theme", "dark") === "light" ? "light" : "dark"));
  const [toast, setToast] = useState<{ text: string; ok: boolean } | null>(null);
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    try {
      localStorage.setItem("mcc-theme", theme);
      sessionStorage.setItem("meridian-persona", who);
    } catch {
      /* storage unavailable: the choice lasts for this window */
    }
  }, [theme, who]);

  const persona = state.rows.personas.find((p) => p.id === who) as Persona;
  const items = useMemo(() => assessAll(state.rows, persona), [state, persona]);
  const flash = (text: string, ok = true) => {
    clearTimeout(timer.current);
    setToast({ text, ok });
    timer.current = window.setTimeout(() => setToast(null), ok ? 2800 : 5000);
  };
  const time = `${String(Math.floor(state.minutes / 60)).padStart(2, "0")}:${String(state.minutes % 60).padStart(2, "0")}`;
  const world: World = {
    state,
    persona,
    items,
    time,
    done: (result: Result, message: string) => {
      flash(result.ok ? message : result.error, result.ok);
      return result.ok;
    },
  };

  const cfg = PERSONAS[who];
  const views = cfg.views.map((id) => NAV.find((n) => n.id === id)!);
  const shown: ViewId = pathname.startsWith("/app/order") ? "orders" : pathname.startsWith("/app/materials") ? "materials" : pathname.startsWith("/app/floor") ? "floor" : "today";
  const switchTo = (id: string) => {
    setWho(id);
    navigate(PERSONAS[id].home);
  };
  const restart = () => {
    reset();
    navigate(cfg.home);
    flash("Sample data reset to 09:41");
  };
  const atRisk = items.filter((i) => i.status === "risk").length;

  return (
    <CCTheme.Provider value={theme}>
      <WorldContext.Provider value={world}>
        <div data-cc={theme} className="grain fixed inset-0 z-[100] flex flex-col bg-ink text-ivory lg:flex-row">
          <div aria-hidden className="cc-atmosphere pointer-events-none absolute inset-0 z-0 opacity-70" />

          <aside className="relative z-10 hidden w-[216px] shrink-0 flex-col border-r hair-dark bg-[color:var(--cc-rail)] lg:flex">
            <div className="flex items-center gap-2.5 px-5 py-5">
              <Mark />
              <span className="mono tracking-[0.28em]">Meridian</span>
            </div>
            <nav className="mt-4 flex flex-col" aria-label="Meridian">
              {views.map((n) => (
                <button key={n.id} type="button" onClick={() => navigate(n.path)} aria-current={shown === n.id ? "page" : undefined} className={`relative flex items-center gap-3 px-5 py-3 text-left text-[14px] transition-colors ${shown === n.id ? "bg-ivory/[0.06] text-ivory" : "text-ivory/60 hover:text-ivory"}`}>
                  {shown === n.id && <motion.span layoutId="rail-mark" className="absolute inset-y-0 left-0 w-[2px] bg-amber" />}
                  <Icon>{n.icon}</Icon>
                  {n.label}
                  {n.id === "today" && atRisk > 0 && <RiskCount n={atRisk} />}
                </button>
              ))}
            </nav>
            <div className="mono mt-auto border-t hair-dark p-5 !text-[11px] leading-relaxed text-ivory/55">
              <p className="flex items-center gap-2 text-ivory/70">
                <i aria-hidden className="h-1.5 w-1.5 rounded-full bg-amber" /> Illustrative data
              </p>
              <button type="button" onClick={restart} className="mt-2 text-ivory/60 underline-offset-4 hover:text-ivory hover:underline">
                Reset to 09:41
              </button>
              <div className="mt-3 flex items-center justify-between">
                <span>Appearance</span>
                <ThemeToggle theme={theme} onChange={setTheme} />
              </div>
              <button type="button" onClick={onExit} className="mt-3 text-amber hover:text-ember">
                ← Back to the story
              </button>
            </div>
          </aside>

          <div className="relative z-10 flex min-h-0 min-w-0 flex-1 flex-col">
            <header className="flex flex-wrap items-center justify-between gap-3 border-b hair-dark px-4 py-3 md:px-6">
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-2 lg:hidden">
                  <Mark size={18} />
                </div>
                <div>
                  <p className="mono text-ivory/60">
                    {dayName(TODAY)} · {time} · Dhaka
                  </p>
                  <h1 className="display text-[1.6rem] leading-none md:text-[2rem]">
                    {NAV.find((n) => n.id === shown)!.label}
                    <span className="ml-3 hidden text-[1.05rem] italic text-ivory/60 md:inline">“{cfg.q}”</span>
                  </h1>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <div className="mono flex border hair-dark" role="group" aria-label="View as">
                  {Object.entries(PERSONAS).map(([id, p]) => (
                    <button key={id} type="button" onClick={() => switchTo(id)} aria-pressed={who === id} className={`px-3 py-2.5 !text-[11px] transition-colors ${who === id ? "bg-ivory text-ink" : "text-ivory/65 hover:text-ivory"}`}>
                      {p.label}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2 lg:hidden">
                  <ThemeToggle theme={theme} onChange={setTheme} />
                  <button type="button" onClick={restart} className="mono border hair-dark px-3 py-2.5 !text-[11px] text-ivory/70 hover:bg-ivory hover:text-ink">
                    Reset
                  </button>
                  <button type="button" onClick={onExit} className="mono border hair-dark px-3 py-2.5 !text-[11px] text-ivory/70 hover:bg-ivory hover:text-ink">
                    Story
                  </button>
                </div>
              </div>
            </header>

            <main className="thin-scroll relative min-h-0 flex-1 overflow-y-auto p-3 md:p-5">
              <motion.span key={shown} aria-hidden className="pointer-events-none absolute inset-x-0 top-0 z-10 h-[2px] origin-left bg-amber" initial={{ scaleX: 0, opacity: 1 }} animate={{ scaleX: 1, opacity: [1, 1, 0] }} transition={{ duration: 0.6, times: [0, 0.6, 1], ease: [0.6, 0, 0.2, 1] }} />
              <motion.div key={shown + who} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.22 }}>
                <Routes>
                  <Route path="/app" element={<Today />} />
                  <Route path="/app/order" element={<OrderPage />} />
                  <Route path="/app/order/:po" element={<OrderPage />} />
                  <Route path="/app/materials" element={<Materials />} />
                  <Route path="/app/floor" element={<Floor />} />
                  <Route path="/app/*" element={<Navigate to="/app" replace />} />
                </Routes>
              </motion.div>
            </main>

            <nav className="grid grid-cols-4 border-t hair-dark bg-[color:var(--cc-rail)] lg:hidden" aria-label="Meridian">
              {views.map((n) => (
                <button key={n.id} type="button" onClick={() => navigate(n.path)} aria-current={shown === n.id ? "page" : undefined} className={`flex flex-col items-center gap-1 py-2.5 ${shown === n.id ? "text-amber" : "text-ivory/60"}`}>
                  <Icon size={18}>{n.icon}</Icon>
                  <span className="mono !text-[10px]">{n.label}</span>
                </button>
              ))}
            </nav>
          </div>

          <div role="status" aria-live="polite" className="pointer-events-none fixed bottom-20 left-1/2 z-[120] w-max max-w-[92vw] -translate-x-1/2 lg:bottom-8">
            <AnimatePresence>
              {toast && (
                <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className={`mono border bg-ink px-4 py-3 ${toast.ok ? "border-amber text-amber" : "border-risk text-ivory"}`}>
                  {toast.text}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </WorldContext.Provider>
    </CCTheme.Provider>
  );
}

function Icon({ children, size = 16 }: { children: ReactNode; size?: number }) {
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square">
      {children}
    </svg>
  );
}

function RiskCount({ n }: { n: number }) {
  const color = useStatusColor();
  return (
    <span className="mono ml-auto !text-[11px]" style={{ color: color("risk") }}>
      {n}
      <span className="sr-only"> at risk</span>
    </span>
  );
}
