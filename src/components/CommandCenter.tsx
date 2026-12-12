import { ReactNode, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CLOCK, EXCEPTIONS, Exception, MESSAGES, Message, OPTIONS, Option, Order, PO, REASONS, STAGES, Status, clockAt } from "../data";
import { BUYER_SCOPE, Decision, PERSONAS, Persona, SUPERVISOR_SCOPE, Scope, View, World, byUrgency, optionOf, visibleTo } from "../scenario";
import { Mark } from "./Nav";
import { CCMode, CCTheme, Chip, ChangesPanel, ExceptionsPanel, MaterialsPanel, NetworkPanel, OrdersPanel, Panel, ProductionPanel, ShipmentsPanel, fmt, useStatusColor, useTick } from "./panels";

const NAV: { id: View; label: string; icon: ReactNode }[] = [
  { id: "overview", label: "Overview", icon: <path d="M3 3h7v7H3zM14 3h7v4h-7zM14 11h7v10h-7zM3 14h7v7H3z" /> },
  { id: "orders", label: "Orders", icon: <path d="M4 5h16M4 10h16M4 15h10M4 20h6" /> },
  { id: "inbox", label: "Inbox", icon: <path d="M3 13l3-8h12l3 8v6H3zM3 13h6l1 3h4l1-3h6" /> },
  { id: "exceptions", label: "Exceptions", icon: <path d="M12 3l10 18H2zM12 10v5M12 18v.5" /> },
  { id: "network", label: "Network", icon: <path d="M5 6a2 2 0 100 .01M19 6a2 2 0 100 .01M12 18a2 2 0 100 .01M6.5 7.5l4.5 9M17.5 7.5l-4.5 9M7 6h10" /> },
];

const EMPTY: World = { confirmed: {}, decisions: {} };

type Handlers = {
  request: (po: string, option: string) => void;
  approve: (po: string, option: string) => void;
  act: (po: string, option: string) => void;
  viewAs: (p: Persona) => void;
};

