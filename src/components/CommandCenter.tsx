import { ReactNode, useContext, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { EXCEPTIONS, MATERIALS, ORDERS, Status, Order } from "../data";
import { Mark } from "./Nav";
import { CCMode, CCTheme, Chip, ChangesPanel, ExceptionsPanel, MaterialsPanel, NetworkPanel, OrdersPanel, Panel, ProductionPanel, ShipmentsPanel, fmt, useStatusColor } from "./panels";

type View = "overview" | "orders" | "network" | "inbox" | "exceptions";

const NAV: { id: View; label: string; icon: ReactNode }[] = [
  { id: "overview", label: "Overview", icon: <path d="M3 3h7v7H3zM14 3h7v4h-7zM14 11h7v10h-7zM3 14h7v7H3z" /> },
  { id: "orders", label: "Orders", icon: <path d="M4 5h16M4 10h16M4 15h10M4 20h6" /> },
  { id: "network", label: "Network", icon: <path d="M5 6a2 2 0 100 .01M19 6a2 2 0 100 .01M12 18a2 2 0 100 .01M6.5 7.5l4.5 9M17.5 7.5l-4.5 9M7 6h10" /> },
  { id: "inbox", label: "Inbox", icon: <path d="M3 13l3-8h12l3 8v6H3zM3 13h6l1 3h4l1-3h6" /> },
  { id: "exceptions", label: "Exceptions", icon: <path d="M12 3l10 18H2zM12 10v5M12 18v.5" /> },
];

const ROLES = [
  { id: "manager", name: "Manager", q: "Where is the business exposed?" },
  { id: "merch", name: "Merchandiser", q: "What is waiting on me?" },
  { id: "supervisor", name: "Supervisor", q: "What needs attention on the floor?" },
  { id: "buyer", name: "Buyer", q: "Will my order arrive when promised?" },
];

const WHY: Record<string, string[]> = {
  "PO-2048": ["Supplier ETA moved Mon 12 → Wed 14 (message from Rashid, 09:41)", "Shell fabric short by 3,200 m against requirement", "Line 7 cutting stops Monday; output already at 74% of plan", "Ship date projected 14 Mar → 18 Mar · +4 days"],
  "PO-2051": ["Buyer fit comment received 26 h ago, no reply sent", "Sewing start is gated on approval across 3 lines", "If approved today, no delay to 18 Mar ETD"],
  "PO-2066": ["Contracted laundry has a 2-day capacity gap in week 12", "Denim 12oz arrives Mon 17, 1,100 m still outstanding", "Buffer to ex-factory is 3 days"],
  "PO-2057": ["Packing ahead of plan", "Inspection booked 19 Mar"],
  "PO-2060": ["Cutting complete for 8 of 9 sizes", "Shares Unit 3 with PO-2048 — overtime for recovery may squeeze it"],
  "PO-2063": ["Cutting begins Monday", "All trims received"],
};

const ACTIONS: Record<string, { t: string; sub: string }[]> = {
  "PO-2048": [
    { t: "Air-freight 40% of order", sub: "$18,400 · recovers 3 days · ship 15 Mar" },
    { t: "Split shipment, two vessels", sub: "$4,100 · recovers 1 day · ship 17 Mar" },
    { t: "Ask buyer to move ex-factory", sub: "No cost · needs Northgate’s agreement" },
  ],
  "PO-2051": [
    { t: "Send drafted reply to Halden & Co", sub: "Confirms fit change in sample 3 · draft ready" },
    { t: "Call buyer’s QA lead", sub: "Faster, but outside the thread" },
  ],
  "PO-2066": [
    { t: "Move 2 days of wash to Narayanganj", sub: "+$900 · closes capacity gap" },
    { t: "Accept 2-day slip, notify buyer", sub: "No cost · ex-factory 07 Apr" },
  ],
};

const STAGES = ["Fabric", "Cutting", "Sewing", "Finishing", "Packing", "Shipped"];

export default function CommandCenter({ onExit }: { onExit: () => void }) {
  const [view, setView] = useState<View>("overview");
  const [role, setRole] = useState("manager");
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
      /* storage unavailable — theme still works for this session */
    }
  }, [theme]);
  const [sel, setSel] = useState("PO-2048");
  const [approved, setApproved] = useState<Record<string, string>>({});
  const [resolved, setResolved] = useState<Record<string, string>>({});
  const [added, setAdded] = useState<string[]>([]);
  const [toast, setToast] = useState<string | null>(null);

  const flash = (t: string) => {
    setToast(t);
    window.setTimeout(() => setToast(null), 2600);
  };

  const orders = useMemo(() => {
    let list: Order[] = ORDERS.map((o) => {
      if (o.id === "PO-2048" && approved["PO-2048"]) return { ...o, status: "warn" as Status, risk: 54 };
      if (approved[o.id] && o.id !== "PO-2048") return { ...o, status: "ok" as Status, risk: Math.max(12, o.risk - 28) };
      return o;
    });
    if (role === "buyer") list = list.filter((o) => o.buyer === "Northgate Apparel");
    if (role === "supervisor") list = list.filter((o) => o.factory.startsWith("Dhaka"));
    return list;
  }, [role, approved]);

  const current = orders.find((o) => o.id === sel) ?? orders[0];
  const open = EXCEPTIONS.filter((e) => !resolved[e.id]).length;
  const atRisk = 17 - Object.keys(approved).length;
  const R = ROLES.find((r) => r.id === role)!;

  const openOrder = (po: string) => {
    setSel(po);
    setView("orders");
  };

  return (
    <CCTheme.Provider value={theme}>
    <div data-cc={theme} className="grain fixed inset-0 z-[100] flex flex-col bg-ink text-ivory lg:flex-row">
      {/* material atmosphere — same texture/depth language as the story, scoped to this subtree */}
      <div aria-hidden className="cc-atmosphere pointer-events-none absolute inset-0 z-0 opacity-70" />

      {/* rail */}
      <aside className="relative z-10 hidden w-[208px] shrink-0 flex-col border-r hair-dark bg-[color:var(--cc-rail)] lg:flex">
        <div className="flex items-center gap-2.5 px-5 py-5">
          <Mark />
          <span className="mono !text-[11px] tracking-[0.28em]">Meridian</span>
        </div>
        <nav className="mt-4 flex flex-col">
          {NAV.map((n) => (
            <button key={n.id} onClick={() => setView(n.id)} className={`relative flex items-center gap-3 px-5 py-3 text-left text-[13px] transition-colors ${view === n.id ? "bg-ivory/[0.06] text-ivory" : "text-ivory/50 hover:text-ivory"}`}>
              {view === n.id && <motion.span layoutId="rail-mark" className="absolute inset-y-0 left-0 w-[2px] bg-amber" />}
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square">
                {n.icon}
              </svg>
              {n.label}
              {n.id === "exceptions" && open > 0 && <span className="mono ml-auto !text-[10px] text-risk">{open}</span>}
            </button>
          ))}
        </nav>
        <div className="mono mt-auto border-t hair-dark p-5 !text-[9.5px] leading-relaxed text-ivory/40">
          <p className="flex items-center gap-2 text-ivory/60">
            <i className="h-1.5 w-1.5 rounded-full bg-ok pulse-dot" /> Live · illustrative data
          </p>
          <div className="mt-3 flex items-center justify-between">
            <span className="text-ivory/35">Appearance</span>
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
              <p className="mono text-ivory/40">Tue 11 Mar · 09:41 · Dhaka</p>
              <p className="display text-[1.5rem] leading-none md:text-[1.9rem]">
                {NAV.find((n) => n.id === view)!.label}
                <span className="ml-3 hidden text-[1rem] italic text-ivory/45 md:inline">“{R.q}”</span>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className="mono flex border hair-dark">
              {ROLES.map((r) => (
                <button key={r.id} onClick={() => setRole(r.id)} className={`px-2.5 py-1.5 !text-[9.5px] transition-colors md:px-3 ${role === r.id ? "bg-ivory text-ink" : "text-ivory/55 hover:text-ivory"}`}>
                  {r.name}
                </button>
              ))}
            </div>
            <ThemeToggle theme={theme} onChange={setTheme} />
            <button onClick={onExit} className="mono border hair-dark px-3 py-1.5 !text-[9.5px] text-ivory/70 hover:bg-ivory hover:text-ink lg:hidden">
              Story
            </button>
          </div>
        </header>

        <main className="thin-scroll relative min-h-0 flex-1 overflow-y-auto p-3 md:p-5">
          {/* one deliberate transition signature for every nav switch, instead of a
              generic fade-slide on each: a brief accent sweep across the top edge */}
          <motion.span
            key={view}
            aria-hidden
            className="pointer-events-none absolute inset-x-0 top-0 z-10 h-[2px] origin-left bg-amber"
            initial={{ scaleX: 0, opacity: 1 }}
            animate={{ scaleX: 1, opacity: [1, 1, 0] }}
            transition={{ duration: 0.6, times: [0, 0.6, 1], ease: [0.6, 0, 0.2, 1] }}
          />
          <AnimatePresence mode="wait">
            <motion.div key={view} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.22 }}>
              {view === "overview" && <Overview orders={orders} role={role} sel={current?.id} onOpen={openOrder} open={open} atRisk={atRisk} />}
              {view === "orders" && <OrdersView orders={orders} current={current} sel={current?.id} setSel={setSel} approved={approved} approve={(id, t) => { setApproved((a) => ({ ...a, [id]: t })); flash(`${id} · approved · executing`); }} />}
              {view === "network" && (
                <div className="grid gap-3 lg:grid-cols-12 lg:[grid-auto-rows:minmax(320px,auto)]">
                  <div className="lg:col-span-7 lg:row-span-1 min-h-[340px]"><NetworkPanel interactive /></div>
                  <div className="lg:col-span-5"><ProductionPanel /></div>
                  <div className="lg:col-span-6"><MaterialsPanel /></div>
                  <div className="lg:col-span-6"><ShipmentsPanel /></div>
                </div>
              )}
              {view === "inbox" && <Inbox added={added} add={(id) => { setAdded((a) => [...a, id]); flash("Event created · linked to order"); }} />}
              {view === "exceptions" && <Exceptions resolved={resolved} resolve={(id, t) => { setResolved((r) => ({ ...r, [id]: t })); flash("Approved · action recorded"); }} openOrder={openOrder} />}
            </motion.div>
          </AnimatePresence>
        </main>

        {/* mobile tab bar */}
        <nav className="grid grid-cols-5 border-t hair-dark bg-[color:var(--cc-rail)] lg:hidden">
          {NAV.map((n) => (
            <button key={n.id} onClick={() => setView(n.id)} className={`flex flex-col items-center gap-1 py-2.5 ${view === n.id ? "text-amber" : "text-ivory/50"}`}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square">
                {n.icon}
              </svg>
              <span className="mono !text-[8.5px]">{n.label}</span>
            </button>
          ))}
        </nav>
      </div>

      <AnimatePresence>
        {toast && (
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mono fixed bottom-20 left-1/2 z-[120] -translate-x-1/2 border border-amber bg-ink px-4 py-3 text-amber lg:bottom-8">
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
    </CCTheme.Provider>
  );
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
          title={t === "dark" ? "Dark" : "Light"}
          className={`flex items-center justify-center px-2.5 py-1.5 transition-colors ${theme === t ? "bg-ivory text-ink" : "text-ivory/55 hover:text-ivory"}`}
        >
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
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

/* A small diamond tick — the same shape vocabulary as the buyer nodes in the
   Network panel and the stage-line markers — used as a CTA's hover/focus
   affordance instead of a reflexive arrow glyph. Quiet by default, confirms
   on hover/focus the way the brand's other marks already do. */
function CtaMark() {
  return (
    <span
      aria-hidden
      className="inline-block h-[7px] w-[7px] shrink-0 rotate-45 scale-75 border border-current opacity-0 transition-all duration-300 group-hover:scale-100 group-hover:opacity-100 group-focus-visible:scale-100 group-focus-visible:opacity-100"
    />
  );
}

/* -------------------------------- Overview -------------------------------- */
function Kpi({ label, value, sub, tone, i }: { label: string; value: string; sub: string; tone?: Status; i: number }) {
  const color = useStatusColor();
  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 + i * 0.07 }} className="cc-edge border hair-dark bg-coal p-4">
      <p className="mono text-ivory/45">{label}</p>
      <p className="display mt-2 text-[2.6rem] leading-none" style={{ color: tone ? color(tone) : undefined }}>
        {value}
      </p>
      <p className="mt-1.5 text-xs text-ivory/45">{sub}</p>
    </motion.div>
  );
}

