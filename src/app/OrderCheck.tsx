/* "Can we take this order?" Asked before a yes is given to the buyer. The load
   comes from the whole factory, so a merchandiser sees totals and no one
   else's orders. Nothing here is saved. */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router";
import { fmt, useStatusColor } from "../components/panels";
import { Button, Field, Problem, Source, inputClass } from "../ui/controls";
import { AFTER_SEWING, LEGAL_LOAD, REGULAR_HOURS, checkOrder, type Answer, type Load } from "../../server/domain/capacity.js";
import { dayName } from "../../server/domain/format.js";
import { LEGAL_MAX_HOURS } from "../../server/domain/options.js";
import { may } from "../../server/domain/permissions.js";
import type { Status } from "../data";
import { call } from "./api";
import { useWorld } from "./world";

export type Wanted = { factoryId: string; qty: string; exFactoryDate: string };

const VERDICT: Record<Answer["verdict"], { title: string; tone: Status }> = {
  normal: { title: "Yes, in normal hours", tone: "ok" },
  overtime: { title: "Only with overtime", tone: "warn" },
  over_limit: { title: `Above the set limit (${LEGAL_MAX_HOURS} hours a day)`, tone: "risk" },
};
const pct = (n: number) => Math.round(n * 100);
const toneOf = (load: number): Status => (load > LEGAL_LOAD + 1e-6 ? "risk" : load > 1 + 1e-6 ? "warn" : "ok");