export default function CommandCenter({ onExit }: { onExit: () => void }) {
  const [view, setView] = useState<View>("overview");
  const [role, setRole] = useState<Persona>("merch");
  const [theme, setTheme] = useState<CCMode>(() => {
    try {
      return localStorage.getItem("mcc-theme") === "light" ? "light" : "dark";
    } catch {
      return "dark";
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem("mcc-theme", theme);
    } catch {
      /* storage unavailable: the theme still works for this session */
    }
  }, [theme]);

  const [sel, setSel] = useState<string>(PO.id);
  const [world, setWorld] = useState<World>(EMPTY);
  const [toast, setToast] = useState<string | null>(null);
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  // The demo clock starts at 09:41, moves with real time and steps two minutes
  // with each decision, so the timeline reads like a morning rather than one minute.
  const opened = useRef(Date.now());
  const steps = useRef(0);
  useTick(10000);
  const now = () => clockAt(CLOCK.minutes + steps.current + Math.floor((Date.now() - opened.current) / 60000));
  const later = () => {
    steps.current += 2;
    return now();
  };

  const flash = (t: string) => {
    setToast(t);
    timers.current.push(window.setTimeout(() => setToast(null), 2800));
  };

  const persona = PERSONAS.find((p) => p.id === role)!;
  const scope = useMemo(() => visibleTo(role, world), [role, world]);
  const orders = useMemo(() => [...scope.orders].sort(byUrgency), [scope.orders]);
  const current = orders.find((o) => o.id === sel) ?? orders[0];
  const views = NAV.filter((n) => persona.views.includes(n.id));
  const shown: View = persona.views.includes(view) ? view : "overview";

  const openOrder = (po: string) => {
    setSel(po);
    setView("orders");
  };

  const decide = (po: string, d: Decision) => setWorld((w) => ({ ...w, decisions: { ...w.decisions, [po]: d } }));
  const handlers: Handlers = {
    request: (po, option) => {
      decide(po, { option, state: "pending_approval", by: "Merchandiser", at: later() });
      flash("Sent to the manager for approval");
    },
    approve: (po, option) => {
      const prev = world.decisions[po];
      const t = later();
      decide(po, { option, state: "approved", by: prev?.by ?? "Manager", at: prev?.at ?? t, approvedBy: "Manager", approvedAt: t });
      flash(`${po} · approved by Manager · ${t}`);
      timers.current.push(
        window.setTimeout(() => setWorld((w) => (w.decisions[po]?.state === "approved" ? { ...w, decisions: { ...w.decisions, [po]: { ...w.decisions[po], state: "executed" } } } : w)), 1400),
      );
    },
    act: (po, option) => {
      const t = later();
      const by = persona.name;
      decide(po, { option, state: "executed", by, at: t, approvedBy: by, approvedAt: t });
      flash(`${po} · done · ${t}`);
    },
    viewAs: (p) => setRole(p),
  };
  const confirm = (id: string) => {
    const t = later();
    setWorld((w) => ({ ...w, confirmed: { ...w.confirmed, [id]: t } }));
    flash(`Confirmed · ${PO.id} updated`);
  };
  const reset = () => {
    steps.current = 0;
    opened.current = Date.now();
    setWorld(EMPTY);
    setSel(PO.id);
    flash("Sample data reset to 09:41");
  };

  return (
    <CCTheme.Provider value={theme}>
      <div data-cc={theme} className="grain fixed inset-0 z-[100] flex flex-col bg-ink text-ivory lg:flex-row">
        <div aria-hidden className="cc-atmosphere pointer-events-none absolute inset-0 z-0 opacity-70" />

        {/* rail */}
        <aside className="relative z-10 hidden w-[216px] shrink-0 flex-col border-r hair-dark bg-[color:var(--cc-rail)] lg:flex">
          <div className="flex items-center gap-2.5 px-5 py-5">
            <Mark />
            <span className="mono tracking-[0.28em]">Meridian</span>
          </div>
          <nav className="mt-4 flex flex-col" aria-label="Command Center">
            {views.map((n) => (
              <button
                key={n.id}
                onClick={() => setView(n.id)}
                aria-current={shown === n.id ? "page" : undefined}
                className={`relative flex items-center gap-3 px-5 py-3 text-left text-[14px] transition-colors ${shown === n.id ? "bg-ivory/[0.06] text-ivory" : "text-ivory/60 hover:text-ivory"}`}
              >
                {shown === n.id && <motion.span layoutId="rail-mark" className="absolute inset-y-0 left-0 w-[2px] bg-amber" />}
                <svg aria-hidden width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square">
                  {n.icon}
                </svg>
                {n.label}
                <Badge view={n.id} scope={scope} />
              </button>
            ))}
          </nav>
          <div className="mono mt-auto border-t hair-dark p-5 !text-[11px] leading-relaxed text-ivory/55">
            <p className="flex items-center gap-2 text-ivory/70">
              <i aria-hidden className="h-1.5 w-1.5 rounded-full bg-amber" /> Sample data
            </p>
            <button onClick={reset} className="mt-2 text-ivory/60 underline-offset-4 hover:text-ivory hover:underline">
              Reset to 09:41
            </button>
            <div className="mt-3 flex items-center justify-between">
              <span>Appearance</span>
              <ThemeToggle theme={theme} onChange={setTheme} />
            </div>
            <button onClick={onExit} className="mt-3 text-amber hover:text-ember">
              ← Back to the story
            </button>
          </div>
        </aside>

        {/* main */}
        <div className="relative z-10 flex min-h-0 min-w-0 flex-1 flex-col">
          <header className="flex flex-wrap items-center justify-between gap-3 border-b hair-dark px-4 py-3 md:px-6">
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2 lg:hidden">
                <Mark size={18} />
              </div>
              <div>
                <p className="mono text-ivory/60">
                  {CLOCK.date} · {now()} · {CLOCK.city}
                </p>
                <h1 className="display text-[1.6rem] leading-none md:text-[2rem]">
                  {NAV.find((n) => n.id === shown)!.label}
                  <span className="ml-3 hidden text-[1.05rem] italic text-ivory/60 md:inline">“{persona.q}”</span>
                </h1>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <div className="mono flex border hair-dark" role="group" aria-label="View as">
                {PERSONAS.map((r) => (
                  <button
                    key={r.id}
                    onClick={() => setRole(r.id)}
                    aria-pressed={role === r.id}
                    className={`px-3 py-2.5 !text-[11px] transition-colors ${role === r.id ? "bg-ivory text-ink" : "text-ivory/65 hover:text-ivory"}`}
                  >
                    {r.name}
                  </button>
                ))}
              </div>
              <div className="lg:hidden">
                <ThemeToggle theme={theme} onChange={setTheme} />
              </div>
              <button onClick={onExit} className="mono border hair-dark px-3 py-2.5 !text-[11px] text-ivory/70 hover:bg-ivory hover:text-ink lg:hidden">
                Story
              </button>
            </div>
          </header>

          <main className="thin-scroll relative min-h-0 flex-1 overflow-y-auto p-3 md:p-5">
            <motion.span
              key={shown}
              aria-hidden
              className="pointer-events-none absolute inset-x-0 top-0 z-10 h-[2px] origin-left bg-amber"
              initial={{ scaleX: 0, opacity: 1 }}
              animate={{ scaleX: 1, opacity: [1, 1, 0] }}
              transition={{ duration: 0.6, times: [0, 0.6, 1], ease: [0.6, 0, 0.2, 1] }}
            />
            <AnimatePresence mode="wait">
              <motion.div key={shown + role} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.22 }}>
                {shown === "overview" && <Overview role={role} scope={scope} world={world} orders={orders} sel={current?.id} onOpen={openOrder} goInbox={() => setView("inbox")} />}
                {shown === "orders" && <OrdersView role={role} scope={scope} orders={orders} current={current} setSel={setSel} world={world} h={handlers} />}
                {shown === "network" && (
                  <div className="grid gap-3 lg:grid-cols-12 lg:[grid-auto-rows:minmax(320px,auto)]">
                    <div className="min-h-[340px] lg:col-span-7"><NetworkPanel interactive orders={scope.orders} /></div>
                    <div className="lg:col-span-5"><ProductionPanel lines={scope.lines} /></div>
                    <div className="lg:col-span-6"><MaterialsPanel materials={scope.materials} /></div>
                    <div className="lg:col-span-6"><ShipmentsPanel shipments={scope.shipments} /></div>
                  </div>
                )}
                {shown === "inbox" && <Inbox messages={scope.messages} world={world} canConfirm={role === "merch" || role === "manager"} confirm={confirm} openOrder={openOrder} />}
                {shown === "exceptions" && <Exceptions role={role} scope={scope} h={handlers} openOrder={openOrder} />}
              </motion.div>
            </AnimatePresence>
          </main>

          {/* mobile tab bar */}
          <nav className="grid border-t hair-dark bg-[color:var(--cc-rail)] lg:hidden" style={{ gridTemplateColumns: `repeat(${views.length}, minmax(0, 1fr))` }} aria-label="Command Center">
            {views.map((n) => (
              <button key={n.id} onClick={() => setView(n.id)} aria-current={shown === n.id ? "page" : undefined} className={`flex flex-col items-center gap-1 py-2.5 ${shown === n.id ? "text-amber" : "text-ivory/60"}`}>
                <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square">
                  {n.icon}
                </svg>
                <span className="mono !text-[10px]">{n.label}</span>
              </button>
            ))}
          </nav>
        </div>

        <div role="status" aria-live="polite" className="pointer-events-none fixed bottom-20 left-1/2 z-[120] -translate-x-1/2 lg:bottom-8">
          <AnimatePresence>
            {toast && (
              <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mono whitespace-nowrap border border-amber bg-ink px-4 py-3 text-amber">
                {toast}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </CCTheme.Provider>
  );
}

