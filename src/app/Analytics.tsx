/* What the records say over six months. Every figure is counted by code from the
   same records the other screens use; nothing here is predicted. */
import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { fmt, useStatusColor } from "../components/panels";
import { Button, Field, Kpi, Problem, Source, inputClass } from "../ui/controls";
import { WEEKS_BACK, type Analytics as Found, type LateOrder, type LineRecord, type LoadWeek } from "../../server/domain/analytics.js";
import { LEGAL_LOAD } from "../../server/domain/capacity.js";
import { dayName } from "../../server/domain/format.js";
import { LEGAL_MAX_HOURS } from "../../server/domain/options.js";
import { may } from "../../server/domain/permissions.js";
import { MINIMUM_WAGE, inWages } from "../../server/domain/wages.js";
import type { Status } from "../data";
import { call } from "./api";
import { useWorld } from "./world";

const QUIET = 0.5;
const pct = (n: number) => `${Math.round(n * 100)}%`;
const short = (date: string) => dayName(date).replace(/^\w+ /, "");
const hours = (minutes: number) => fmt(Math.round(minutes / 60));
const usd = (n: number) => `$${fmt(Math.round(n))}`;
const total = (ns: number[]) => ns.reduce((a, b) => a + b, 0);
const BAR = "color-mix(in oklab, var(--color-ivory) 55%, transparent)";
const SOFT = "color-mix(in oklab, var(--color-ivory) 24%, transparent)";

