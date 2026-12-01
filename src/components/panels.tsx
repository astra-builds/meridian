import { ReactNode, createContext, useContext, useEffect, useState } from "react";
import { CHANGES, EXCEPTIONS, LINES, LIVE_CHANGES, MATERIALS, ORDERS, SHIPMENTS, STATUS_COLOR, STATUS_LABEL, Status } from "../data";

/* Command Center theme. Defaults to "dark" so the story (which renders
   these panels without a provider) is never affected. */
export type CCMode = "dark" | "light";
export const CCTheme = createContext<CCMode>("dark");
/* foreground as "r,g,b" for rgba() literals that can't use utility classes */
export const useFgRGB = () => (useContext(CCTheme) === "light" ? "29,27,23" : "241,236,225");

/* Light-mode-only status colors. The default STATUS_COLOR.warn (#f09a4d) is
   literally identical to the brand's --color-ember accent, so on a light
   background a "warning" status and a brand highlight read as the same
   color — this gives light mode its own, distinct set: warn moves to a
   deep ochre (clearly apart from both --color-amber and --color-ember),
   and ok/risk are deepened for contrast on the cooler bone background.
   Dark mode (and the story, which never provides CCTheme) is untouched. */
const STATUS_COLOR_LIGHT: Record<Status, string> = { ok: "#3f6f45", warn: "#92620f", risk: "#d2432d" };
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
    <span className={`mono inline-flex items-center gap-1.5 whitespace-nowrap ${small ? "!text-[9px]" : ""}`} style={{ color: color(s) }}>
      <i className={`inline-block h-1.5 w-1.5 rounded-full ${s === "risk" ? "pulse-dot" : ""}`} style={{ background: color(s) }} />
      {STATUS_LABEL[s]}
    </span>
  );
}

export function Panel({ title, kicker, children, className = "", right }: { title: string; kicker?: string; children: ReactNode; className?: string; right?: ReactNode }) {
  return (
    <section className={`cc-edge flex h-full flex-col overflow-hidden border hair-dark bg-coal text-ivory ${className}`}>
      <header className="flex items-center justify-between border-b hair-dark px-4 py-2.5">
        <div className="flex items-baseline gap-3">
          <h3 className="mono !text-[10.5px] text-ivory/90">{title}</h3>
          {kicker && <span className="mono !text-[9.5px] text-ivory/40">{kicker}</span>}
        </div>
        {right}
      </header>
      <div className="min-h-0 flex-1 p-4">{children}</div>
    </section>
  );
}

export const fmt = (n: number) => n.toLocaleString("en-US");

/* ---------------- Orders ---------------- */
export function OrdersPanel({ selected, onSelect, compact, orders }: { selected?: string; onSelect?: (id: string) => void; compact?: boolean; orders?: typeof ORDERS }) {
  const color = useStatusColor();
  const rows = (orders ?? ORDERS).slice(0, compact ? 6 : 99);
  return (
    <Panel title="Active orders" kicker="214 in flight" right={<span className="mono !text-[9.5px] text-ivory/40">17 need attention</span>}>
      <div className="w-full text-[12px]">
        <div className="mono grid grid-cols-[4.2rem_1fr_3.6rem_4.2rem_5.2rem] gap-2 border-b hair-dark pb-2 !text-[9px] text-ivory/40 max-[520px]:grid-cols-[4.2rem_1fr_5.2rem]">
          <span>PO</span>
          <span>Buyer · Style</span>
          <span className="text-right max-[520px]:hidden">Qty</span>
          <span className="max-[520px]:hidden">Progress</span>
          <span>Status</span>
        </div>
        {rows.map((o) => (
          <button
            key={o.id}
            onClick={() => onSelect?.(o.id)}
            disabled={!onSelect}
            className={`grid w-full grid-cols-[4.2rem_1fr_3.6rem_4.2rem_5.2rem] items-center gap-2 border-b hair-dark py-[7px] text-left transition-colors max-[520px]:grid-cols-[4.2rem_1fr_5.2rem] ${
              onSelect ? "hover:bg-ivory/[0.04]" : "cursor-default"
            } ${selected === o.id ? "bg-ivory/[0.07]" : ""}`}
          >
            <span className="font-mono text-[11px] text-ivory">{o.id}</span>
            <span className="truncate text-ivory/70">
              {o.buyer} <span className="text-ivory/35">· {o.style}</span>
            </span>
            <span className="text-right font-mono text-[11px] text-ivory/60 max-[520px]:hidden">{fmt(o.qty)}</span>
            <span className="h-[3px] bg-ivory/10 max-[520px]:hidden">
              <i className="block h-full" style={{ width: `${o.progress}%`, background: color(o.status) }} />
            </span>
            <Chip s={o.status} small />
          </button>
        ))}
      </div>
    </Panel>
  );
}