function Badge({ view, scope }: { view: View; scope: Scope }) {
  const color = useStatusColor();
  if (view === "inbox" && scope.pendingProposals > 0)
    return (
      <span className="mono ml-auto flex items-center gap-1.5 !text-[11px] text-amber">
        <i aria-hidden className="h-1.5 w-1.5 rounded-full bg-amber pulse-dot" />
        {scope.pendingProposals} new
      </span>
    );
  if (view === "exceptions" && scope.exceptions.length > 0)
    return (
      <span className="mono ml-auto !text-[11px]" style={{ color: color(scope.exceptions.some((e) => e.status === "risk") ? "risk" : "warn") }}>
        {scope.exceptions.length}
      </span>
    );
  return null;
}

/* ------------------------------ Theme toggle ------------------------------ */
function ThemeToggle({ theme, onChange }: { theme: CCMode; onChange: (t: CCMode) => void }) {
  return (
    <div className="mono flex border hair-dark" role="group" aria-label="Theme">
      {(["dark", "light"] as CCMode[]).map((t) => (
        <button
          key={t}
          onClick={() => onChange(t)}
          aria-pressed={theme === t}
          aria-label={t === "dark" ? "Dark theme" : "Light theme"}
          className={`flex items-center justify-center px-2.5 py-2 transition-colors ${theme === t ? "bg-ivory text-ink" : "text-ivory/60 hover:text-ivory"}`}
        >
          <svg aria-hidden width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
            {t === "dark" ? (
              <path d="M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z" />
            ) : (
              <>
                <circle cx="12" cy="12" r="4.2" />
                <path d="M12 2.5v2.4M12 19.1v2.4M4.6 4.6l1.7 1.7M17.7 17.7l1.7 1.7M2.5 12h2.4M19.1 12h2.4M4.6 19.4l1.7-1.7M17.7 6.3l1.7-1.7" />
              </>
            )}
          </svg>
        </button>
      ))}
    </div>
  );
}

/* A small diamond tick, the same shape as the buyer nodes in the Network
   panel, shown on hover and focus of a call to action. */
function CtaMark() {
  return (
    <span
      aria-hidden
      className="inline-block h-[7px] w-[7px] shrink-0 rotate-45 scale-75 border border-current opacity-0 transition-all duration-300 group-hover:scale-100 group-hover:opacity-100 group-focus-visible:scale-100 group-focus-visible:opacity-100"
    />
  );
}

/* ------------------------------ Needs you today ----------------------------- */
/* The merchandiser's first question is "what is waiting on me?". This answers it
   as a short to-do list built from the same messages, exceptions and decisions
   the rest of the Command Center reads, so ticking one off here and doing it
   elsewhere are the same thing. */
type Task = { key: string; po: string; ask: string; detail: string; due: string; status: Status; state: "todo" | "waiting" | "done"; note?: string; cta: string; go: () => void };
const STATE_RANK = { todo: 0, waiting: 1, done: 2 } as const;
const SEV_RANK: Record<Status, number> = { risk: 0, warn: 1, ok: 2 };

function todayTasks(role: Persona, world: World, goInbox: () => void, onOpen: (po: string) => void): Task[] {
  const tasks: Task[] = [];
  for (const m of MESSAGES) {
    if (m.confirmedAt) continue;
    const at = world.confirmed[m.id];
    const [who, org] = m.from.split(" · ");
    tasks.push({
      key: m.id,
      po: m.po,
      ask: `Confirm the update from ${org ?? who}`,
      detail: `${who}: “${m.text}” Meridian has drafted the change to ${m.po}.`,
      due: `New · ${m.t}`,
      status: "warn",
      state: at ? "done" : "todo",
      note: at ? `Confirmed ${at}` : undefined,
      cta: "Review",
      go: goInbox,
    });
  }
  for (const e of EXCEPTIONS) {
    if (e.id === "x1" && !world.confirmed.m1) continue;
    const d = world.decisions[e.po];
    const opt = optionOf(e.po, d);
    const t: Task = { key: e.id, po: e.po, ask: e.ask, detail: e.detail, due: e.due, status: e.status, state: "todo", cta: "Decide", go: () => onOpen(e.po) };
    if (d?.state === "pending_approval" && opt) {
      if (role === "manager") Object.assign(t, { ask: `Approve: ${opt.t.toLowerCase()}`, detail: `${opt.effect} Cost ${opt.cost}.`, due: `Sent ${d.at}`, cta: "Review" });
      else Object.assign(t, { state: "waiting", note: `With the manager since ${d.at}`, cta: "Open" });
    } else if (d) {
      Object.assign(t, { state: "done", note: `${opt?.t ?? "Done"} · ${d.approvedAt ?? d.at}`, cta: "Open" });
    }
    tasks.push(t);
  }
  return tasks.sort((a, b) => STATE_RANK[a.state] - STATE_RANK[b.state] || SEV_RANK[a.status] - SEV_RANK[b.status]);
}