export default function OrderCheck() {
  const { state, persona, today, calendar } = useWorld();
  const { factories } = state.rows;
  const navigate = useNavigate();
  const color = useStatusColor();
  const [factoryId, setFactory] = useState(factories[0]?.id ?? "");
  const [qty, setQty] = useState("");
  const [rate, setRate] = useState<string | null>(null);
  const [from, setFrom] = useState(() => calendar.addWorkingDays(today, 10));
  const [exFactory, setExFactory] = useState("");
  const query = useQuery({ queryKey: ["load", persona.id, factoryId], queryFn: () => call<Load>(persona.id, `/load?factory=${encodeURIComponent(factoryId)}`), enabled: !!factoryId, refetchInterval: 15_000 });

  if (!may(persona, "edit_orders")) return <p className="border hair-dark bg-coal p-6 text-ivory/70">Only the manager and merchandisers check a new order.</p>;
  if (!factories.length) return <p className="border hair-dark bg-coal p-6 text-ivory/70">Add a factory and its lines in Setup first.</p>;

  const load = query.data;
  const perLine = Number(rate ?? load?.perLine ?? "");
  const pieces = Number(qty);
  const problem = exFactory && !calendar.isWorkingDay(exFactory) ? `${dayName(exFactory)} is a day off.` : from && from < today ? "Sewing cannot start in the past." : exFactory && exFactory <= from ? "The goods cannot leave before sewing starts." : null;
  const whole = Number.isInteger(pieces) && pieces > 0 && Number.isInteger(perLine) && perLine > 0;
  const answer = load && whole && from && exFactory && !problem ? checkOrder(load, calendar, { qty: pieces, perLine, from, exFactory }) : null;

  return (
    <div className="grid gap-3 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)]">
      <section className="space-y-4 self-start border hair-dark bg-coal p-5">
        <div>
          <Link to="/app/order" className="mono !text-[11px] text-amber">
            ← Orders
          </Link>
          <h2 className="display mt-2 text-[2rem] leading-none">Can we take this order?</h2>
          <p className="mt-2 text-[13px] text-ivory/65">Check before you say yes to the buyer. Nothing is saved.</p>
        </div>
        <Field label="Factory">
          {(id) => (
            <select id={id} className={inputClass} value={factoryId} onChange={(e) => { setFactory(e.target.value); setRate(null); }}>
              {factories.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Pieces">{(id) => <input id={id} type="number" min="1" className={inputClass} value={qty} onChange={(e) => setQty(e.target.value)} />}</Field>
        <Field label="Pieces one line sews a day" hint={load?.perLine ? `This factory's lines have averaged ${fmt(load.perLine)}. A harder style is slower.` : "No floor reports yet, so enter your own figure."}>
          {(id) => <input id={id} type="number" min="1" className={inputClass} value={rate ?? load?.perLine ?? ""} onChange={(e) => setRate(e.target.value)} />}
        </Field>
        <Field label="Sewing can start">{(id) => <input id={id} type="date" min={today} className={inputClass} value={from} onChange={(e) => setFrom(e.target.value)} />}</Field>
        <Field label="Ex-factory date the buyer wants">{(id) => <input id={id} type="date" min={today} className={inputClass} value={exFactory} onChange={(e) => setExFactory(e.target.value)} />}</Field>
        {problem && <Problem>{problem}</Problem>}
        {query.isError && <Problem>{query.error.message}</Problem>}
        {load && !load.lines && <Problem>This factory has no sewing lines. The manager adds them in Setup.</Problem>}
      </section>

      <section aria-label="Answer" aria-live="polite" className="border hair-dark bg-coal p-5">
        <p className="mono text-amber">Answer · Estimated</p>
        <p className="mt-1 text-[12.5px] text-ivory/65">Checks sewing capacity only. Cutting, finishing, packing and washing are not checked.</p>
        {!answer ? (
          <p className="mt-3 text-[14px] text-ivory/70">Enter the pieces and the date to see each week's load.</p>
        ) : (
          <>
            <p className="display mt-2 text-[2.6rem] leading-none" style={{ color: color(VERDICT[answer.verdict].tone) }}>
              {VERDICT[answer.verdict].title}
            </p>
            <dl className="mt-4 grid gap-3 text-[13.5px] sm:grid-cols-2">
              {([["Earliest date in normal hours", answer.earliest.normal], [`Earliest with overtime to the limit`, answer.earliest.overtime]] as const).map(([label, date]) => (
                <div key={label}>
                  <dt className="mono !text-[11px] text-ivory/60">{label}</dt>
                  <dd className="display mt-1 text-[1.6rem] leading-none">{date ? dayName(date) : "Beyond a year"}</dd>
                </div>
              ))}
            </dl>
            <Weeks answer={answer} />
            {load!.uncounted > 0 && <p className="mt-3 text-[12.5px]" style={{ color: color("warn") }}>{load!.uncounted} {load!.uncounted === 1 ? "order is" : "orders are"} not counted, because no pace is known for {load!.uncounted === 1 ? "it" : "them"}.</p>}
            <Source label="How is this worked out?">
              {fmt(pieces)} pieces ÷ {fmt(perLine)} a day is {fmt(Math.ceil(answer.needs))} line-days. The factory has {load!.lines} sewing lines. Work already booked is what is left to sew on each order, spread over its planned days. Normal is {REGULAR_HOURS} hours; {pct(LEGAL_LOAD)}% is {LEGAL_MAX_HOURS} hours, the limit set here; confirm it with your compliance team. The goods leave {AFTER_SEWING} working days after sewing. Cutting, finishing, packing, style changes and the yearly overtime average are not counted.
            </Source>
            <Button className="mt-5" look={answer.verdict === "over_limit" ? "quiet" : "primary"} onClick={() => navigate("/app/new", { state: { factoryId, qty, exFactoryDate: exFactory } satisfies Wanted })}>
              Enter this order
            </Button>
          </>
        )}
      </section>
    </div>
  );
}

function Weeks({ answer }: { answer: Answer }) {
  const color = useStatusColor();
  const top = Math.max(1.5, ...answer.weeks.map((w) => w.after));
  return (
    <table className="mt-6 w-full text-left text-[13px]">
      <caption className="mono mb-2 text-left !text-[11px] text-ivory/60">Sewing load by week, against normal hours<span className="hidden sm:inline">. Thin line: normal. Red line: the set limit, {LEGAL_MAX_HOURS} hours</span></caption>
      <thead className="mono !text-[10.5px] text-ivory/55">
        <tr>
          <th scope="col" className="pb-2 font-normal">Week from</th>
          <th scope="col" className="pb-2 font-normal">Now</th>
          <th scope="col" className="pb-2 font-normal">With it</th>
          <th scope="col" className="hidden w-1/2 pb-2 font-normal sm:table-cell">
            <span className="sr-only">Chart</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {answer.weeks.slice(0, 16).map((w) => {
          const tone = color(toneOf(w.after));
          return (
            <tr key={w.start} className="border-t hair-dark">
              <th scope="row" className="py-2 pr-2 font-normal">{dayName(w.start).replace(/^\w+ /, "")}</th>
              <td className="py-2 pr-2 font-mono text-[12px] text-ivory/70">{pct(w.before)}%</td>
              <td className="py-2 pr-2 font-mono text-[12px]" style={{ color: tone }}>
                {pct(w.after)}%
                <span className="block font-sans text-[11.5px]">{{ ok: "Normal", warn: "Overtime", risk: "Over the limit" }[toneOf(w.after)]}</span>
              </td>
              <td className="hidden py-2 sm:table-cell" aria-hidden>
                <div className="relative h-5 bg-ivory/[0.06]">
                  <i className="absolute inset-y-0 left-0" style={{ width: `${(w.after / top) * 100}%`, background: tone, opacity: 0.85 }} />
                  <i className="absolute inset-y-0 left-0 bg-ivory/45" style={{ width: `${(Math.min(w.before, w.after) / top) * 100}%` }} />
                  <i className="absolute -inset-y-1 w-px bg-ivory/70" style={{ left: `${(1 / top) * 100}%` }} />
                  <i className="absolute -inset-y-1 w-[2px]" style={{ left: `${(LEGAL_LOAD / top) * 100}%`, background: color("risk") }} />
                </div>
              </td>
            </tr>
          );
        })}
      </tbody>
      {answer.weeks.length > 16 && <tfoot><tr><td colSpan={4} className="pt-2 text-[12px] text-ivory/55">and {answer.weeks.length - 16} more weeks</td></tr></tfoot>}
    </table>
  );
}
