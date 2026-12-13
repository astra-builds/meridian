import { ReactNode, createContext, useContext, useEffect, useState } from "react";
import { CHANGES, Change, EXCEPTIONS, Exception, LINES, MATERIALS, ORDERS, Order, SHIPMENTS, STAGES, STATUS_COLOR, STATUS_LABEL, Shipment, Status, daysUntil, shortDay } from "../data";

/* Command Center theme. Defaults to "dark" so the story, which renders these
   panels without a provider, is never affected. */
export type CCMode = "dark" | "light";
export const CCTheme = createContext<CCMode>("dark");
/* foreground as "r,g,b" for rgba() literals that can't use utility classes */
export const useFgRGB = () => (useContext(CCTheme) === "light" ? "29,27,23" : "241,236,225");

/* Light mode gets its own status set so Watch never reads as the brand amber. */
const STATUS_COLOR_LIGHT: Record<Status, string> = { ok: "#335c39", warn: "#744b07", risk: "#a32a17" };
export const useStatusColor = () => {
  const light = useContext(CCTheme) === "light";
  return (s: Status) => (light ? STATUS_COLOR_LIGHT[s] : STATUS_COLOR[s]);
};

export function useTick(ms: number) {
  const [n, setN] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setN((x) => x + 1), ms);
    return () => clearInterval(id);
  }, [ms]);
  return n;
}

export function Chip({ s, small }: { s: Status; small?: boolean }) {
  const color = useStatusColor();
  return (
    <span className={`mono inline-flex items-center gap-1.5 whitespace-nowrap ${small ? "!text-[11px]" : ""}`} style={{ color: color(s) }}>
      <i aria-hidden className={`inline-block h-1.5 w-1.5 rounded-full ${s === "risk" ? "pulse-dot" : ""}`} style={{ background: color(s) }} />
      {STATUS_LABEL[s]}
    </span>
  );
}

export function Panel({ title, kicker, children, className = "", right }: { title: string; kicker?: string; children: ReactNode; className?: string; right?: ReactNode }) {
  return (
    <section className={`cc-edge flex h-full flex-col overflow-hidden border hair-dark bg-coal text-ivory ${className}`}>
      <header className="flex items-center justify-between gap-3 border-b hair-dark px-4 py-2.5">
        <div className="flex min-w-0 items-baseline gap-3">
          <h2 className="mono whitespace-nowrap text-ivory/90">{title}</h2>
          {kicker && <span className="mono truncate !text-[11px] text-ivory/55">{kicker}</span>}
        </div>
        {right}
      </header>
      <div className="min-h-0 flex-1 p-4">{children}</div>
    </section>
  );
}

export const fmt = (n: number) => n.toLocaleString("en-US");

/* Four stage bars (cutting, sewing, finishing, packing), never one average. */
export function StageBars({ stages, color, tall }: { stages: Order["stages"]; color: string; tall?: boolean }) {
  return (
    <span className="grid grid-cols-4 gap-[3px]" role="img" aria-label={STAGES.map((s, i) => `${s} ${stages[i]}%`).join(", ")}>
      {stages.map((v, i) => (
        <span key={i} className={`${tall ? "h-[6px]" : "h-[4px]"} bg-ivory/10`}>
          <i className="block h-full" style={{ width: `${v}%`, background: v >= 100 ? "color-mix(in oklab, var(--color-ivory) 55%, transparent)" : color }} />
        </span>
      ))}
    </span>
  );
}

/* ---------------- Orders ---------------- */
/* Columns drop out as the panel narrows (container queries), so the table
   reads the same in the 5/12 Orders column and the wide Overview. The
   ex-factory column is the one a merchandiser scans first: the promised date,
   then days left, or the projected slip in the status colour. */
const COLS = "grid-cols-[4.2rem_minmax(0,1fr)_4.9rem_4.9rem] @min-[19rem]:grid-cols-[4.6rem_minmax(0,1fr)_5.4rem_5.6rem] @lg:grid-cols-[4.6rem_minmax(0,1fr)_5.4rem_4.6rem_5.6rem] @3xl:grid-cols-[4.6rem_minmax(0,1fr)_4.2rem_5.4rem_6rem_5.6rem]";
type Filter = "all" | Status;
const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "risk", label: "At risk" },
  { id: "warn", label: "Watch" },
  { id: "ok", label: "On track" },
];