function Today({ role, world, goInbox, onOpen }: { role: Persona; world: World; goInbox: () => void; onOpen: (po: string) => void }) {
  const color = useStatusColor();
  if (role !== "merch" && role !== "manager") return null;
  const tasks = todayTasks(role, world, goInbox, onOpen);
  const done = tasks.filter((t) => t.state === "done").length;
  const open = tasks.filter((t) => t.state === "todo").length;
  return (
    <section aria-labelledby="today-h" className="cc-edge border hair-dark bg-coal">
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b hair-dark px-4 py-3">
        <div className="flex items-baseline gap-3">
          <h2 id="today-h" className="display text-[1.55rem] leading-none">
            {open ? (
              <>
                {open} {open === 1 ? "thing needs" : "things need"} you <em className="text-amber">today</em>
              </>
            ) : (
              <>You're clear for now</>
            )}
          </h2>
          <span className="mono hidden !text-[11px] text-ivory/55 sm:inline">Most urgent first</span>
        </div>
        <div className="flex items-center gap-3">
          <span className="mono !text-[11px] text-ivory/60">
            {done} of {tasks.length} done
          </span>
          <span aria-hidden className="h-[4px] w-28 bg-ivory/10">
            <motion.i className="block h-full" style={{ background: color("ok") }} initial={false} animate={{ width: `${tasks.length ? (done / tasks.length) * 100 : 100}%` }} transition={{ duration: 0.6, ease: [0.6, 0, 0.2, 1] }} />
          </span>
        </div>
      </header>
      <ol>
        <AnimatePresence initial={false}>
          {tasks.map((t, i) => {
            const quiet = t.state !== "todo";
            return (
              <motion.li key={t.key} layout transition={{ type: "spring", stiffness: 260, damping: 30 }} className="border-b hair-dark last:border-b-0">
                <button
                  onClick={t.go}
                  className={`group grid w-full grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-4 py-3 text-left transition-colors hover:bg-ivory/[0.04] md:grid-cols-[2rem_minmax(0,1fr)_11rem_6.5rem] ${quiet ? "opacity-60" : ""}`}
                >
                  <span className="relative flex h-6 w-6 items-center justify-center self-start border md:self-center" style={{ borderColor: t.state === "done" ? color("ok") : color(t.status) }}>
                    {t.state === "done" ? (
                      <svg aria-hidden width="12" height="12" viewBox="0 0 12 12" fill="none" stroke={color("ok")} strokeWidth="1.8">
                        <path d="M2 6.5l2.6 2.5L10 3.5" />
                      </svg>
                    ) : (
                      <span className="font-mono text-[11px]" style={{ color: color(t.status) }}>
                        {String(i + 1).padStart(2, "0")}
                      </span>
                    )}
                    {t.state === "todo" && i === 0 && <i aria-hidden className="pulse-dot absolute -right-1 -top-1 h-2 w-2 rounded-full" style={{ background: color(t.status) }} />}
                  </span>
                  <span className="min-w-0">
                    <span className={`block text-[15px] leading-snug ${t.state === "done" ? "text-ivory/70 line-through decoration-ivory/30" : "text-ivory"}`}>
                      {t.ask}
                      <span className="ml-2 whitespace-nowrap font-mono text-[11px] text-ivory/55">{t.po}</span>
                    </span>
                    <span className="mt-0.5 block truncate text-[13px] text-ivory/60">{t.note ?? t.detail}</span>
                  </span>
                  <span className="mono hidden !text-[11px] md:block" style={{ color: quiet ? undefined : color(t.status) }}>
                    {t.state === "waiting" ? "Waiting on manager" : t.state === "done" ? "Done" : t.due}
                  </span>
                  <span className={`mono flex items-center justify-end gap-2 !text-[11px] ${quiet ? "text-ivory/60" : "text-amber"}`}>
                    {t.cta} <CtaMark />
                  </span>
                </button>
              </motion.li>
            );
          })}
        </AnimatePresence>
      </ol>
    </section>
  );
}

/* -------------------------------- Overview -------------------------------- */
function Kpi({ label, value, sub, tone, i }: { label: string; value: string; sub: string; tone?: Status; i: number }) {
  const color = useStatusColor();
  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 + i * 0.07 }} className="cc-edge border hair-dark bg-coal p-4">
      <p className="mono text-ivory/60">{label}</p>
      <p className="display mt-2 text-[2.6rem] leading-none" style={{ color: tone ? color(tone) : undefined }}>
        {value}
      </p>
      <p className="mt-1.5 text-[13px] text-ivory/60">{sub}</p>
    </motion.div>
  );
}