/* ---------------- Factory network ---------------- */
const NET = {
  suppliers: [
    { id: "Alba Fabrics", y: 60 },
    { id: "Kumo Trims", y: 150 },
    { id: "Pearl Laundry", y: 240 },
    { id: "Sahin Yarn", y: 310 },
  ],
  factories: [
    { id: "Dhaka · U3", y: 70, s: "risk" as Status },
    { id: "Gazipur · U1", y: 140, s: "warn" as Status },
    { id: "Chattogram · U2", y: 215, s: "warn" as Status },
    { id: "Narayanganj · U4", y: 285, s: "ok" as Status },
  ],
  buyers: [
    { id: "Northgate", y: 70 },
    { id: "Halden & Co", y: 150 },
    { id: "Mareno", y: 225 },
    { id: "Solstice", y: 295 },
  ],
};
const NET_EDGES: [number, number, number, number, Status][] = [
  [0, 0, 0, 0, "risk"],
  [1, 0, 1, 1, "ok"],
  [2, 2, 2, 1, "warn"],
  [3, 3, 3, 3, "ok"],
  [0, 1, 2, 3, "ok"],
  [1, 2, 1, 1, "ok"],
]; // supplier idx, factory idx, buyer idx, (unused), status

export function NetworkPanel({ interactive }: { interactive?: boolean }) {
  const [hov, setHov] = useState<string | null>(null);
  const fg = useFgRGB();
  const color = useStatusColor();
  const nodeFill = useContext(CCTheme) === "light" ? "#e5dfd0" : "#0f0e0c";
  const edgeOk = `rgba(${fg},0.22)`;
  const X = { s: 70, f: 300, b: 530 };
  const edgesSF = [
    [0, 0, "risk"],
    [1, 0, "ok"],
    [1, 1, "ok"],
    [2, 2, "warn"],
    [3, 3, "ok"],
    [0, 3, "ok"],
  ] as [number, number, Status][];
  const edgesFB = [
    [0, 0, "risk"],
    [0, 3, "ok"],
    [1, 1, "warn"],
    [2, 2, "ok"],
    [1, 3, "ok"],
    [3, 2, "ok"],
  ] as [number, number, Status][];
  void NET_EDGES;
  const curve = (x1: number, y1: number, x2: number, y2: number) => `M${x1},${y1} C${(x1 + x2) / 2},${y1} ${(x1 + x2) / 2},${y2} ${x2},${y2}`;
  return (
    <Panel title="Network" kicker="4 factories · 11 suppliers · 9 buyers">
      <svg viewBox="0 0 600 350" className="h-full w-full" preserveAspectRatio="xMidYMid meet">
        {edgesSF.map(([s, f, st], i) => (
          <path key={"a" + i} d={curve(X.s, NET.suppliers[s].y, X.f, NET.factories[f].y)} fill="none" stroke={st === "ok" ? edgeOk : color(st)} strokeWidth={st === "risk" ? 1.6 : 1} className={st === "risk" ? "flow" : ""} />
        ))}
        {edgesFB.map(([f, b, st], i) => (
          <path key={"b" + i} d={curve(X.f, NET.factories[f].y, X.b, NET.buyers[b].y)} fill="none" stroke={st === "ok" ? edgeOk : color(st)} strokeWidth={st === "risk" ? 1.6 : 1} className={st === "risk" ? "flow" : ""} />
        ))}
        {NET.suppliers.map((n) => (
          <g key={n.id} onMouseEnter={() => interactive && setHov(n.id)} onMouseLeave={() => setHov(null)}>
            <rect x={X.s - 4} y={n.y - 4} width="8" height="8" fill={nodeFill} stroke={`rgba(${fg},0.7)`} />
            <text x={X.s - 12} y={n.y + 3.5} textAnchor="end" className="mono" fill={hov === n.id ? "#f09a4d" : `rgba(${fg},0.55)`} style={{ fontSize: 9.5 }}>
              {n.id.toUpperCase()}
            </text>
          </g>
        ))}
        {NET.factories.map((n) => (
          <g key={n.id} onMouseEnter={() => interactive && setHov(n.id)} onMouseLeave={() => setHov(null)}>
            <circle cx={X.f} cy={n.y} r="9" fill={nodeFill} stroke={color(n.s)} strokeWidth="1.6" />
            <circle cx={X.f} cy={n.y} r="3" fill={color(n.s)} />
            {n.s === "risk" && (
              <circle cx={X.f} cy={n.y} r="14" fill="none" stroke={color("risk")} strokeWidth="1">
                <animate attributeName="r" values="10;22" dur="2s" repeatCount="indefinite" />
                <animate attributeName="opacity" values="0.9;0" dur="2s" repeatCount="indefinite" />
              </circle>
            )}
            <text x={X.f} y={n.y - 16} textAnchor="middle" className="mono" fill={hov === n.id ? "#f09a4d" : `rgba(${fg},0.8)`} style={{ fontSize: 9.5 }}>
              {n.id.toUpperCase()}
            </text>
          </g>
        ))}
        {NET.buyers.map((n) => (
          <g key={n.id} onMouseEnter={() => interactive && setHov(n.id)} onMouseLeave={() => setHov(null)}>
            <path d={`M${X.b},${n.y - 5} L${X.b + 5},${n.y} L${X.b},${n.y + 5} L${X.b - 5},${n.y}Z`} fill={nodeFill} stroke={`rgba(${fg},0.7)`} />
            <text x={X.b + 12} y={n.y + 3.5} className="mono" fill={hov === n.id ? "#f09a4d" : `rgba(${fg},0.55)`} style={{ fontSize: 9.5 }}>
              {n.id.toUpperCase()}
            </text>
          </g>
        ))}
        <text x={X.s} y="338" textAnchor="middle" className="mono" fill={`rgba(${fg},0.3)`} style={{ fontSize: 8.5 }}>SUPPLIERS</text>
        <text x={X.f} y="338" textAnchor="middle" className="mono" fill={`rgba(${fg},0.3)`} style={{ fontSize: 8.5 }}>FACTORIES</text>
        <text x={X.b} y="338" textAnchor="middle" className="mono" fill={`rgba(${fg},0.3)`} style={{ fontSize: 8.5 }}>BUYERS</text>
      </svg>
    </Panel>
  );
}