function ExfCell({ o }: { o: Order }) {
  const color = useStatusColor();
  const left = o.left ?? daysUntil(o.exf);
  const label = o.slip ? `Ex-factory ${o.exf}, projected ${o.slip} days late (estimated)` : `Ex-factory ${o.exf}, ${left} days left`;
  return (
    <span className="whitespace-nowrap font-mono text-[12px]" title={label}>
      <span className="sr-only">{label}</span>
      <span aria-hidden className="text-ivory/80">{shortDay(o.exf)}</span>{" "}
      {o.slip ? (
        <span aria-hidden style={{ color: color(o.status) }}>+{o.slip}d</span>
      ) : (
        !o.shipped && <span aria-hidden className="text-ivory/50">{left}d</span>
      )}
    </span>
  );
}

export function OrdersPanel({ selected, onSelect, compact, tools, orders = ORDERS }: { selected?: string; onSelect?: (id: string) => void; compact?: boolean; tools?: boolean; orders?: Order[] }) {
  const color = useStatusColor();
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const needle = q.trim().toLowerCase();
  const shown = tools ? orders.filter((o) => (filter === "all" || o.status === filter) && (!needle || `${o.id} ${o.buyer} ${o.style} ${o.factory}`.toLowerCase().includes(needle))) : orders;
  const rows = shown.slice(0, compact ? 6 : 99);
  const attention = orders.filter((o) => o.status !== "ok").length;
  const count = (f: Filter) => (f === "all" ? orders.length : orders.filter((o) => o.status === f).length);
  return (
    <Panel title="Orders" kicker={orders.length > 0 && orders.every((o) => o.shipped) ? `${orders.length} shipped` : `${orders.length} in flight`} right={<span className="mono whitespace-nowrap !text-[11px] text-ivory/60">{attention} need attention</span>}>
      {tools && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div className="mono flex flex-wrap gap-1" role="group" aria-label="Filter orders by status">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                onClick={() => setFilter(f.id)}
                aria-pressed={filter === f.id}
                className={`flex items-center gap-1.5 border px-2.5 py-1.5 !text-[11px] transition-colors ${filter === f.id ? "border-ivory bg-ivory text-ink" : "hair-dark text-ivory/65 hover:text-ivory"}`}
              >
                {f.id !== "all" && <i aria-hidden className="h-1.5 w-1.5 rounded-full" style={{ background: color(f.id) }} />}
                {f.label} <span>{count(f.id)}</span>
              </button>
            ))}
          </div>
          <label className="relative ml-auto min-w-[9rem] flex-1 sm:max-w-[15rem]">
            <span className="sr-only">Search orders</span>
            <svg aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ivory/45" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="11" cy="11" r="7" />
              <path d="M20 20l-4-4" />
            </svg>
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="PO, buyer, style"
              className="w-full border hair-dark bg-transparent py-1.5 pl-8 pr-2 text-[13px] text-ivory placeholder:text-ivory/40 focus:border-amber focus:outline-none"
            />
          </label>
        </div>
      )}
      <div className="@container w-full text-[13px]">
        <div className={`mono grid ${COLS} gap-2 border-b hair-dark pb-2 !text-[11px] text-ivory/55`}>
          <span>PO</span>
          <span>Buyer · Style</span>
          <span className="hidden text-right @3xl:block">Qty</span>
          <span>Ex-factory</span>
          <span className="hidden @lg:block">Stages</span>
          <span>Status</span>
        </div>
        {rows.length === 0 && <p className="py-6 text-center text-[13px] text-ivory/55">No orders match. Try another filter.</p>}
        {rows.map((o) => (
          <button
            key={o.id}
            onClick={() => onSelect?.(o.id)}
            disabled={!onSelect}
            aria-current={selected === o.id ? "true" : undefined}
            className={`grid w-full ${COLS} items-center gap-2 border-b hair-dark py-2 text-left transition-colors ${onSelect ? "hover:bg-ivory/[0.04]" : "cursor-default"} ${selected === o.id ? "bg-ivory/[0.07]" : ""}`}
          >
            <span className="font-mono text-[12px] text-ivory">{o.id}</span>
            <span className="truncate text-ivory/75">
              {o.buyer} <span className="text-ivory/55">· {o.style}</span>
            </span>
            <span className="hidden text-right font-mono text-[12px] text-ivory/65 @3xl:block">{fmt(o.qty)}</span>
            <ExfCell o={o} />
            <span className="hidden @lg:block">
              <StageBars stages={o.stages} color={color(o.status)} />
            </span>
            {o.shipped ? <span className="mono !text-[11px] text-ivory/60">Shipped</span> : <Chip s={o.status} small />}
          </button>
        ))}
        {tools && <p className="mono mt-3 !text-[10.5px] normal-case tracking-normal text-ivory/50">Ex-factory: promised date, then days left. +Nd: projected days late, Estimated.</p>}
      </div>
    </Panel>
  );
}