function Overview({ role, scope, world, orders, sel, onOpen, goInbox }: { role: Persona; scope: Scope; world: World; orders: Order[]; sel?: string; onOpen: (id: string) => void; goInbox: () => void }) {
  const risk = orders.filter((o) => o.status === "risk").length;
  const watch = orders.filter((o) => o.status === "warn").length;
  const late = orders.filter((o) => o.slip).length;
  const label = role === "buyer" ? BUYER_SCOPE : role === "supervisor" ? SUPERVISOR_SCOPE : "All factories";

  if (role === "buyer") {
    const next = scope.shipments[0];
    return (
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Kpi i={0} label="Your orders in flight" value={String(orders.length)} sub={label} />
          <Kpi i={1} label="Updates for you" value={String(scope.updates.length)} sub="Approved changes only" tone={scope.updates.length ? "warn" : undefined} />
          <Kpi i={2} label="Next ex-factory" value={next ? next.exf.replace(/^\w+ /, "") : "None"} sub={next ? `${next.po} · ${next.exf.slice(0, 3)}` : "No dates yet"} />
          <Kpi i={3} label="Next departure" value={next ? next.etd.replace(/^\w+ /, "") : "None"} sub={next ? `${next.po} · ${next.route}` : "No bookings yet"} />
        </div>
        <div className="grid gap-3 lg:grid-cols-12">
          <div className="lg:col-span-7"><OrdersPanel orders={orders} selected={sel} onSelect={onOpen} compact /></div>
          <div className="lg:col-span-5"><UpdatesPanel updates={scope.updates} /></div>
          <div className="lg:col-span-12"><ShipmentsPanel shipments={scope.shipments} /></div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <Today role={role} world={world} goInbox={goInbox} onOpen={onOpen} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi i={0} label="Orders in flight" value={String(orders.length)} sub={label} />
        <Kpi i={1} label="At risk" value={String(risk)} sub={`Watch ${watch}`} tone={risk ? "risk" : "ok"} />
        <Kpi i={2} label="Projected late" value={String(late)} sub="Estimated · ex-factory after promise" tone={late ? "warn" : "ok"} />
        <Kpi i={3} label="Open exceptions" value={String(scope.exceptions.length)} sub="Need a decision" tone={scope.exceptions.length ? "warn" : "ok"} />
      </div>
      {role === "supervisor" ? (
        <div className="grid gap-3 lg:grid-cols-12">
          <div className="lg:col-span-7"><OrdersPanel orders={orders} selected={sel} onSelect={onOpen} compact /></div>
          <div className="lg:col-span-5"><ProductionPanel lines={scope.lines} /></div>
          <div className="lg:col-span-4"><ExceptionsPanel exceptions={scope.exceptions} onOpen={onOpen} /></div>
          <div className="lg:col-span-4"><MaterialsPanel materials={scope.materials} /></div>
          <div className="lg:col-span-4"><ChangesPanel changes={scope.changes} /></div>
        </div>
      ) : (
        <div className="grid gap-3 lg:grid-cols-12">
          <div className="lg:col-span-7"><OrdersPanel orders={orders} selected={sel} onSelect={onOpen} compact /></div>
          <div className="min-h-[340px] lg:col-span-5"><NetworkPanel interactive orders={scope.orders} /></div>
          <div className="lg:col-span-4"><ExceptionsPanel exceptions={scope.exceptions} onOpen={onOpen} /></div>
          <div className="lg:col-span-4"><ProductionPanel lines={scope.lines} /></div>
          <div className="lg:col-span-4"><MaterialsPanel materials={scope.materials} /></div>
          <div className="lg:col-span-6"><ShipmentsPanel shipments={scope.shipments} /></div>
          <div className="lg:col-span-6"><ChangesPanel changes={scope.changes} /></div>
        </div>
      )}
    </div>
  );
}

function UpdatesPanel({ updates }: { updates: Scope["updates"] }) {
  return (
    <Panel title="Updates for you" kicker="Shared after approval">
      {updates.length === 0 ? (
        <p className="text-[13px] leading-relaxed text-ivory/65">No changes to report. Approved updates on your orders appear here, with the time they were shared.</p>
      ) : (
        <div className="space-y-3">
          {updates.map((u) => (
            <div key={u.po} className="border-l-2 border-amber pl-3">
              <p className="mono !text-[11px] text-ivory/60">
                {u.po} · shared {u.t}
              </p>
              <p className="mt-1 text-[14px] leading-snug text-ivory/90">{u.text}</p>
            </div>
          ))}
        </div>
      )}
    </Panel>
  );
}

/* --------------------------------- Orders --------------------------------- */
function OrdersView({ role, scope, orders, current, setSel, world, h }: { role: Persona; scope: Scope; orders: Order[]; current?: Order; setSel: (id: string) => void; world: World; h: Handlers }) {
  const color = useStatusColor();
  if (!current) return <p className="mono p-6 text-ivory/60">No orders in this view.</p>;
  const reasons = REASONS[current.id];
  const opts = OPTIONS[current.id];
  const d = world.decisions[current.id];
  const shared = scope.updates.find((u) => u.po === current.id);
  const buyer = role === "buyer";
  const fabricPending = current.id === PO.id && !world.confirmed.m1;
  return (
    <div className="grid gap-3 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <div className="min-h-[280px]">
        <OrdersPanel tools orders={orders} selected={current.id} onSelect={setSel} />
      </div>
      <AnimatePresence mode="wait">
        <motion.section key={current.id} initial={{ opacity: 0, x: 18 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }} className="border hair-dark bg-coal">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b hair-dark p-5">
            <div>
              <p className="mono text-ivory/60">
                {current.buyer} · {current.style}
              </p>
              <h2 className="display mt-1 whitespace-nowrap text-[2.8rem] leading-none">{current.id}</h2>
              <p className="mt-2 text-[14px] text-ivory/70">
                {fmt(current.qty)} pcs · {current.factory} · ex-factory {current.exf}
              </p>
            </div>
            <div className="text-right">
              {!buyer && <Chip s={current.status} />}
              {current.slip ? (
                <>
                  <p className="display mt-1 text-[3.2rem] leading-none" style={{ color: color(current.status) }}>
                    +{current.slip} days
                  </p>
                  <p className="mono text-ivory/60">Projected slip · Estimated</p>
                </>
              ) : current.proj ? (
                <>
                  <p className="display mt-1 text-[2.4rem] leading-none" style={{ color: color(current.status) }}>
                    {current.proj}
                  </p>
                  <p className="mono text-ivory/60">Ex-factory · Estimated</p>
                </>
              ) : (
                <p className="mono mt-2 text-ivory/60">{current.status === "ok" ? "On plan" : "Being watched"}</p>
              )}
            </div>
          </div>

          {/* four stage bars, never one average (invariant 1) */}
          <div className="grid grid-cols-2 gap-x-6 gap-y-3 border-b hair-dark p-5 sm:grid-cols-4">
            {STAGES.map((s, i) => (
              <div key={s}>
                <div className="flex items-baseline justify-between">
                  <span className="mono !text-[11px] text-ivory/65">{s}</span>
                  <span className="font-mono text-[12px] text-ivory/85">{current.stages[i]}%</span>
                </div>
                <div className="mt-1.5 h-[6px] bg-ivory/10">
                  <motion.i initial={{ width: 0 }} animate={{ width: `${current.stages[i]}%` }} transition={{ duration: 0.8, delay: 0.1 + i * 0.08 }} className="block h-full" style={{ background: current.stages[i] >= 100 ? "color-mix(in oklab, var(--color-ivory) 55%, transparent)" : color(current.status) }} />
                </div>
              </div>
            ))}
          </div>

          {buyer ? (
            <div className="p-5">
              <p className="mono text-amber">Shared with you</p>
              <p className="mt-3 text-[15px] leading-relaxed text-ivory/85">{shared ? shared.text : `No changes to report. Ex-factory ${current.exf}.`}</p>
              {shared && <p className="mono mt-2 !text-[11px] text-ivory/60">Shared {shared.t} · approved by the factory</p>}
              <p className="mt-4 text-[12px] text-ivory/55">You see approved updates for your own orders. Internal notes and costs stay with the factory.</p>
            </div>
          ) : (
            <div className="grid gap-0 md:grid-cols-2">
              <div className="border-b hair-dark p-5 md:border-b-0 md:border-r">
                <p className="mono text-amber">Why</p>
                <ol className="mt-3 space-y-3">
                  {(fabricPending ? reasons?.slice(2) : reasons)?.map((r, i) => (
                    <motion.li key={r.text} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.1 + i * 0.12 }} className="flex gap-3 text-[14px] leading-snug text-ivory/85">
                      <span className="mono mt-0.5 text-ivory/55">{String(i + 1).padStart(2, "0")}</span>
                      <span>
                        {r.text}
                        <span className="mono mt-1 block !text-[10.5px] normal-case tracking-normal text-ivory/55">{r.src}</span>
                      </span>
                    </motion.li>
                  )) ?? <li className="text-[14px] text-ivory/75">{current.why}</li>}
                </ol>
                {fabricPending && <p className="mt-3 text-[13px] text-ivory/60">A new message about this order is waiting in the Inbox.</p>}
                {current.slip ? (
                  <div className="mt-4 border hair-dark p-3">
                    <p className="mono !text-[11px] text-ivory/60">Projection · Estimated</p>
                    <p className="mt-1 text-[14px] text-ivory/90">
                      Ex-factory {current.proj}, +{current.slip} days. Misses the {PO.cutoff} cargo cut-off; the next vessel sails {PO.nextEtd}.
                    </p>
                    <p className="mt-1 text-[12px] text-ivory/60">{PO.assumes}</p>
                  </div>
                ) : null}
              </div>
              <div className="p-5">
                <p className="mono text-amber">Mitigation options</p>
                {opts ? (
                  <DecisionBox po={current.id} role={role} scope={scope} d={d} h={h} />
                ) : (
                  <p className="mt-3 text-[14px] leading-relaxed text-ivory/70">No action needed. Meridian watches pace, materials and dates, and raises this order if anything moves.</p>
                )}
              </div>
            </div>
          )}
        </motion.section>
      </AnimatePresence>
    </div>
  );
}