function Overview({ orders, role, sel, onOpen, open, atRisk }: { orders: Order[]; role: string; sel?: string; onOpen: (id: string) => void; open: number; atRisk: number }) {
  const scope = role === "buyer" ? "Northgate Apparel" : role === "supervisor" ? "Dhaka · Unit 3" : "All factories";
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi i={0} label="Orders in flight" value={role === "manager" || role === "merch" ? "214" : String(orders.length)} sub={scope} />
        <Kpi i={1} label="At risk" value={role === "manager" || role === "merch" ? String(atRisk) : String(orders.filter((o) => o.status === "risk").length)} sub="3 critical" tone="risk" />
        <Kpi i={2} label="On-time forecast" value={atRisk < 17 ? "92%" : "91%"} sub="Down from 94% last week" tone="warn" />
        <Kpi i={3} label="Open exceptions" value={String(open)} sub="Needs a decision" tone={open ? "warn" : "ok"} />
      </div>
      <div className="grid gap-3 lg:grid-cols-12">
        <div className="lg:col-span-7"><OrdersPanel orders={orders} selected={sel} onSelect={onOpen} compact /></div>
        <div className="min-h-[340px] lg:col-span-5"><NetworkPanel interactive /></div>
        <div className="lg:col-span-4"><ExceptionsPanel onOpen={onOpen} /></div>
        <div className="lg:col-span-4"><ProductionPanel /></div>
        <div className="lg:col-span-4"><MaterialsPanel /></div>
        <div className="lg:col-span-6"><ShipmentsPanel /></div>
        <div className="lg:col-span-6"><ChangesPanel /></div>
      </div>
    </div>
  );
}