export default function Analytics() {
  const { state, persona } = useWorld();
  const factories = persona.factoryId ? state.rows.factories.filter((f) => f.id === persona.factoryId) : state.rows.factories;
  const [factoryId, setFactory] = useState(factories[0]?.id ?? "");
  const query = useQuery({ queryKey: ["analytics", persona.id, factoryId], queryFn: () => call<Found>(persona.id, `/analytics?factory=${encodeURIComponent(factoryId)}`), enabled: !!factoryId, refetchOnMount: "always", placeholderData: (before: Found | undefined, q) => (q?.queryKey[1] === persona.id ? before : undefined) });
  const a = query.data;
  const factory = factories.find((f) => f.id === factoryId)?.name ?? "";

  if (!factories.length) return <p className="border hair-dark bg-coal p-6 text-ivory/70">Add a factory and its lines in Setup first.</p>;
  if (query.isError && !a) return <Problem>{query.error.message}</Problem>;
  if (!a) return <p role="status" className="mono animate-pulse border hair-dark bg-coal p-6 text-ivory/70">Reading six months of records…</p>;

  const promises = { made: total(a.suppliers.map((s) => s.deliveries)), kept: total(a.suppliers.map((s) => s.kept)) };
  const cost = a.late && total(a.late.map((o) => o.cost));
  return (
    <div className="space-y-3" aria-busy={query.isFetching}>
      {!state.own && <p className="border border-amber/50 px-4 py-2.5 text-[13px]">Illustrative sample history. Not real factory performance.</p>}
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Kpi i={0} label="Orders shipped" value={fmt(a.shipped)} sub={`Since ${short(a.since)}`} />
        <Kpi i={1} label="Needed a way out" value={fmt(a.rescued)} sub={a.shipped ? `${pct(a.rescued / a.shipped)} of those shipped` : "None shipped yet"} tone={a.rescued ? "warn" : undefined} />
        <Kpi i={2} label="Supplier dates kept" value={promises.made ? pct(promises.kept / promises.made) : "—"} sub={`${fmt(promises.kept)} of ${fmt(promises.made)} first promises`} />
        {cost === null ? (
          <Kpi i={3} label="Line time lost" value={`${hours(total(a.records.map((l) => l.stopped)))} h`} sub="All sewing lines, as reported" />
        ) : (
          <Kpi i={3} label="Added by late orders" value={usd(cost)} sub={`About ${fmt(inWages(cost))} monthly minimum wages`} tone={cost ? "risk" : undefined} />
        )}
      </div>

      <div className="flex flex-wrap items-end justify-between gap-3 pt-2">
        <h2 className="display text-[1.7rem] leading-none">One factory</h2>
        {factories.length > 1 && (
          <div className="w-full sm:w-[18rem]">
            <Field label="Factory">
              {(id) => (
                <select id={id} className={inputClass} value={factoryId} onChange={(e) => setFactory(e.target.value)}>
                  {factories.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          </div>
        )}
      </div>
      <Load a={a} factory={factory} />
      <div className="grid gap-3 xl:grid-cols-[minmax(0,8fr)_minmax(0,4fr)]">
        <Lines records={a.records} />
        <Stops stops={a.stops} />
      </div>

      <h2 className="display pt-3 text-[1.7rem] leading-none">{persona.role === "manager" ? "All factories" : persona.role === "operator" ? "Your factory's orders" : "Your orders"}</h2>
      <div className={a.late ? "grid gap-3 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]" : ""}>
        <Suppliers list={a.suppliers} />
        {a.late && <Late list={a.late} />}
      </div>
      {!state.own && (
        <p className="text-[12.5px] leading-relaxed text-ivory/60">
          Illustrative data. The past orders are invented. Their daily swings in output follow the spread in real records from a garment factory in Bangladesh: “Productivity Prediction of Garment Employees”, UCI Machine Learning Repository, CC BY 4.0.
        </p>
      )}
    </div>
  );
}

function Card({ title, lead, children, name }: { title: string; lead: ReactNode; children: ReactNode; name: string }) {
  return (
    <section aria-label={name} className="min-w-0 border hair-dark bg-coal p-5">
      <h3 className="mono text-amber">{title}</h3>
      <p className="display mt-2 text-[1.45rem] leading-tight">{lead}</p>
      {children}
    </section>
  );
}
const Empty = ({ children }: { children: ReactNode }) => <p className="mt-3 text-[13.5px] text-ivory/65">{children}</p>;

function Load({ a, factory }: { a: Found; factory: string }) {
  const color = useStatusColor();
  const [hover, setHover] = useState<LoadWeek | null>(null);
  const navigate = useNavigate();
  const { persona } = useWorld();
  const past = a.weeks.filter((w) => w.when === "past");
  if (!a.weeks.length || !a.lines) return <Card name="Sewing load" title="Sewing load" lead="Nothing to show yet"><Empty>{a.lines ? "It fills in from the floor reports and the orders in hand." : "This factory has no sewing lines. The manager adds them in Setup."}</Empty></Card>;
  const top = Math.max(LEGAL_LOAD + 0.1, ...a.weeks.map((w) => w.load));
  const tone = (w: LoadWeek) => (w.load > LEGAL_LOAD + 1e-6 ? color("risk") : w.load > 1 + 1e-6 ? color("warn") : w.when === "past" ? BAR : "var(--color-amber)");
  const quiet = past.filter((w) => w.load < QUIET).length;
  const busiest = [...past].sort((x, y) => y.load - x.load)[0];
  const say = (w: LoadWeek) => `Week from ${short(w.start)}: ${pct(w.load)} ${w.when === "past" ? "of lines working" : w.when === "now" ? "so far and booked" : "booked"}`;
  return (
    <Card
      name="Sewing load"
      title={`Sewing load · ${factory}`}
      lead={a.room.pieces ? <>The next {a.room.weeks} weeks have room for about <em className="text-amber">{fmt(a.room.pieces)} pieces</em></> : `${a.room.lineDays} line-days are free in the next ${a.room.weeks} weeks`}
    >
      <p className="mt-2 text-[13px] text-ivory/65">
        {busiest && `Busiest: the week from ${short(busiest.start)}, with ${pct(busiest.load)} of lines working. `}
        {past.length > 0 && `${quiet} of ${past.length} past weeks were less than half full.`}
      </p>
      <p aria-hidden className="mono mt-4 h-4 !text-[11px] text-ivory/80">{hover ? say(hover) : ""}</p>
      <div aria-hidden className="relative mt-1 h-[190px]" onMouseLeave={() => setHover(null)}>
        {([[1, "Full, normal hours", "var(--color-ivory)"], [LEGAL_LOAD, `Set limit, ${LEGAL_MAX_HOURS} hours`, color("risk")]] as const).map(([level, label, line]) => (
          <div key={label} className="pointer-events-none absolute inset-x-0 border-t border-dashed" style={{ bottom: `${(level / top) * 100}%`, borderColor: `color-mix(in oklab, ${line} 55%, transparent)` }}>
            <span className="absolute -top-[17px] left-0 text-[11px] text-ivory/60">{label}</span>
          </div>
        ))}
        <div className="flex h-full items-end gap-[2px] border-b hair-dark">
          {a.weeks.map((w) => (
            <div key={w.start} className={`flex h-full flex-1 items-end ${hover === w ? "bg-ivory/[0.08]" : ""}`} onMouseEnter={() => setHover(w)} onClick={() => setHover(w)}>
              <i className="block w-full rounded-t-[3px]" style={{ height: `${Math.max(0.6, (w.load / top) * 100)}%`, background: tone(w) }} />
            </div>
          ))}
        </div>
      </div>
      <div aria-hidden className="mt-1 flex gap-[2px] text-[11px] text-ivory/60">
        {a.weeks.map((w, i) => (
          <span key={w.start} className="w-0 flex-1 overflow-visible whitespace-nowrap">
            {w.when === "now" ? "Now" : i % 6 === 0 && a.weeks[i + 2]?.when !== "now" && a.weeks[i + 1]?.when !== "now" && w.when === "past" ? short(w.start) : ""}
          </span>
        ))}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[12px] text-ivory/70">
        <li className="flex items-center gap-2"><i aria-hidden className="h-2.5 w-2.5" style={{ background: BAR }} /> Past: lines that reported work</li>
        <li className="flex items-center gap-2"><i aria-hidden className="h-2.5 w-2.5 bg-amber" /> Now and ahead: work booked, estimated</li>
      </ul>
      <Source label="See the weeks as a table">
        <div className="grid grid-cols-2 gap-x-6 sm:grid-cols-3 lg:grid-cols-4">{a.weeks.map((w) => <span key={w.start} className="py-0.5">{say(w)}</span>)}</div>
        <p className="mt-2">100% is every one of the {a.lines} sewing lines working a normal day, every working day. Past overtime is not recorded, so past weeks stop at 100%. Booked work is what is left to sew, spread over each order's planned days; orders not entered yet are not in it.</p>
      </Source>
      {may(persona, "edit_orders") && <Button look="outline" className="mt-4" onClick={() => navigate("/app/check")}>Can we take an order?</Button>}
    </Card>
  );
}

function Lines({ records }: { records: LineRecord[] }) {
  const color = useStatusColor();
  if (!records.length) return <Card name="Sewing lines" title="Sewing lines" lead="Nothing to show yet"><Empty>It fills in from the floor reports.</Empty></Card>;
  const wide = [...records].filter((l) => l.days >= 10).sort((x, y) => y.high - y.low - (x.high - x.low))[0];
  const top = 1.5;
  const x = (n: number) => `${(Math.min(top, n) / top) * 100}%`;
  return (
    <Card name="Sewing lines" title="Sewing lines" lead={wide ? <>{wide.name} swings the most: <em className="text-amber">{pct(wide.low)} to {pct(wide.high)}</em> of its plan</> : "A few days of reports so far"}>
      <div className="thin-scroll mt-4 overflow-x-auto" tabIndex={0} role="region" aria-label="Sewing lines table">
        <table className="w-full min-w-[560px] text-left text-[13px]">
          <thead className="mono !text-[10.5px] text-ivory/60">
            <tr>
              {["Line", "Pieces a day", "Of plan", "Usual range", "Rejects", "Stopped"].map((h) => (
                <th key={h} scope="col" className={`pb-2 pr-3 font-normal ${h === "Usual range" ? "w-[38%]" : ""}`}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {records.map((l) => {
              const tone: Status = l.ofPlan < 0.9 ? "risk" : l.ofPlan < 0.97 ? "warn" : "ok";
              return (
                <tr key={l.id} className="border-t hair-dark">
                  <th scope="row" className="whitespace-nowrap py-2 pr-3 font-normal">{l.name}</th>
                  <td className="py-2 pr-3 font-mono text-[12px]">{fmt(l.perDay)}</td>
                  <td className="py-2 pr-3 font-mono text-[12px]" style={{ color: color(tone) }}>{pct(l.ofPlan)}</td>
                  <td className="py-2 pr-3">
                    <span className="sr-only">{pct(l.low)} to {pct(l.high)}</span>
                    <div aria-hidden title={`${pct(l.low)} to ${pct(l.high)} of plan on most days`} className="relative h-4">
                      <i className="absolute inset-x-0 top-1/2 h-px" style={{ background: SOFT }} />
                      <i className="absolute top-[4px] h-2 rounded-full" style={{ left: x(l.low), width: `calc(${x(l.high)} - ${x(l.low)})`, background: BAR }} />
                      <i className="absolute inset-y-0 w-px bg-ivory/70" style={{ left: x(1) }} />
                      <i className="absolute top-[2px] h-3 w-3 -translate-x-1/2 rounded-full border-2 border-coal" style={{ left: x(l.ofPlan), background: color(tone) }} />
                    </div>
                  </td>
                  <td className="py-2 pr-3 font-mono text-[12px]">{(l.rejects * 100).toFixed(1)}%</td>
                  <td className="whitespace-nowrap py-2 font-mono text-[12px]">{hours(l.stopped)} h</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-[12px] text-ivory/60">Bar: eight days in ten fall inside it. Dot: the average. Thin line: exactly on plan.</p>
      <Source label="How is this counted?">
        A line's good pieces against its share of that order's daily plan, so a hard style and an easy one can be compared. Lines are listed by name, not ranked: crew, machines and style changes differ. A low line is a question to ask, not a verdict.
      </Source>
    </Card>
  );
}

function Stops({ stops }: { stops: Found["stops"] }) {
  if (!stops.length) return <Card name="Why lines stopped" title="Why lines stopped" lead="No stops reported"><Empty>Operators enter downtime and its reason with the daily report.</Empty></Card>;
  const all = total(stops.map((s) => s.minutes));
  return (
    <Card name="Why lines stopped" title="Why lines stopped" lead={<>{stops[0].reason}: <em className="text-amber">{pct(stops[0].minutes / all)}</em> of {hours(all)} hours</>}>
      <ul className="mt-4 space-y-3 text-[13px]">
        {stops.map((s) => (
          <li key={s.reason}>
            <span className="flex justify-between gap-3">
              {s.reason} <span className="whitespace-nowrap font-mono text-[12px]">{hours(s.minutes)} h</span>
            </span>
            <i aria-hidden className="mt-1 block h-2 rounded-r-[3px]" style={{ width: `${(s.minutes / stops[0].minutes) * 100}%`, background: BAR }} />
          </li>
        ))}
      </ul>
      <p className="mt-4 text-[12px] text-ivory/60">As the operators reported it, added over all sewing lines.</p>
    </Card>
  );
}

function Suppliers({ list }: { list: Found["suppliers"] }) {
  const color = useStatusColor();
  const worst = [...list].filter((s) => s.kept < s.deliveries).sort((a, b) => a.kept / a.deliveries - b.kept / b.deliveries)[0];
  if (!list.length) return <Card name="Suppliers" title="Supplier promises" lead="Nothing to show yet"><Empty>A supplier is listed once a promised delivery has fully arrived.</Empty></Card>;
  return (
    <Card name="Suppliers" title="Supplier promises" lead={worst ? <>{worst.name} missed its first date on <em className="text-amber">{worst.deliveries - worst.kept} of {worst.deliveries}</em> deliveries</> : "Every first date was kept"}>
      <ul className="mt-4 space-y-4 text-[13.5px]">
        {list.map((s) => {
          const share = s.kept / s.deliveries;
          return (
            <li key={s.id}>
              <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                {s.name}
                <span className="font-mono text-[12px]">{pct(share)} kept · {s.kept} of {s.deliveries}</span>
              </span>
              <span aria-hidden className="mt-1.5 flex h-2 gap-[2px]">
                <i className="rounded-l-[3px]" style={{ width: pct(share), background: BAR }} />
                {share < 1 && <i className="flex-1 rounded-r-[3px]" style={{ background: color("warn") }} />}
              </span>
              <span className="mt-1 block text-[12px] text-ivory/65">
                {s.kept < s.deliveries && `When late, ${s.lateBy.toFixed(1)} working days on average. `}
                {s.buyerChose > 0 ? `The buyer chose them for ${s.buyerChose} of these.` : "Chosen by us."}
              </span>
            </li>
          );
        })}
      </ul>
      <Source label="How is this counted?">A date is kept when everything had arrived by the first date the supplier gave. A later, revised date does not count as kept.</Source>
    </Card>
  );
}

function Late({ list }: { list: LateOrder[] }) {
  const navigate = useNavigate();
  const { persona } = useWorld();
  if (!list.length) return <Card name="Cost of late orders" title="What late orders cost" lead="No late order has needed a plan"><Empty>When the manager approves a way out, its added cost is counted here.</Empty></Card>;
  const cost = total(list.map((o) => o.cost));
  const buyer = list.filter((o) => o.side === "buyer" && o.cost > 0);
  const sides = [["Supplier chosen by the buyer", total(buyer.map((o) => o.cost))], ["Our own delays", total(list.filter((o) => o.side === "factory").map((o) => o.cost))], ["Not recorded", total(list.filter((o) => !o.side).map((o) => o.cost))]] as const;
  const never = buyer.filter((o) => o.asked === null);
  const paid = total(list.map((o) => o.paid ?? 0));
  const most = Math.max(1, ...sides.map(([, n]) => n));
  return (
    <Card name="Cost of late orders" title="What late orders cost" lead={never.length ? <><em className="text-amber">{usd(total(never.map((o) => o.cost)))}</em> followed a delay by a supplier the buyer chose, and was never raised with them</> : <>{usd(cost)} over {list.length} {list.length === 1 ? "order" : "orders"}</>}>
      <dl className="mt-4 grid gap-x-6 gap-y-3 text-[13px] sm:grid-cols-2">
        {sides.filter(([, n]) => n > 0).map(([name, n]) => (
          <div key={name}>
            <dt className="text-ivory/70">{name}</dt>
            <dd className="font-mono text-[15px]">{usd(n)}</dd>
            <dd aria-hidden className="mt-1 h-2 rounded-r-[3px]" style={{ width: `${(n / most) * 100}%`, background: BAR }} />
          </div>
        ))}
      </dl>
      <p className="mt-4 text-[13px] leading-relaxed text-ivory/75">
        In all {usd(cost)}, about {fmt(inWages(cost))} monthly minimum wages, and {fmt(Math.round(total(list.map((o) => o.kg))))} kg of goods flown. Buyers agreed to pay {usd(paid)} of the {usd(total(list.map((o) => o.asked ?? 0)))} they were asked for.
      </p>
      <div className="thin-scroll mt-4 max-h-[300px] overflow-auto" tabIndex={0} role="region" aria-label="Late orders table">
        <table className="w-full min-w-[480px] text-left text-[12.5px]">
          <thead className="mono !text-[10.5px] text-ivory/60">
            <tr>{["Order", "Decided", "Late", "Delay from", "Added", "Buyer's share"].map((h) => <th key={h} scope="col" className="pb-2 pr-3 font-normal">{h}</th>)}</tr>
          </thead>
          <tbody>
            {list.map((o) => (
              <tr key={o.po + o.decided} className="border-t hair-dark">
                <th scope="row" className="py-2 pr-3 font-normal">
                  <button type="button" onClick={() => navigate(`/app/order/${o.po}`)} className="whitespace-nowrap font-mono text-amber underline-offset-4 hover:underline">{o.po}</button>
                </th>
                <td className="whitespace-nowrap py-2 pr-3">{short(o.decided)}</td>
                <td className="whitespace-nowrap py-2 pr-3">{o.days === null ? "—" : `${o.days} ${o.days === 1 ? "day" : "days"}`}</td>
                <td className="py-2 pr-3">{o.side === "buyer" ? "Buyer's supplier" : o.side === "factory" ? "Us" : "Not recorded"}</td>
                <td className="py-2 pr-3 font-mono">{usd(o.cost)}</td>
                <td className="py-2 font-mono">{o.paid !== null ? (o.paid ? usd(o.paid) : "Refused") : o.asked !== null ? "Asked" : o.side === "buyer" && o.cost > 0 ? "Not asked" : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Source label="Where do these come from?">
        Added freight or overtime of each plan the manager approved in the last {WEEKS_BACK} weeks, with the contributing delay kept from that day. Who should bear it is not assessed. {MINIMUM_WAGE.source} It shows the size of the sum; it does not say the money would go to wages.
        {persona.role === "merchandiser" && " Only your own orders are counted."}
      </Source>
    </Card>
  );
}