/* One place for the action states: options → pending approval → approved → executed. */
function DecisionBox({ po, role, scope, d, h, compact }: { po: string; role: Persona; scope: Scope; d?: Decision; h: Handlers; compact?: boolean }) {
  const color = useStatusColor();
  const set = OPTIONS[po];
  const startPick = Math.max(0, set.list.findIndex((o) => o.id === d?.option));
  const [pick, setPick] = useState(startPick);
  useEffect(() => setPick(startPick), [po, startPick]);
  const chosen: Option = set.list[pick];
  const opt = optionOf(po, d);

  if (d && (d.state === "approved" || d.state === "executed") && opt) {
    return (
      <div className="mt-3 space-y-2">
        <div className="border border-ok/60 bg-ok/10 p-3">
          <p className="mono text-ok">{d.state === "executed" ? "✓ Executed (simulated)" : "Approved · executing"}</p>
          <p className="mt-1 text-[14px] text-ivory/90">{opt.t}</p>
          <p className="mono mt-1 !text-[11px] normal-case tracking-normal text-ivory/60">
            {set.approval ? `Requested by ${d.by} ${d.at} · approved by ${d.approvedBy} ${d.approvedAt}` : `Done by ${d.by} ${d.at}`}
          </p>
        </div>
        {d.state === "executed" && (
          <ul className="space-y-1.5">
            {opt.done.map((t, i) => (
              <motion.li key={t} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.1 + i * 0.15 }} className="flex gap-2 text-[13px] text-ivory/80">
                <span className="text-ok">✓</span>
                {t}
              </motion.li>
            ))}
          </ul>
        )}
        <p className="text-[12px] text-ivory/55">Effect, Estimated: {opt.effect}</p>
      </div>
    );
  }

  const pending = d?.state === "pending_approval";
  return (
    <div className="mt-3 space-y-2">
      {pending && opt && (
        <p className="border border-amber/60 bg-amber/10 p-2.5 text-[13px] text-ivory/90">
          {d.by} asked for approval at {d.at}: <b className="font-medium">{opt.t}</b>
        </p>
      )}
      <div className="space-y-2" role="radiogroup" aria-label={`Options for ${po}`}>
        {set.list.map((o, i) => (
          <button
            key={o.id}
            role="radio"
            aria-checked={pick === i}
            disabled={!scope.canAct || (pending && role !== "manager")}
            onClick={() => setPick(i)}
            className={`block w-full border p-3 text-left transition-colors ${pick === i ? "border-amber bg-amber/10" : "hair-dark hover:bg-ivory/[0.04]"}`}
          >
            <span className="flex items-center justify-between gap-3 text-[14px]">
              {o.t}
              <span className="mono whitespace-nowrap !text-[10.5px]" style={{ color: color(o.meets === "yes" ? "ok" : o.meets === "part" ? "warn" : "risk") }}>
                {o.meets === "yes" ? "Meets the date" : o.meets === "part" ? "Partly on time" : "Late"}
              </span>
            </span>
            {!compact && <span className="mt-1 block text-[12.5px] leading-snug text-ivory/70">{o.detail}</span>}
            <span className="mono mt-1.5 block !text-[11px] normal-case tracking-normal text-ivory/60">
              {scope.showCosts ? `${o.cost} · ` : ""}
              {o.effect}
            </span>
          </button>
        ))}
      </div>
      {role === "manager" && (
        <button onClick={() => h.approve(po, chosen.id)} className="group mono mt-1 flex w-full items-center justify-between bg-ivory px-4 py-3 text-ink transition-colors hover:bg-amber">
          {set.approval ? `Approve: ${chosen.t}` : `Do it: ${chosen.t}`} <CtaMark />
        </button>
      )}
      {role === "merch" && !pending && (
        <button onClick={() => (set.approval ? h.request(po, chosen.id) : h.act(po, chosen.id))} className="group mono mt-1 flex w-full items-center justify-between bg-ivory px-4 py-3 text-ink transition-colors hover:bg-amber">
          {set.approval ? "Send to the manager for approval" : `Do it: ${chosen.t}`} <CtaMark />
        </button>
      )}
      {role === "merch" && pending && (
        <button onClick={() => h.viewAs("manager")} className="group mono mt-1 flex w-full items-center justify-between border border-amber px-4 py-3 text-amber transition-colors hover:bg-amber hover:text-ink">
          Waiting for the manager · view as Manager <CtaMark />
        </button>
      )}
      {role === "supervisor" && <p className="text-[13px] text-ivory/60">The merchandiser and the manager decide here. You see the result on the floor plan.</p>}
      <p className="text-[12px] text-ivory/55">Meridian prepares the options and computes each effect. A person approves.</p>
    </div>
  );
}