/* --------------------------------- Orders --------------------------------- */
function OrdersView({ orders, current, sel, setSel, approved, approve }: { orders: Order[]; current?: Order; sel?: string; setSel: (id: string) => void; approved: Record<string, string>; approve: (id: string, t: string) => void }) {
  const color = useStatusColor();
  const [pick, setPick] = useState(0);
  if (!current) return <p className="mono p-6 text-ivory/50">No orders in this view.</p>;
  const stage = Math.min(5, Math.floor((current.progress / 100) * 6));
  const actions = ACTIONS[current.id];
  const done = approved[current.id];
  return (
    <div className="grid gap-3 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <div className="min-h-[280px]">
        <OrdersPanel orders={orders} selected={sel} onSelect={(id) => { setSel(id); setPick(0); }} />
      </div>
      <AnimatePresence mode="wait">
        <motion.section key={current.id} initial={{ opacity: 0, x: 18 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }} className="border hair-dark bg-coal">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b hair-dark p-5">
            <div>
              <p className="mono text-ivory/45">
                {current.buyer} · {current.style}
              </p>
              <h2 className="display mt-1 text-[2.8rem] leading-none">{current.id}</h2>
              <p className="mt-2 text-sm text-ivory/60">
                {fmt(current.qty)} pieces · {current.factory} · due {current.due}
              </p>
            </div>
            <div className="text-right">
              <Chip s={current.status} />
              <p className="display mt-1 text-[3.4rem] leading-none" style={{ color: color(current.status) }}>
                {current.risk}
              </p>
              <p className="mono text-ivory/40">risk score</p>
            </div>
          </div>

          {/* stage line */}
          <div className="border-b hair-dark p-5">
            <div className="relative flex justify-between">
              <span className="absolute left-0 right-0 top-[5px] h-px bg-ivory/15" />
              <span className="absolute left-0 top-[5px] h-px bg-amber" style={{ width: `${(stage / 5) * 100}%` }} />
              {STAGES.map((s, i) => (
                <div key={s} className="relative flex flex-col items-center gap-2">
                  <span className="h-[11px] w-[11px] rotate-45 border" style={{ borderColor: i <= stage ? "#e07a2b" : "color-mix(in oklab, var(--color-ivory) 30%, transparent)", background: i < stage ? "#e07a2b" : "var(--color-coal)" }} />
                  <span className={`mono !text-[9px] ${i === stage ? "text-amber" : "text-ivory/40"}`}>{s}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="grid gap-0 md:grid-cols-2">
            <div className="border-b hair-dark p-5 md:border-b-0 md:border-r">
              <p className="mono text-amber">Why</p>
              <ol className="mt-3 space-y-3">
                {(WHY[current.id] ?? [current.why]).map((w, i) => (
                  <motion.li key={w} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.1 + i * 0.12 }} className="flex gap-3 text-[13px] leading-snug text-ivory/75">
                    <span className="mono mt-0.5 text-ivory/35">{String(i + 1).padStart(2, "0")}</span>
                    {w}
                  </motion.li>
                ))}
              </ol>
              {current.id === "PO-2048" && (
                <div className="mt-4 border-t hair-dark pt-3">
                  <p className="mono text-ivory/40">Materials on this order</p>
                  {MATERIALS.filter((m) => m.order === "PO-2048").map((m) => (
                    <p key={m.name} className="mt-1.5 flex justify-between text-xs">
                      <span className="text-ivory/65">{m.name}</span>
                      <span style={{ color: color(m.status) }}>{m.note}</span>
                    </p>
                  ))}
                </div>
              )}
            </div>
            <div className="p-5">
              <p className="mono text-amber">Next step</p>
              {actions ? (
                <div className="mt-3 space-y-2">
                  {actions.map((a, i) => (
                    <button key={a.t} disabled={!!done} onClick={() => setPick(i)} className={`block w-full border p-3 text-left transition-colors ${pick === i ? "border-amber bg-amber/10" : "hair-dark hover:bg-ivory/[0.04]"}`}>
                      <span className="flex items-center justify-between text-[13px]">
                        {a.t}
                        {i === 0 && <span className="mono !text-[8.5px] text-amber">Recommended</span>}
                      </span>
                      <span className="mono mt-1 block !text-[9.5px] normal-case tracking-normal text-ivory/45">{a.sub}</span>
                    </button>
                  ))}
                  {done ? (
                    <div className="mono border border-ok/60 bg-ok/10 p-3 text-ok">✓ Approved · executing · {done}</div>
                  ) : (
                    <button onClick={() => approve(current.id, actions[pick].t)} className="group mono mt-1 flex w-full items-center justify-between bg-ivory px-4 py-3 text-ink transition-colors hover:bg-amber">
                      Approve action <CtaMark />
                    </button>
                  )}
                  <p className="text-[11px] text-ivory/35">Meridian prepares the options. A person approves.</p>
                </div>
              ) : (
                <p className="mt-3 text-sm text-ivory/55">No action needed. Meridian is watching pace, materials and dates, and will raise this if anything moves.</p>
              )}
            </div>
          </div>
        </motion.section>
      </AnimatePresence>
    </div>
  );
}

/* ---------------------------------- Inbox ---------------------------------- */
const INBOX = [
  { id: "m1", from: "Rashid · Alba Fabrics", ch: "Supplier", t: "09:41", text: "The remaining fabric will arrive Wednesday.", po: "PO-2048", out: [["Material shortage", "Shell fabric · 3,200 m"], ["ETA change", "Mon 12 → Wed 14"], ["Shipment risk", "High · +4 days"]] },
  { id: "m2", from: "Imran · Pearl Laundry", ch: "Supplier", t: "11:08", text: "Our dryer is down. Back in two days, maybe three.", po: "PO-2066", out: [["Capacity loss", "Washing · dryer 2"], ["Delay", "2–3 days"], ["Schedule risk", "Medium · week 12"]] },
  { id: "m3", from: "Anika · Halden & Co", ch: "Buyer", t: "08:27", text: "Please confirm the fit change is in the next sample.", po: "PO-2051", out: [["Buyer request", "Fit change · sample 3"], ["Approval pending", "Waiting 26 h"], ["Sewing gate", "3 lines on hold Mon"]] },
  { id: "m4", from: "Karim · Kumo Trims", ch: "Supplier", t: "07:52", text: "Zippers dispatched today, truck reaches Gazipur tomorrow morning.", po: "PO-2063", out: [["Trims in transit", "YKK 5C · full qty"], ["Arrival", "Tomorrow AM"], ["Schedule risk", "None · cutting Monday"]] },
];

function Inbox({ added, add }: { added: string[]; add: (id: string) => void }) {
  const theme = useContext(CCTheme);
  const [sel, setSel] = useState("m1");
  const [read, setRead] = useState<string[]>([]);
  const m = INBOX.find((x) => x.id === sel)!;
  const isRead = read.includes(sel);
  return (
    <div className="grid gap-3 lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)]">
      <Panel title="Inbox" kicker="Suppliers · buyers">
        <div className="-m-4">
          {INBOX.map((x) => (
            <button key={x.id} onClick={() => setSel(x.id)} className={`block w-full border-b hair-dark p-4 text-left transition-colors ${sel === x.id ? "bg-ivory/[0.07]" : "hover:bg-ivory/[0.03]"}`}>
              <div className="flex items-center justify-between">
                <span className="text-[13px]">{x.from}</span>
                <span className="mono !text-[9px] text-ivory/40">{x.t}</span>
              </div>
              <p className="mt-1 line-clamp-1 text-xs text-ivory/50">{x.text}</p>
              <div className="mono mt-2 flex items-center gap-3 !text-[9px]">
                <span className="text-ivory/35">{x.ch}</span>
                {added.includes(x.id) ? <span className="text-ok">✓ Event created</span> : read.includes(x.id) ? <span className="text-amber">Structured</span> : null}
              </div>
            </button>
          ))}
        </div>
      </Panel>
      <Panel title="Message → event" kicker={m.po}>
        <div className="flex h-full flex-col gap-4">
          <div className="border hair-dark p-4">
            <p className="mono text-ivory/40">
              {m.from} · {m.ch} · {m.t}
            </p>
            <p className="display mt-2 text-[1.8rem] leading-tight">“{m.text}”</p>
          </div>
          {!isRead ? (
            <button onClick={() => setRead((r) => [...r, sel])} className="group mono flex items-center justify-between border border-amber px-4 py-3.5 text-amber transition-colors hover:bg-amber hover:text-ink">
              Read with Meridian <CtaMark />
            </button>
          ) : (
            <motion.div key={sel} initial="h" animate="s" variants={{ s: { transition: { staggerChildren: 0.18 } } }} className="space-y-0 border border-ivory bg-ivory text-ink">
              <motion.div variants={{ h: { opacity: 0, y: 8 }, s: { opacity: 1, y: 0 } }} className="flex items-center justify-between border-b border-ink/15 px-4 py-2.5">
                <span className="mono">Matched to {m.po}</span>
                <span className="mono text-ink/50">Operational event</span>
              </motion.div>
              {m.out.map(([k, v], i) => (
                <motion.div key={k} variants={{ h: { opacity: 0, x: -14 }, s: { opacity: 1, x: 0 } }} className="flex items-center justify-between border-b border-ink/15 px-4 py-3 last:border-0">
                  <span className="mono" style={{ color: theme === "light" ? (i === 2 ? "#f2704f" : "#e8902f") : i === 2 ? "#c8321d" : "#a85a14" }}>{k}</span>
                  <span className="display text-[1.35rem]">{v}</span>
                </motion.div>
              ))}
            </motion.div>
          )}
          {isRead && (
            <button
              disabled={added.includes(sel)}
              onClick={() => add(sel)}
              className="group mono flex items-center justify-between bg-amber px-4 py-3.5 text-ink disabled:bg-ivory/10 disabled:text-ivory/50"
            >
              {added.includes(sel) ? "✓ Added to the order timeline" : "Add to order timeline"} {!added.includes(sel) && <CtaMark />}
            </button>
          )}
          <p className="mt-auto text-[11px] text-ivory/35">Extraction is a decision-model task; the summary above is generated from verified fields only.</p>
        </div>
      </Panel>
    </div>
  );
}

/* ------------------------------- Exceptions ------------------------------- */
function Exceptions({ resolved, resolve, openOrder }: { resolved: Record<string, string>; resolve: (id: string, t: string) => void; openOrder: (po: string) => void }) {
  const color = useStatusColor();
  const opts: Record<string, string[]> = {
    x1: ["Air-freight 40% · $18,400", "Split shipment · $4,100", "Ask buyer to move ex-factory"],
    x2: ["Send drafted reply", "Call buyer’s QA lead"],
    x3: ["Move wash to Narayanganj · +$900", "Accept 2-day slip, notify buyer"],
  };
  const [pick, setPick] = useState<Record<string, number>>({});
  return (
    <div className="mx-auto grid max-w-[980px] gap-3">
      {EXCEPTIONS.map((e) => {
        const r = resolved[e.id];
        const p = pick[e.id] ?? 0;
        return (
          <motion.section layout key={e.id} className="border hair-dark bg-coal" style={{ borderLeft: `3px solid ${r ? "#5f8a63" : color(e.status)}` }}>
            <div className="flex flex-wrap items-start justify-between gap-3 p-5">
              <div>
                <div className="flex items-center gap-3">
                  <button onClick={() => openOrder(e.po)} className="font-mono text-[12px] text-amber underline-offset-4 hover:underline">
                    {e.po}
                  </button>
                  {r ? <span className="mono text-ok">Resolved</span> : <Chip s={e.status} small />}
                </div>
                <h3 className="display mt-2 text-[2rem] leading-none">{e.title}</h3>
                <p className="mt-2 max-w-lg text-sm text-ivory/55">{e.detail}</p>
              </div>
              <p className="mono text-ivory/40">Owner · {e.owner}</p>
            </div>
            <div className="border-t hair-dark p-5">
              {r ? (
                <p className="mono text-ok">✓ Approved: {r}</p>
              ) : (
                <div className="flex flex-col gap-3 md:flex-row md:items-end">
                  <div className="flex flex-1 flex-wrap gap-2">
                    {opts[e.id].map((o, i) => (
                      <button key={o} onClick={() => setPick((s) => ({ ...s, [e.id]: i }))} className={`border px-3 py-2 text-[12.5px] transition-colors ${p === i ? "border-amber bg-amber/10" : "hair-dark text-ivory/70 hover:bg-ivory/[0.04]"}`}>
                        {o}
                      </button>
                    ))}
                  </div>
                  <button onClick={() => resolve(e.id, opts[e.id][p])} className="group mono flex items-center gap-2.5 bg-ivory px-5 py-3 text-ink transition-colors hover:bg-amber">
                    Approve <CtaMark />
                  </button>
                </div>
              )}
            </div>
          </motion.section>
        );
      })}
      {Object.keys(resolved).length === EXCEPTIONS.length && <p className="display py-6 text-center text-[2rem] italic text-ivory/60">Nothing needs you right now.</p>}
    </div>
  );
}