/* ---------------- Production ---------------- */
export function ProductionPanel() {
  const tick = useTick(1400);
  const fg = useFgRGB();
  const color = useStatusColor();
  const out = 41280 + tick * 37;
  return (
    <Panel title="Production" kicker="Today · live" right={<span className="font-mono text-[11px] text-ivory/80">{fmt(out)} <span className="text-ivory/40">pcs</span></span>}>
      <div className="flex h-full flex-col justify-between gap-2.5">
        {LINES.map((l, i) => {
          const pace = Math.max(60, l.pace + Math.round(Math.sin(tick * 0.7 + i * 2) * (l.status === "risk" ? 1 : 2)));
          return (
            <div key={l.id} className="grid grid-cols-[1.6rem_1fr_3.2rem_4rem] items-center gap-2">
              <span className="mono !text-[10px] text-ivory/55">{l.id}</span>
              <div className="relative h-[7px] bg-ivory/10">
                <i className="absolute inset-y-0 left-0 transition-all duration-1000" style={{ width: `${Math.min(100, pace) * 0.85}%`, background: color(l.status) }} />
                <b className="absolute -inset-y-1 w-px bg-ivory/70" style={{ left: "85%" }} />
              </div>
              <span className="text-right font-mono text-[11px]" style={{ color: l.status === "ok" ? `rgba(${fg},0.75)` : color(l.status) }}>
                {pace}%
              </span>
              <span className="mono truncate !text-[9px] text-ivory/35">{l.order}</span>
            </div>
          );
        })}
        <p className="mono !text-[9px] text-ivory/35">| = plan pace</p>
      </div>
    </Panel>
  );
}

