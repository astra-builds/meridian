/* The product shell: rail, header, persona switch, screens. */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useQueryClient } from "@tanstack/react-query";
import { Navigate, Route, Routes, useLocation, useNavigate } from "react-router";
import { Mark } from "../components/Nav";
import { CCTheme, useStatusColor, useTick, type CCMode } from "../components/panels";
import { ThemeToggle } from "../ui/controls";
import ErrorBoundary from "../ui/ErrorBoundary";
import { dayName } from "../../server/domain/format.js";
import type { Persona } from "../../server/domain/permissions.js";
import type { AiMode, Command } from "../../shared/commands.js";
import Account from "./Account";
import { call, sendCommand, useSnapshot, type ApiError, type Session, type Snapshot } from "./api";
import Floor from "./Floor";
import Materials from "./Materials";
import Analytics from "./Analytics";
import Disruptions from "./Disruptions";
import OrderCheck from "./OrderCheck";
import OrderFormPage from "./OrderFormPage";
import OrderPage from "./OrderPage";
import Setup from "./Setup";
import Today from "./Today";
import VoiceDrawer from "./VoiceDrawer";
import { calendarOf } from "../../server/domain/calendar.js";
import { dhakaNow } from "../../server/domain/clock.js";
import { WorldContext, assessAll, type World } from "./world";

type ViewId = "today" | "orders" | "whatif" | "materials" | "floor" | "analytics" | "setup" | "account";
const MIC_ICON = (
  <>
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5 11a7 7 0 0 0 14 0M12 18v3M9 21h6" />
  </>
);
const NAV: { id: ViewId; label: string; path: string; icon: ReactNode }[] = [
  { id: "today", label: "Today", path: "/app", icon: <path d="M3 3h7v7H3zM14 3h7v4h-7zM14 11h7v10h-7zM3 14h7v7H3z" /> },
  { id: "orders", label: "Orders", path: "/app/order", icon: <path d="M4 5h16M4 10h16M4 15h10M4 20h6" /> },
  { id: "whatif", label: "What if", path: "/app/what-if", icon: <path d="M13 3L5 14h6l-1 7 8-11h-6z" /> },
  { id: "materials", label: "Materials", path: "/app/materials", icon: <path d="M3 7l9-4 9 4-9 4zM3 12l9 4 9-4M3 17l9 4 9-4" /> },
  { id: "floor", label: "Floor entry", path: "/app/floor", icon: <path d="M4 20h16M6 20V9l6-5 6 5v11M10 20v-6h4v6" /> },
  { id: "analytics", label: "Analytics", path: "/app/analytics", icon: <path d="M4 20h16M7 20v-7M12 20V5M17 20v-10" /> },
  { id: "setup", label: "Setup", path: "/app/setup", icon: <path d="M4 7h9M17 7h3M4 17h3M11 17h9M13 4v6M11 14v6" /> },
];
type RoleId = "merchandiser" | "manager" | "operator";
const ROLES: Record<RoleId, { label: string; q: string; views: ViewId[]; home: string; first: string }> = {
  merchandiser: { label: "Merchandiser", q: "What is waiting on me?", views: ["today", "orders", "whatif", "materials", "floor", "analytics", "setup"], home: "/app", first: "nadia" },
  manager: { label: "Manager", q: "Where is the business exposed?", views: ["today", "orders", "whatif", "materials", "floor", "analytics", "setup"], home: "/app", first: "manager" },
  operator: { label: "Operator", q: "What did the floor make?", views: ["floor", "orders", "materials", "today", "analytics"], home: "/app/floor", first: "jahid" },
};
type Person = { id: string; name: string; role: RoleId; factoryId?: string | null };