/* ---------------- Factory network ---------------- */
const SUPPLIERS = ["Alba Fabrics", "Kumo Trims", "Pearl Laundry", "Sahin Yarn"];
const FACTORIES = [
  { id: "Dhaka · U3", name: "Dhaka · Unit 3" },
  { id: "Gazipur · U1", name: "Gazipur · Unit 1" },
  { id: "Chattogram · U2", name: "Chattogram · Unit 2" },
  { id: "Narayanganj · U4", name: "Narayanganj · Unit 4" },
];
const BUYERS = [
  { id: "Northgate", name: "Northgate Apparel" },
  { id: "Halden & Co", name: "Halden & Co" },
  { id: "Mareno", name: "Mareno" },
  { id: "Solstice", name: "Solstice" },
];
export type NetworkGraph = {
  suppliers: string[];
  factories: { id: string; name: string }[];
  buyers: { id: string; name: string }[];
  /** [supplier, factory, status] and [factory, buyer, status], by position. */
  supplied: [number, number, Status][];
  sold: [number, number, Status][];
};

/* The story's network. The product passes one built from its records. */
const storyGraph = (orders: Order[]): NetworkGraph => {
  const of = (po: string): Status => orders.find((o) => o.id === po)?.status ?? "ok";
  return {
    suppliers: SUPPLIERS,
    factories: FACTORIES,
    buyers: BUYERS,
    supplied: [[0, 0, of("PO-2048") === "risk" ? "risk" : "ok"], [1, 0, "ok"], [1, 1, "ok"], [2, 2, "ok"], [3, 3, "ok"], [0, 3, "ok"]],
    sold: [[0, 0, of("PO-2048")], [1, 1, of("PO-2051")], [2, 1, of("PO-2066")], [2, 2, "ok"], [1, 3, "ok"], [3, 2, "ok"]],
  };
};

/* Four nodes keep the original spacing; other counts share the same height. */
const rowsFor = (n: number) => (n === 1 ? [182] : Array.from({ length: n }, (_, i) => 70 + (i * 225) / (n - 1)));