/* ---------------- Materials ---------------- */
export function MaterialsPanel() {
  const fg = useFgRGB();
  const color = useStatusColor();
  return (
    <Panel title="Materials" kicker="vs. requirement">
      <div className="flex h-full flex-col justify-between gap-2">
        {MATERIALS.map((m) => (
          <div key={m.name}>
            <div className="flex items-baseline justify-between gap-2">
              <span className="truncate text-[12px] text-ivory/85">{m.name}</span>
              <span className="font-mono text-[10.5px]" style={{ color: m.status === "ok" ? `rgba(${fg},0.45)` : color(m.status) }}>
                {m.note}
              </span>
            </div>
            <div className="mt-1.5 h-[3px] bg-ivory/10">
              <i className="block h-full" style={{ width: `${m.have}%`, background: color(m.status) }} />
            </div>
            <div className="mono mt-1 flex justify-between !text-[9px] text-ivory/35">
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
export function ShipmentsPanel() {
  const color = useStatusColor();
  return (
    <Panel title="Shipments" kicker="Next 4 departures">
      <div className="flex h-full flex-col justify-between gap-2">
        {SHIPMENTS.map((s) => (
          <div key={s.po} className="border-b hair-dark pb-2 last:border-0">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[11px] text-ivory">{s.po}</span>
              <Chip s={s.status} small />
            </div>
            <div className="mt-1.5 flex items-center gap-2">
              <span className="mono !text-[9px] text-ivory/45">{s.route}</span>
              <span className="h-px flex-1 bg-ivory/15" />
              <span className="font-mono text-[10.5px] text-ivory/50">ETD {s.etd}</span>
            </div>
            {s.etd !== s.proj && (
              <p className="mono mt-1 !text-[9px]" style={{ color: color(s.status) }}>
                Projected {s.proj}
              </p>
            )}
          </div>
        ))}
      </div>
    </Panel>
  );
}

/* ---------------- Exceptions ---------------- */
export function ExceptionsPanel({ onOpen }: { onOpen?: (po: string) => void }) {
  const color = useStatusColor();
  return (
    <Panel title="Exceptions" kicker="Needs a decision" right={<span className="mono !text-[9.5px] text-risk">3 open</span>}>
      <div className="flex h-full flex-col justify-between gap-2.5">
        {EXCEPTIONS.map((e) => (
          <button key={e.id} onClick={() => onOpen?.(e.po)} disabled={!onOpen} className={`block w-full border-l-2 pl-3 text-left ${onOpen ? "transition-colors hover:bg-ivory/[0.04]" : "cursor-default"}`} style={{ borderColor: color(e.status) }}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12.5px] text-ivory">{e.title}</span>
              <span className="font-mono text-[10px] text-ivory/45">{e.po}</span>
            </div>
            <p className="mt-0.5 text-[11.5px] leading-snug text-ivory/50">{e.detail}</p>
          </button>
        ))}
      </div>
    </Panel>
  );
}

/* ---------------- Changes feed ---------------- */
export function ChangesPanel() {
  const tick = useTick(3600);
  const color = useStatusColor();
  const items = [
    ...Array.from({ length: Math.min(tick, 5) }, (_, i) => ({
      t: `09:${String(42 + i).padStart(2, "0")}`,
      text: LIVE_CHANGES[(tick - 1 - i + LIVE_CHANGES.length * 10) % LIVE_CHANGES.length],
      po: "LIVE",
      status: "ok" as Status,
    })),
    ...CHANGES,
  ].slice(0, 6);
  return (
    <Panel title="Changes" kicker="Last hour">
      <div className="flex h-full flex-col gap-2 overflow-hidden">
        {items.map((c, i) => (
          <div key={c.t + c.text + i} className="flex gap-3 text-[11.5px] leading-snug" style={{ opacity: 1 - i * 0.1 }}>
            <span className="font-mono text-[10px] text-ivory/40">{c.t}</span>
            <span className="text-ivory/75">
              {c.text} <span className="font-mono text-[10px]" style={{ color: c.po === "LIVE" ? "#f09a4d" : color(c.status) }}>{c.po}</span>
            </span>
          </div>
        ))}
      </div>
    </Panel>
  );
}