/* ---------------------------------- Inbox ---------------------------------- */
function Inbox({ messages, world, canConfirm, confirm, openOrder }: { messages: Message[]; world: World; canConfirm: boolean; confirm: (id: string) => void; openOrder: (po: string) => void }) {
  const theme = useContext(CCTheme);
  const [sel, setSel] = useState(messages[0]?.id ?? "");
  const [read, setRead] = useState<string[]>([]);
  const m = messages.find((x) => x.id === sel);
  if (!m) return <p className="mono p-6 text-ivory/60">No messages in this view.</p>;
  const confirmedAt = m.confirmedAt ?? world.confirmed[m.id];
  const open = !!confirmedAt || read.includes(m.id);
  const keyColor = theme === "light" ? "#e8902f" : "#8a4a10";
  return (
    <div className="grid gap-3 lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)]">
      <Panel title="Inbox" kicker="WhatsApp · email">
        <div className="-m-4">
          {messages.map((x) => {
            const done = x.confirmedAt ?? world.confirmed[x.id];
            return (
              <button key={x.id} onClick={() => setSel(x.id)} aria-current={sel === x.id ? "true" : undefined} className={`block w-full border-b hair-dark p-4 text-left transition-colors ${sel === x.id ? "bg-ivory/[0.07]" : "hover:bg-ivory/[0.03]"}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[14px]">{x.from}</span>
                  <span className="mono !text-[11px] text-ivory/60">{x.t}</span>
                </div>
                <p className="mt-1 line-clamp-1 text-[13px] text-ivory/65">{x.text}</p>
                <div className="mono mt-2 flex items-center gap-3 !text-[11px]">
                  <span className="text-ivory/55">
                    {x.via} · {x.ch}
                  </span>
                  {done ? <span className="text-ok">✓ Confirmed {done}</span> : <span className="text-amber">Proposal waiting</span>}
                </div>
              </button>
            );
          })}
        </div>
      </Panel>
      <Panel title="Message → proposal" kicker={m.po}>
        <div className="flex h-full flex-col gap-4">
          <div className="border hair-dark p-4">
            <p className="mono text-ivory/60">
              {m.from} · {m.via} · {m.t}
            </p>
            <p className="display mt-2 text-[2rem] leading-tight">“{m.text}”</p>
          </div>
          {!open ? (
            <button onClick={() => setRead((r) => [...r, m.id])} className="group mono flex items-center justify-between border border-amber px-4 py-3.5 text-amber transition-colors hover:bg-amber hover:text-ink">
              Read with Meridian <CtaMark />
            </button>
          ) : (
            <motion.div key={m.id} initial="h" animate="s" variants={{ s: { transition: { staggerChildren: 0.18 } } }} className="border border-ivory bg-ivory text-ink">
              <motion.div variants={{ h: { opacity: 0, y: 8 }, s: { opacity: 1, y: 0 } }} className="flex items-center justify-between border-b border-ink/15 px-4 py-2.5">
                <span className="mono">Proposal for {m.po}</span>
                <span className="mono text-ink/65">{confirmedAt ? `Confirmed ${confirmedAt}` : "Not confirmed"}</span>
              </motion.div>
              {m.fields.map(([k, v]) => (
                <motion.div key={k} variants={{ h: { opacity: 0, x: -14 }, s: { opacity: 1, x: 0 } }} className="flex items-center justify-between gap-4 border-b border-ink/15 px-4 py-3 last:border-0">
                  <span className="mono" style={{ color: keyColor }}>
                    {k}
                  </span>
                  <span className="display text-right text-[1.4rem]">{v}</span>
                </motion.div>
              ))}
              {m.id === "m1" && (
                <motion.p variants={{ h: { opacity: 0 }, s: { opacity: 1 } }} className="mono px-4 pb-3 !text-[11px] normal-case tracking-normal text-ink/65">
                  “Thursday” read as {PO.etaNow}, the next Thursday after the message. Matched from 3 open orders with {PO.supplier}.
                </motion.p>
              )}
            </motion.div>
          )}
          {open && m.effect && !confirmedAt && <p className="text-[13px] leading-snug text-ivory/75">{m.effect}</p>}
          {open && !confirmedAt && canConfirm && (
            <button onClick={() => confirm(m.id)} className="group mono flex items-center justify-between bg-amber px-4 py-3.5 text-ink transition-colors hover:bg-ember">
              Confirm and update {m.po} <CtaMark />
            </button>
          )}
          {confirmedAt && (
            <button onClick={() => openOrder(m.po)} className="group mono flex items-center justify-between border hair-dark px-4 py-3.5 text-ivory/80 transition-colors hover:bg-ivory hover:text-ink">
              ✓ Confirmed {confirmedAt} · open {m.po} <CtaMark />
            </button>
          )}
          <p className="mt-auto text-[12px] text-ivory/55">These fields are a proposal. Nothing changes until a person confirms them.</p>
        </div>
      </Panel>
    </div>
  );
}

/* ------------------------------- Exceptions ------------------------------- */
function Exceptions({ role, scope, h, openOrder }: { role: Persona; scope: Scope; h: Handlers; openOrder: (po: string) => void }) {
  const color = useStatusColor();
  if (scope.exceptions.length === 0) return <p className="display py-10 text-center text-[2rem] italic text-ivory/65">Nothing needs a decision right now.</p>;
  return (
    <div className="mx-auto grid max-w-[1040px] gap-3">
      {scope.exceptions.map((e: Exception & { decision?: Decision }) => (
        <motion.section layout key={e.id} className="border hair-dark bg-coal" style={{ borderLeft: `3px solid ${color(e.status)}` }}>
          <div className="flex flex-wrap items-start justify-between gap-3 p-5">
            <div>
              <div className="flex items-center gap-3">
                <button onClick={() => openOrder(e.po)} className="font-mono text-[13px] text-amber underline-offset-4 hover:underline">
                  {e.po}
                </button>
                <Chip s={e.status} small />
              </div>
              <h3 className="display mt-2 text-[2rem] leading-none">{e.title}</h3>
              <p className="mt-2 max-w-xl text-[14px] text-ivory/70">{e.detail}</p>
            </div>
            <p className="mono text-ivory/60">Owner · {e.owner}</p>
          </div>
          <div className="border-t hair-dark p-5">
            <DecisionBox po={e.po} role={role} scope={scope} d={e.decision} h={h} compact />
          </div>
        </motion.section>
      ))}
    </div>
  );
}