export function NetworkPanel({ interactive, orders = ORDERS, graph }: { interactive?: boolean; orders?: Order[]; graph?: NetworkGraph }) {
  const [hov, setHov] = useState<string | null>(null);
  const fg = useFgRGB();
  const color = useStatusColor();
  const nodeFill = useContext(CCTheme) === "light" ? "#e5dfd0" : "#0f0e0c";
  const edgeOk = `rgba(${fg},0.22)`;
  const worst = (factory: string): Status => {
    const s = orders.filter((o) => o.factory === factory).map((o) => o.status);
    return s.includes("risk") ? "risk" : s.includes("warn") ? "warn" : "ok";
  };
  const X = { s: 140, f: 300, b: 460 };
  const { suppliers, factories, buyers, supplied, sold } = graph ?? storyGraph(orders);
  const rows = { s: rowsFor(suppliers.length), f: rowsFor(factories.length), b: rowsFor(buyers.length) };
  const stroke = (st: Status) => (st === "ok" ? edgeOk : color(st));
  const curve = (x1: number, y1: number, x2: number, y2: number) => `M${x1},${y1} C${(x1 + x2) / 2},${y1} ${(x1 + x2) / 2},${y2} ${x2},${y2}`;
  const label = (id: string, base: number) => (hov === id ? "#f09a4d" : `rgba(${fg},${base})`);
  return (
    <Panel title="Network" kicker={`${suppliers.length} ${suppliers.length === 1 ? "supplier" : "suppliers"} · ${factories.length} ${factories.length === 1 ? "factory" : "factories"} · ${buyers.length} ${buyers.length === 1 ? "buyer" : "buyers"}`}>
      <svg viewBox="0 0 600 350" className="h-full w-full" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Suppliers, factories and buyers, with delays marked where they start">
        {supplied.map(([s, f, st], i) => (
          <path key={"a" + i} d={curve(X.s, rows.s[s], X.f, rows.f[f])} fill="none" stroke={stroke(st)} strokeWidth={st === "risk" ? 1.8 : 1} className={st === "risk" ? "flow" : ""} />
        ))}
        {sold.map(([f, b, st], i) => (
          <path key={"b" + i} d={curve(X.f, rows.f[f], X.b, rows.b[b])} fill="none" stroke={stroke(st)} strokeWidth={st === "risk" ? 1.8 : 1} className={st === "risk" ? "flow" : ""} />
        ))}
        {suppliers.map((id, i) => (
          <g key={id} onMouseEnter={() => interactive && setHov(id)} onMouseLeave={() => setHov(null)}>
            <rect x={X.s - 4} y={rows.s[i] - 4} width="8" height="8" fill={nodeFill} stroke={`rgba(${fg},0.7)`} />
            <text x={X.s - 12} y={rows.s[i] + 4} textAnchor="end" className="mono" fill={label(id, 0.7)} style={{ fontSize: 11 }}>
              {id.toUpperCase()}
            </text>
          </g>
        ))}
        {factories.map((f, i) => {
          const s = worst(f.name);
          return (
            <g key={f.id} onMouseEnter={() => interactive && setHov(f.id)} onMouseLeave={() => setHov(null)}>
              <circle cx={X.f} cy={rows.f[i]} r="9" fill={nodeFill} stroke={color(s)} strokeWidth="1.6" />
              <circle cx={X.f} cy={rows.f[i]} r="3" fill={color(s)} />
              {s === "risk" && (
                <circle cx={X.f} cy={rows.f[i]} r="14" fill="none" stroke={color("risk")} strokeWidth="1">
                  <animate attributeName="r" values="10;22" dur="2s" repeatCount="indefinite" />
                  <animate attributeName="opacity" values="0.9;0" dur="2s" repeatCount="indefinite" />
                </circle>
              )}
              <text x={X.f} y={rows.f[i] - 17} textAnchor="middle" className="mono" fill={label(f.id, 0.85)} style={{ fontSize: 11 }}>
                {f.id.toUpperCase()}
              </text>
            </g>
          );
        })}
        {buyers.map((b, i) => (
          <g key={b.id} onMouseEnter={() => interactive && setHov(b.id)} onMouseLeave={() => setHov(null)}>
            <path d={`M${X.b},${rows.b[i] - 5} L${X.b + 5},${rows.b[i]} L${X.b},${rows.b[i] + 5} L${X.b - 5},${rows.b[i]}Z`} fill={nodeFill} stroke={`rgba(${fg},0.7)`} />
            <text x={X.b + 12} y={rows.b[i] + 4} className="mono" fill={label(b.id, 0.7)} style={{ fontSize: 11 }}>
              {b.id.toUpperCase()}
            </text>
          </g>
        ))}
        {(["Suppliers", "Factories", "Buyers"] as const).map((t, i) => (
          <text key={t} x={[X.s, X.f, X.b][i]} y="340" textAnchor="middle" className="mono" fill={`rgba(${fg},0.5)`} style={{ fontSize: 10 }}>
            {t.toUpperCase()}
          </text>
        ))}
      </svg>
    </Panel>
  );
}

/* ---------------- Production ---------------- */
export function ProductionPanel({ lines = LINES, unit = "Dhaka · Unit 3", when }: { lines?: typeof LINES; unit?: string; when?: string }) {
  const fg = useFgRGB();
  const color = useStatusColor();
  return (
    <Panel title="Production" kicker={when ? unit : `${unit} · today`} right={<span className="mono whitespace-nowrap !text-[11px] text-ivory/55">{when ?? "Reported 09:12"}</span>}>
      <div className="flex h-full flex-col justify-between gap-2.5">
        {lines.map((l) => (
          <div key={l.id} className="grid grid-cols-[1.8rem_1fr_3.2rem_4.6rem] items-center gap-2">
            <span className="mono !text-[11px] text-ivory/65">{l.id}</span>
            <div className="relative h-[7px] bg-ivory/10">
              <i className="absolute inset-y-0 left-0" style={{ width: `${Math.min(100, l.pace) * 0.85}%`, background: color(l.status) }} />
              <b className="absolute -inset-y-1 w-px bg-ivory/70" style={{ left: "85%" }} />
            </div>
            <span className="text-right font-mono text-[12px]" style={{ color: l.status === "ok" ? `rgba(${fg},0.8)` : color(l.status) }}>
              {l.pace}%
            </span>
            <span className="mono truncate !text-[11px] text-ivory/55">{l.order}</span>
          </div>
        ))}
        {lines.length === 0 ? <p className="text-[13px] text-ivory/60">No sewing reported for this day.</p> : <p className="mono !text-[11px] text-ivory/55">Output against plan · | marks the plan</p>}
      </div>
    </Panel>
  );
}