const read = (key: string, fallback: string) => {
  try {
    return sessionStorage.getItem(key) ?? localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
};

export default function Product({ session, changed, onExit }: { session: Extract<Session, { signedIn: true }>; changed: () => Promise<void>; onExit: () => void }) {
  const manager = session.persona.role === "manager";
  const navigate = useNavigate();
  const { pathname } = useLocation();
  /* Per window, so two windows can show two roles. */
  const [who, setWho] = useState(() => (session.viewAs ? read("meridian-persona", session.persona.id) : session.persona.id));
  const [role, setRole] = useState<RoleId>(session.persona.role);
  const [theme, setTheme] = useState<CCMode>(() => (read("mcc-theme", "dark") === "light" ? "light" : "dark"));
  const [toast, setToast] = useState<{ text: string; ok: boolean } | null>(null);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const timer = useRef(0);
  /* Each screen opens at its top. */
  const main = useRef<HTMLElement>(null);
  /* Each role starts where its work is. */
  const [landed, setLanded] = useState(false);
  useEffect(() => {
    if (landed) return;
    setLanded(true);
    if (!session.viewAs && pathname === "/app") navigate(ROLES[session.persona.role].home, { replace: true });
  }, [landed, session, pathname, navigate]);
  useEffect(() => {
    main.current?.scrollTo(0, 0);
  }, [pathname]);
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    try {
      localStorage.setItem("mcc-theme", theme);
      sessionStorage.setItem("meridian-persona", who);
    } catch {
      /* storage unavailable: the choice lasts for this window */
    }
  }, [theme, who]);

  const client = useQueryClient();
  /* An order opened by its address may be an old one, shipped long ago. */
  const opened = decodeURIComponent(pathname.match(/^\/app\/order\/([^/]+)/)?.[1] ?? "");
  const [older, setOlder] = useState<string>();
  const snapshot = useSnapshot(who, older);
  const data = snapshot.data;
  /* The list of people is kept while the next person's records load. */
  const [people, setPeople] = useState<Person[]>([]);
  const factories = useRef<Record<string, string>>({});
  useEffect(() => {
    if (!data) return;
    setPeople(data.rows.personas as Person[]);
    factories.current = Object.fromEntries(data.rows.factories.map((f) => [f.id, f.name]));
  }, [data]);
  useEffect(() => {
    if (data && data.older > 0 && opened && opened !== older && !data.rows.orders.some((o) => o.poNumber === opened)) setOlder(opened);
  }, [data, opened, older]);
  /* The server decides who this window is: a remembered person may be gone. */
  const me = data?.me;
  const myRole = data?.rows.personas.find((p) => p.id === me)?.role;
  useEffect(() => {
    if (!me || !myRole) return;
    setWho(me);
    setRole(myRole);
  }, [me, myRole]);
  /* Signed out elsewhere, or access was taken away. */
  const signedOut = (snapshot.error as ApiError | null)?.status === 401;
  useEffect(() => {
    if (!signedOut) return;
    try {
      sessionStorage.removeItem("meridian-persona");
    } catch {
      /* storage unavailable */
    }
    changed();
  }, [signedOut, changed]);
  const [busy, setBusy] = useState(false);
  const all = useMemo(() => (data ? assessAll(data.rows, data.today) : []), [data]);
  const items = useMemo(() => all.filter((i) => !i.health.closed), [all]);
  const flash = (text: string, ok = true) => {
    clearTimeout(timer.current);
    setToast({ text, ok });
    timer.current = window.setTimeout(() => setToast(null), ok ? 2800 : 5000);
  };
  const minutes = data?.minutes ?? 0;
  /* Own records run on the real clock, so the header keeps moving. */
  useTick(20_000);
  const time = data?.own ? dhakaNow(Date.now()).at.slice(11, 16) : data ? `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}` : "--:--";

  /* Any read in flight would show the old picture, so it is dropped before a write. */
  const write = async (send: () => Promise<unknown>, message: string) => {
    setBusy(true);
    try {
      await client.cancelQueries({ queryKey: ["state"] });
      await send();
      flash(message);
      return true;
    } catch (error) {
      flash((error as Error).message, false);
      return false;
    } finally {
      await client.invalidateQueries({ queryKey: ["state"] });
      setBusy(false);
    }
  };
  const world: World | null = data
    ? {
        state: data,
        persona: data.rows.personas.find((p) => p.id === data.me) as Persona,
        items,
        shipped: all.filter((i) => i.health.closed),
        older: data.older,
        today: data.today,
        calendar: calendarOf(data.rows),
        busy,
        run: (command: Command, message: string) => write(() => sendCommand(who, command), message),
        warn: (text: string) => flash(text, false),
      }
    : null;

  const cfg = ROLES[role];
  const views = cfg.views.map((id) => NAV.find((n) => n.id === id)!);
  const shown: ViewId = pathname.startsWith("/app/order") || pathname === "/app/new" || pathname === "/app/check" ? "orders" : pathname === "/app/what-if" ? "whatif" : pathname.startsWith("/app/materials") ? "materials" : pathname.startsWith("/app/floor") ? "floor" : pathname.startsWith("/app/analytics") ? "analytics" : pathname.startsWith("/app/setup") ? "setup" : pathname.startsWith("/app/account") ? "account" : "today";
  const inRole = (r: RoleId) => people.find((p) => p.id === ROLES[r].first && p.role === r) ?? people.find((p) => p.role === r);
  const switchTo = (next: RoleId, id = inRole(next)?.id) => {
    if (!id) return;
    setRole(next);
    setWho(id);
    navigate(ROLES[next].home);
  };
  const colleagues = people.filter((p) => p.role === role);
  const replaceData = async (how: "empty" | "sample") => {
    if (!(await write(() => call(who, how === "empty" ? "/demo/empty" : "/demo/reset", { confirm: "delete my data" }), how === "empty" ? "Empty. Start with a factory." : "Sample data loaded"))) return;
    setWho("manager");
    await changed();
    navigate(how === "empty" ? "/app/setup" : "/app");
  };
  const added = !!data && !data.own && data.rows.events.some((e) => e.type === "order");
  const restart = async () => {
    if (added && !window.confirm("Orders were added or edited. Reset deletes those changes. Continue?")) return;
    if (await write(() => call(who, "/demo/reset", {}), "Sample data reset to 09:41")) navigate(cfg.home);
  };
  const setAiMode = (mode: AiMode) => write(() => call(who, "/demo/ai-mode", { mode }), `AI mode: ${mode}`);
  const signOut = async () => {
    try {
      await call(null, "/sign-out", {});
      sessionStorage.removeItem("meridian-persona");
    } catch (error) {
      return flash((error as Error).message, false);
    }
    navigate("/app");
    await changed();
  };
  const atRisk = items.filter((i) => i.status === "risk").length;

  return (
    <CCTheme.Provider value={theme}>
        <div data-cc={theme} className="grain fixed inset-0 z-[100] flex flex-col bg-ink text-ivory lg:flex-row">
          <div aria-hidden className="cc-atmosphere pointer-events-none absolute inset-0 z-0 opacity-70" />

          <a
            href="#content"
            className="skip-link mono"
            onClick={(e) => {
              e.preventDefault();
              main.current?.focus();
            }}
          >
            Skip to the content
          </a>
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
            <div className="mt-3 border-t hair-dark pt-3">
              <button
                type="button"
                onClick={() => setVoiceOpen((v) => !v)}
                aria-expanded={voiceOpen}
                className={`relative flex w-full items-center gap-3 px-5 py-3 text-left text-[14px] transition-colors ${voiceOpen ? "bg-amber/15 text-amber" : "text-ivory/80 hover:bg-ivory/[0.06] hover:text-ivory"}`}
              >
                <Icon>{MIC_ICON}</Icon>
                <span>Voice</span>
                <span aria-hidden className={`ml-auto h-1.5 w-1.5 rounded-full ${data?.ai.mode === "off" ? "bg-ivory/25" : "bg-amber"}`} />
              </button>
            </div>
            <div className="mono mt-auto border-t hair-dark p-5 !text-[11px] leading-relaxed text-ivory/55">
              {data?.own ? (
                <p className="text-ivory/70">Your own data</p>
              ) : (
                <>
                  <p className="flex items-center gap-2 text-ivory/70">
                    <i aria-hidden className="h-1.5 w-1.5 rounded-full bg-amber" /> Illustrative data
                  </p>
                  {manager && (
                    <button type="button" onClick={restart} className="mt-2 text-ivory/60 underline-offset-4 hover:text-ivory hover:underline">
                      Reset to 09:41
                    </button>
                  )}
                </>
              )}
              <div className="mt-3 flex items-center justify-between">
                <span>Appearance</span>
                <ThemeToggle theme={theme} onChange={setTheme} />
              </div>
              {data && manager && <AiToggle ai={data.ai} onChange={setAiMode} />}
              <p className="mt-3 truncate text-ivory/70">{session.persona.name}</p>
              <div className="flex gap-3">
                <button type="button" onClick={() => navigate("/app/account")} className="whitespace-nowrap text-ivory/60 underline-offset-4 hover:text-ivory hover:underline">
                  Password
                </button>
                <button type="button" onClick={signOut} className="whitespace-nowrap text-ivory/60 underline-offset-4 hover:text-ivory hover:underline">
                  Sign out
                </button>
              </div>
              <button type="button" onClick={onExit} className="mt-3 text-amber hover:text-ember">
                ← Back to the story
              </button>
            </div>
          </aside>

          <div className="relative z-10 flex min-h-0 min-w-0 flex-1 flex-col">
            <header className="flex flex-wrap items-center justify-between gap-3 border-b hair-dark px-4 py-3 md:px-6">
              <div className="flex items-center gap-3">
                <div className="flex flex-wrap items-center gap-2 lg:hidden">
                  <Mark size={18} />
                </div>
                <div>
                  <p className="mono text-ivory/60">
                    {data ? `${dayName(data.today)} · ` : ""}{time} · Dhaka
                  </p>
                  <h1 className="display text-[1.6rem] leading-none md:text-[2rem]">
                    {NAV.find((n) => n.id === shown)?.label ?? "Account"}
                    <span className="ml-3 hidden text-[1.05rem] italic text-ivory/60 md:inline">“{cfg.q}”</span>
                  </h1>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => setVoiceOpen((v) => !v)}
                  aria-expanded={voiceOpen}
                  className={`mono inline-flex items-center gap-2 border px-3 py-2.5 !text-[11px] transition-colors ${voiceOpen ? "border-amber bg-amber/15 text-amber" : "hair-dark text-ivory/80 hover:border-amber hover:text-amber"}`}
                >
                  <Icon size={14}>{MIC_ICON}</Icon>
                  <span>Voice</span>
                </button>
                {session.viewAs && <div className="mono flex border hair-dark" role="group" aria-label="View as">
                  {(Object.keys(ROLES) as RoleId[]).map((id) => (
                    <button key={id} type="button" disabled={!inRole(id)} title={people.length > 0 && !inRole(id) ? "Nobody has this role yet" : undefined} onClick={() => switchTo(id)} aria-pressed={role === id} className={`px-3 py-2.5 !text-[11px] transition-colors disabled:opacity-35 ${role === id ? "bg-ivory text-ink" : "text-ivory/65 hover:text-ivory"}`}>
                      {ROLES[id].label}
                    </button>
                  ))}
                </div>}
                {session.viewAs && colleagues.length > 1 && (
                  <select aria-label={`Which ${cfg.label.toLowerCase()}`} value={who} onChange={(e) => switchTo(role, e.target.value)} className="mono border hair-dark bg-coal px-2 py-2.5 !text-[11px] text-ivory">
                    {colleagues.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                        {p.factoryId && ` · ${factories.current[p.factoryId] ?? ""}`}
                      </option>
                    ))}
                  </select>
                )}
                <div className="flex flex-wrap items-center gap-2 lg:hidden">
                  <ThemeToggle theme={theme} onChange={setTheme} />
                  {data && !data.own && manager && (
                    <button type="button" onClick={restart} className="mono border hair-dark px-3 py-2.5 !text-[11px] text-ivory/70 hover:bg-ivory hover:text-ink">
                      Reset
                    </button>
                  )}
                  <button type="button" onClick={() => navigate("/app/account")} className="mono border hair-dark px-3 py-2.5 !text-[11px] text-ivory/70 hover:bg-ivory hover:text-ink">
                    Password
                  </button>
                  <button type="button" onClick={signOut} className="mono border hair-dark px-3 py-2.5 !text-[11px] text-ivory/70 hover:bg-ivory hover:text-ink">
                    Sign out
                  </button>
                </div>
              </div>
            </header>

            <main ref={main} id="content" tabIndex={-1} className="thin-scroll relative outline-none min-h-0 flex-1 overflow-y-auto p-3 md:p-5">
              <motion.span key={shown} aria-hidden className="pointer-events-none absolute inset-x-0 top-0 z-10 h-[2px] origin-left bg-amber" initial={{ scaleX: 0, opacity: 1 }} animate={{ scaleX: 1, opacity: [1, 1, 0] }} transition={{ duration: 0.6, times: [0, 0.6, 1], ease: [0.6, 0, 0.2, 1] }} />
              {/* out-of-date figures are never shown as current */}
              {snapshot.isError && data && (
                <p role="alert" className="mb-3 border border-risk bg-risk/10 px-4 py-2.5 text-[13px]">
                  Not updating: the server cannot be reached. What you see is from {time}.
                </p>
              )}
              {world ? (
                <WorldContext.Provider value={world}>
                  <motion.div key={shown + who} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.22 }}>
                    <ErrorBoundary>
                    <Routes>
                      <Route path="/app" element={<Today />} />
                      <Route path="/app/order" element={<OrderPage />} />
                      <Route path="/app/order/:po" element={<OrderPage />} />
                      <Route path="/app/order/:po/edit" element={<OrderFormPage />} />
                      <Route path="/app/check" element={<OrderCheck />} />
                      <Route path="/app/new" element={<OrderFormPage />} />
                      <Route path="/app/account" element={<Account username={session.username} name={session.persona.name} />} />
                      <Route path="/app/setup" element={<Setup replaceData={replaceData} restored={async () => {
                        await changed();
                        flash("Backup restored");
                      }} account={session.persona} />} />
                      <Route path="/app/what-if" element={role === "operator" ? <Navigate to="/app" replace /> : <Disruptions />} />
                      <Route path="/app/materials" element={<Materials />} />
                      <Route path="/app/analytics" element={<Analytics />} />
                      <Route path="/app/floor" element={<Floor />} />
                      <Route path="/app/*" element={<Navigate to="/app" replace />} />
                    </Routes>
                    </ErrorBoundary>
                  </motion.div>
                  <VoiceDrawer key={`${session.persona.id}:${who}`} open={voiceOpen} aiMode={data!.ai.mode} onEnableAi={manager ? () => setAiMode("live") : undefined} onClose={() => setVoiceOpen(false)} />
                </WorldContext.Provider>
              ) : (
                <div role="status" className="border hair-dark bg-coal p-6 text-[14px] text-ivory/70">
                  {snapshot.isError ? (
                    <>
                      <p>{snapshot.error.message}</p>
                      <button type="button" onClick={() => snapshot.refetch()} className="mono mt-3 border border-amber px-4 py-2.5 !text-[11px] text-amber hover:bg-amber hover:text-ink">
                        Try again
                      </button>
                    </>
                  ) : (
                    <p className="mono animate-pulse">Loading the records…</p>
                  )}
                </div>
              )}
            </main>

            <nav className="grid auto-cols-fr grid-flow-col border-t hair-dark bg-[color:var(--cc-rail)] lg:hidden" aria-label="Meridian">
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
                <motion.div data-testid="toast" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className={`mono border bg-ink px-4 py-3 ${toast.ok ? "border-amber text-amber" : "border-risk text-ivory"}`}>
                  {toast.text}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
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

function AiToggle({ ai, onChange }: { ai: Snapshot["ai"]; onChange: (mode: AiMode) => void }) {
  return (
    <div className="mt-3">
      <div className="flex items-center justify-between gap-2">
        <span>AI</span>
        <div className="flex border hair-dark" role="group" aria-label="AI mode">
          {(["live", "cached", "off"] as AiMode[]).map((m) => (
            <button key={m} type="button" onClick={() => onChange(m)} aria-pressed={ai.mode === m} className={`px-2 py-1.5 !text-[10px] uppercase ${ai.mode === m ? "bg-ivory text-ink" : "text-ivory/60 hover:text-ivory"}`}>
              {m}
            </button>
          ))}
        </div>
      </div>
      {!ai.configured && <p className="mt-1 text-[10px] text-ivory/45">No model set up: templates</p>}
    </div>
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