/* ---------------- Materials ---------------- */
export function MaterialsPanel({ materials = MATERIALS }: { materials?: typeof MATERIALS }) {
  const fg = useFgRGB();
  const color = useStatusColor();
  return (
    <Panel title="Materials" kicker="Against requirement">
      <div className="flex h-full flex-col justify-between gap-2.5">
        {materials.length === 0 && <p className="text-[13px] text-ivory/60">No materials in this view.</p>}
        {materials.map((m) => (
          <div key={m.name}>
            <div className="flex items-baseline justify-between gap-2">
              <span className="truncate text-[13px] text-ivory/85">{m.name}</span>
              <span className="whitespace-nowrap font-mono text-[12px]" style={{ color: m.status === "ok" ? `rgba(${fg},0.6)` : color(m.status) }}>
                {m.note}
              </span>
            </div>
            <div className="mt-1.5 h-[3px] bg-ivory/10">
              <i className="block h-full" style={{ width: `${m.have}%`, background: color(m.status) }} />
            </div>
            <div className="mono mt-1 flex justify-between !text-[11px] text-ivory/55">
              <span>{m.order}</span>
              <span>{m.eta}</span>
            </div>
          </div>
        ))}
      </div>
    </Panel>
  );
}

/* ---------------- Shipments ---------------- */
export function ShipmentsPanel({ shipments = SHIPMENTS, limit = 4 }: { shipments?: Shipment[]; limit?: number }) {
  const color = useStatusColor();
  const rows = shipments.slice(0, limit);
  return (
    <Panel title="Shipments" kicker="Ex-factory · cut-off · ETD">
      <div className="flex h-full flex-col gap-2.5">
        {rows.length === 0 && <p className="text-[13px] text-ivory/60">No shipments in this view.</p>}
        {rows.map((s) => (
          <div key={s.po} className="border-b hair-dark pb-2.5 last:border-0">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-baseline gap-3">
                <span className="font-mono text-[12px] text-ivory">{s.po}</span>
                <span className="mono !text-[11px] text-ivory/55">{s.route}</span>
              </span>
              <Chip s={s.status} small />
            </div>
            <p className="mono mt-1.5 !text-[11px] normal-case tracking-normal text-ivory/70">
              Ex-factory {s.exf} · Cut-off {s.cutoff} · ETD {s.etd}
            </p>
            {s.note && (
              <p className="mt-1 text-[12px] leading-snug" style={{ color: color(s.status) }}>
                {s.note}
              </p>
            )}
          </div>
        ))}
      </div>
    </Panel>
  );
}

/* ---------------- Exceptions ---------------- */
export function ExceptionsPanel({ onOpen, exceptions = EXCEPTIONS }: { onOpen?: (po: string) => void; exceptions?: Exception[] }) {
  const color = useStatusColor();
  return (
    <Panel title="Exceptions" kicker="Need a decision" right={<span className="mono !text-[11px]" style={{ color: exceptions.length ? color("risk") : color("ok") }}>{exceptions.length} open</span>}>
      <div className="flex h-full flex-col gap-3">
        {exceptions.length === 0 && <p className="text-[13px] text-ivory/60">Nothing needs a decision.</p>}
        {exceptions.map((e) => (
          <button key={e.id} onClick={() => onOpen?.(e.po)} disabled={!onOpen} className={`block w-full border-l-2 pl-3 text-left ${onOpen ? "transition-colors hover:bg-ivory/[0.04]" : "cursor-default"}`} style={{ borderColor: color(e.status) }}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] text-ivory">{e.title}</span>
              <span className="font-mono text-[11px] text-ivory/60">{e.po}</span>
            </div>
            <p className="mt-0.5 text-[12px] leading-snug text-ivory/65">{e.detail}</p>
          </button>
        ))}
      </div>
    </Panel>
  );
}

/* ---------------- Changes feed ---------------- */
export function ChangesPanel({ changes = CHANGES, kicker = "Today · newest first" }: { changes?: Change[]; kicker?: string }) {
  const color = useStatusColor();
  return (
    <Panel title="Changes" kicker={kicker}>
      <div className="flex h-full flex-col gap-2 overflow-hidden">
        {changes.length === 0 && <p className="text-[13px] text-ivory/60">No changes today.</p>}
        {changes.slice(0, 7).map((c, i) => (
          <div key={c.t + c.text + i} className="grid grid-cols-[3.6rem_1fr] gap-3 text-[12.5px] leading-snug">
            <span className="font-mono text-[11.5px] text-ivory/55">{c.t}</span>
            <span className="text-ivory/80">
              {c.text} <span className="font-mono text-[11.5px]" style={{ color: color(c.status) }}>{c.po}</span>
            </span>
          </div>
        ))}
      </div>
    </Panel>
  );
}
