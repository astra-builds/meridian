/* What if something goes wrong? A supposed event, tried on every open order in
   the browser. Nothing is sent to the server and nothing is saved, and every
   result says it is hypothetical. The arithmetic is in server/domain/disruption.ts. */
import { useMemo, useState } from "react";
import { Link } from "react-router";
import { fmt, useStatusColor } from "../components/panels";
import { Field, Kpi, Source, inputClass } from "../ui/controls";
import { MOST_BUFFER, MOST_DAYS, bufferOf, protectFirst, tryDisruption, type Disruption, type Loss, type Protection, type Tried, type Trial } from "../../server/domain/disruption.js";
import { dayName, usd } from "../../server/domain/format.js";
import { useWorld } from "./world";

const days = (n: number) => `${fmt(n)} working ${n === 1 ? "day" : "days"}`;
const orders = (n: number) => `${fmt(n)} ${n === 1 ? "order" : "orders"}`;
const whole = (text: string, low: number, high: number) => (/^\d+$/.test(text.trim()) && Number(text) >= low && Number(text) <= high ? Number(text) : null);

type Draft = { factoryId: string; kind: Loss["kind"] | ""; amount: string; days: string; supplierId: string; late: string };
const BLANK: Draft = { factoryId: "", kind: "", amount: "50", days: "10", supplierId: "", late: "3" };

export default function Disruptions() {
  const { state, persona, items, today } = useWorld();
  const { rows } = state;
  const [draft, setDraft] = useState<Draft>(BLANK);
  const set = (change: Partial<Draft>) => setDraft((d) => ({ ...d, ...change }));
  const lines = Math.max(1, ...rows.factories.filter((f) => !draft.factoryId || f.id === draft.factoryId).map((f) => rows.lines.filter((l) => l.factoryId === f.id && l.stage === "sewing").length));

  const lasts = whole(draft.days, 1, MOST_DAYS);
  const amount = draft.kind === "percent" ? whole(draft.amount, 0, 100) : draft.kind === "lines" ? whole(draft.amount, 1, lines) : 0;
  const late = whole(draft.late, 1, MOST_DAYS);
  const wrong = (!!draft.kind && (lasts === null || amount === null)) || (!!draft.supplierId && late === null);
  const asked = !!draft.kind || !!draft.supplierId;

  const event = useMemo<Disruption>(
    () => ({
      factoryId: draft.factoryId || null,
      loss: !wrong && draft.kind ? { kind: draft.kind, amount: amount!, days: lasts! } : null,
      supplier: !wrong && draft.supplierId ? { id: draft.supplierId, days: late! } : null,
    }),
    [draft.factoryId, draft.kind, draft.supplierId, amount, lasts, late, wrong],
  );
  const open = useMemo(() => items.map((i) => i.order), [items]);
  const buffers = useMemo(() => new Map(items.map((i) => [i.order.id, bufferOf(i.health, i.order, today)])), [items, today]);
  const trial = useMemo(() => tryDisruption(rows, open, today, event), [rows, open, today, event]);

  /* A merchandiser sees only their own orders, so cannot share out a whole factory. */
  const sharesOut = persona.role === "manager";
  const protection = useMemo(() => (sharesOut ? protectFirst(rows, open, today, event) : null), [sharesOut, rows, open, today, event]);

  if (!items.length) return <p className="border hair-dark bg-coal p-6 text-[14px] text-ivory/70">There are no open orders to try this on.</p>;
  return (
    <div className="space-y-3">
      <p className="border border-dashed border-amber px-4 py-3 text-[14px]">
        <b className="font-medium text-amber">Hypothetical.</b> Nothing here has happened and nothing is saved.
      </p>

      <section aria-label="What goes wrong" className="border hair-dark bg-coal p-5">
        <p className="mono text-amber">What goes wrong?</p>
        <div className="mt-4 grid items-start gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Field label="Factory">
            {(id) => (
              <select id={id} className={inputClass} value={draft.factoryId} onChange={(e) => set({ factoryId: e.target.value })}>
                <option value="">All factories</option>
                {rows.factories.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label="Output">
            {(id) => (
              <select id={id} className={inputClass} value={draft.kind} onChange={(e) => set({ kind: e.target.value as Draft["kind"], amount: e.target.value === "lines" ? "2" : "50" })}>
                <option value="">Normal</option>
                <option value="percent">Cut, such as a gas or power shortage</option>
                <option value="lines">Sewing lines stopped</option>
                <option value="closed">Factory closed</option>
              </select>
            )}
          </Field>
          {draft.kind === "percent" && (
            <Field label="Output left (%)" hint="All four stages slow by the same share" error={amount === null ? "A whole number from 0 to 100" : null}>
              {(id) => <input id={id} inputMode="numeric" className={inputClass} value={draft.amount} onChange={(e) => set({ amount: e.target.value })} />}
            </Field>
          )}
          {draft.kind === "lines" && (
            <Field label="Lines stopped" hint="Slows sewing alone, shared by every order" error={amount === null ? `A whole number from 1 to ${lines}` : null}>
              {(id) => <input id={id} inputMode="numeric" className={inputClass} value={draft.amount} onChange={(e) => set({ amount: e.target.value })} />}
            </Field>
          )}
          {draft.kind && (
            <Field label="For how many working days" hint={`From ${dayName(today)}. Fridays and holidays are not counted`} error={lasts === null ? `A whole number from 1 to ${MOST_DAYS}` : null}>
              {(id) => <input id={id} inputMode="numeric" className={inputClass} value={draft.days} onChange={(e) => set({ days: e.target.value })} />}
            </Field>
          )}
        </div>
        <div className="mt-4 grid items-start gap-3 border-t hair-dark pt-4 sm:grid-cols-2 xl:grid-cols-4">
          <Field label="Late supplier">
            {(id) => (
              <select id={id} className={inputClass} value={draft.supplierId} onChange={(e) => set({ supplierId: e.target.value })}>
                <option value="">Everyone keeps their date</option>
                {rows.suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
          {draft.supplierId && (
            <Field label="Working days late" hint="Moves every promise of theirs still to come" error={late === null ? `A whole number from 1 to ${MOST_DAYS}` : null}>
              {(id) => <input id={id} inputMode="numeric" className={inputClass} value={draft.late} onChange={(e) => set({ late: e.target.value })} />}
            </Field>
          )}
        </div>
        {asked && (
          <button type="button" onClick={() => setDraft(BLANK)} className="mono mt-4 border-b border-amber pb-0.5 !text-[11px] text-amber">
            Clear it
          </button>
        )}
      </section>

      {!asked ? <Buffers buffers={buffers} /> : wrong ? null : (
        <>
          <Result trial={trial} buffers={buffers} />
          {protection ? <Protect found={protection} /> : persona.role === "manager" && !event.factoryId && (event.loss?.kind === "percent" || event.loss?.kind === "lines") && <p className="text-[13px] text-ivory/70">Choose one factory to see what to protect first.</p>}
        </>
      )}

      <Source label="What this does not know">
        Cutting, sewing, finishing and packing run in a fixed order. Washing, printing and embroidery are not modelled. Each order is tried by itself, so orders competing for the same lines are not. Costs are added freight or overtime only.
        {persona.role === "merchandiser" && " Only your own orders are tried."}
      </Source>
    </div>
  );
}

const bufferText = (n: number | null | undefined) => (n === null || n === undefined ? "—" : n >= MOST_BUFFER ? `${MOST_BUFFER}+` : String(n));
const BUFFER_MEANS = "The buffer is how many working days the whole order could stop, starting today, and still be projected to make its booked cut-off. Fridays and holidays are not counted.";

/** Before anything goes wrong: who could stand the least. */
function Buffers({ buffers }: { buffers: Map<string, number | null> }) {
  const { items } = useWorld();
  const color = useStatusColor();
  const list = [...items].sort((a, b) => (buffers.get(a.order.id) ?? -1) - (buffers.get(b.order.id) ?? -1));
  return (
    <section aria-label="Buffers today" className="border hair-dark bg-coal p-5">
      <p className="mono text-amber">Working days each order can still lose · Estimated</p>
      <p className="mt-2 text-[13px] text-ivory/70">{BUFFER_MEANS}</p>
      <ol className="mt-4 grid gap-x-8 sm:grid-cols-2">
        {list.map((i) => {
          const n = buffers.get(i.order.id) ?? null;
          return (
            <li key={i.order.id} className="grid grid-cols-[3rem_minmax(0,1fr)_7rem] items-center gap-3 border-b hair-dark py-2 text-[13.5px]">
              <span className="display text-[1.6rem] leading-none" style={{ color: n === null ? color("risk") : n <= 3 ? color("warn") : undefined }}>{bufferText(n)}</span>
              <span className="min-w-0">
                <Link to={`/app/order/${i.po}`} className="font-mono text-[12.5px] text-amber underline-offset-4 hover:underline">{i.po}</Link>
                <span className="block truncate text-[12.5px] text-ivory/65">{i.order.style} · {i.factory}</span>
              </span>
              {n === null ? (
                <span className="text-[12px] text-ivory/70">{i.health.missesVessel ? "Misses it already" : i.health.problem ? "Cannot be calculated" : "Packed"}</span>
              ) : (
                <i aria-hidden className="h-2 rounded-r-[3px]" style={{ width: `${(Math.max(0.4, n) / MOST_BUFFER) * 100}%`, background: n <= 3 ? color("warn") : "color-mix(in oklab, var(--color-ivory) 45%, transparent)" }} />
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

const RANK = { lost: 0, already: 1, kept: 2 };
function Result({ trial, buffers }: { trial: Trial; buffers: Map<string, number | null> }) {
  const lost = trial.tried.filter((t) => t.outcome === "lost").length;
  const already = trial.tried.filter((t) => t.outcome === "already").length;
  const touched = trial.tried.filter((t) => t.outcome !== "kept" || t.later !== 0).sort((a, b) => RANK[a.outcome] - RANK[b.outcome] || (a.room ?? -99) - (b.room ?? -99));
  const same = trial.tried.length - touched.length;
  const gaps = [trial.unpriced && `${orders(trial.unpriced)} not priced: rates are missing`, trial.waiting && `${orders(trial.waiting)} can only wait for a later vessel, cost unknown`].filter(Boolean).join(" · ");
  return (
    <section aria-label="Result" aria-live="polite" className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <Kpi i={0} label="Would miss the vessel" value={String(lost)} sub={`of ${orders(trial.tried.length)} tried${already ? ` · ${already} would miss it anyway` : ""}`} tone={lost ? "risk" : "ok"} />
        <Kpi i={1} label="Would finish later" value={String(trial.tried.filter((t) => t.later === null || t.later > 0).length)} sub="Estimated · some still in time" tone={touched.length ? "warn" : "ok"} />
        <Kpi i={2} label="Sum of separate estimates" value={trial.priced ? usd(trial.total) : lost ? "Not known" : "—"} sub={lost ? `${orders(trial.priced)} priced${gaps ? ` · ${gaps}` : ""}` : "No order needs a way out"} tone={lost ? "risk" : undefined} />
      </div>
      <p className="text-[12.5px] text-ivory/65">The sum adds each order's own cheapest way out, if its conditions are met. It is not the best plan for the factory as a whole.</p>
      {trial.skipped.length > 0 && <p role="alert" className="text-[13px] text-amber">{trial.skipped.join(", ")} cannot be calculated and {trial.skipped.length === 1 ? "is" : "are"} left out.</p>}
      {touched.length > 0 && (
        <ol className="border hair-dark bg-coal">
          {touched.map((t) => (
            <Row key={t.order.id} t={t} buffer={buffers.get(t.order.id)} />
          ))}
        </ol>
      )}
      {same > 0 && <p className="text-[13px] text-ivory/70">{orders(same)} would finish on the same day as now.</p>}
    </section>
  );
}

function Row({ t, buffer }: { t: Tried; buffer: number | null | undefined }) {
  const { rows } = useWorld().state;
  const color = useStatusColor();
  const tone = t.outcome === "kept" ? "ok" : "risk";
  const { cost } = t;
  return (
    <li aria-label={t.order.poNumber} className="border-b hair-dark p-4 last:border-b-0">
      <div className="grid gap-x-5 gap-y-2 text-[13.5px] sm:grid-cols-2 lg:grid-cols-[minmax(0,1.3fr)_5rem_minmax(0,1.4fr)_minmax(0,1.5fr)]">
        <div className="min-w-0">
          <Link to={`/app/order/${t.order.poNumber}`} className="font-mono text-amber underline-offset-4 hover:underline">{t.order.poNumber}</Link>
          <span className="block text-[12.5px] text-ivory/65">{t.order.style} · {fmt(t.order.qty)} pieces · {rows.factories.find((f) => f.id === t.order.factoryId)?.name}</span>
        </div>
        <div>
          <span className="mono block !text-[10px] text-ivory/60">Buffer today</span>
          {bufferText(buffer)}
        </div>
        <div>
          <span className="mono block !text-[10px] text-ivory/60">Finish · Estimated</span>
          {t.before.projected.likely ? dayName(t.before.projected.likely) : "No date"} → {t.after.projected.likely ? dayName(t.after.projected.likely) : "no date"}
          <span className="block" style={{ color: color(tone) }}>
            {t.outcome === "already" ? "Misses the vessel with or without this" : t.room === null ? "Misses the vessel" : t.outcome === "lost" ? (t.room < 0 ? `${days(-t.room)} after the cut-off` : "The sea part misses the vessel") : t.room === 0 ? "On the day of the cut-off" : `${days(t.room)} before the cut-off`}
          </span>
        </div>
        <div>
          <span className="mono block !text-[10px] text-ivory/60">Cheapest way out</span>
          {cost.kind === "none" ? (
            <span className="text-ivory/70">None needed</span>
          ) : cost.kind === "priced" ? (
            <>
              {cost.option.title} <b className="font-medium">+{usd(cost.amount)}</b>
              <span className="block text-[12px] text-ivory/65">Estimate for this order, if its conditions are met</span>
            </>
          ) : cost.kind === "unpriced" ? (
            <span style={{ color: color("warn") }}>Not priced: {cost.missing.join(", ")} missing</span>
          ) : (
            <span style={{ color: color("warn") }}>Wait for a later vessel, discount unknown</span>
          )}
        </div>
      </div>
      <Source label="Show the working">
        <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-[5.5rem_minmax(0,1fr)]">
          {t.working.map((l) => (
            <div key={l.label} className="contents">
              <dt className="mono !text-[10px] text-ivory/60">{l.label}</dt>
              <dd className="mb-1 sm:mb-0">{l.text}</dd>
            </div>
          ))}
        </dl>
      </Source>
    </li>
  );
}

/* A rule to think with. It advises; it moves nothing. */
function Protect({ found }: { found: Protection }) {
  const color = useStatusColor();
  const { equal, first, sequence } = found;
  const of = (t: Trial, id: string) => t.tried.find((x) => x.order.id === id);
  const lost = (t: Trial) => t.tried.filter((x) => x.outcome === "lost").map((x) => x.order.poNumber);
  const [was, now] = [lost(equal), lost(first)];
  const names = (list: string[]) => list.join(", ");
  const moved = now.filter((po) => !was.includes(po));
  const lead =
    now.length < was.length ? (
      <>
        Protected in this order, <em className="text-amber">{now.length ? `${orders(now.length)} would miss instead of ${was.length}` : `no order would miss its vessel, instead of ${was.length}`}</em>
      </>
    ) : !was.length && !now.length ? (
      "No order would miss its vessel either way"
    ) : (
      <>
        No fewer orders missed{moved.length > 0 && <em className="text-amber">: the miss moves to {names(moved)}</em>}
      </>
    );
  return (
    <section aria-label="What to protect first" className="border hair-dark bg-coal p-5">
      <p className="mono text-amber">What to protect first · a simple rule</p>
      <p className="display mt-2 text-[1.5rem] leading-tight">{lead}</p>
      <p className="mt-2 text-[13px] text-ivory/70">What output is left goes to the order with the smallest buffer, then the next. Every other order waits longer for it. This advises; it moves nothing.</p>
      <div className="thin-scroll mt-4 overflow-x-auto" tabIndex={0} role="region" aria-label="Cut equally or protected">
        <table className="w-full min-w-[560px] text-left text-[13px]">
          <thead className="mono !text-[10px] text-ivory/60">
            <tr>{["First to last", "Buffer today", "Output it keeps", "Finish if cut equally", "Finish if protected"].map((h) => <th key={h} scope="col" className="pb-2 pr-4 font-normal">{h}</th>)}</tr>
          </thead>
          <tbody>
            {sequence.map(({ order, buffer, part }, i) => (
              <tr key={order.id} className="border-t hair-dark align-top">
                <th scope="row" className="py-2 pr-4 font-mono font-normal text-amber">{i + 1}. {order.poNumber}</th>
                <td className="py-2 pr-4">{bufferText(buffer)}</td>
                <td className="py-2 pr-4">{Math.round(part * 100)}%</td>
                {[equal, first].map((t, k) => {
                  const x = of(t, order.id);
                  const finish = x?.after.projected.likely;
                  return (
                    <td key={k} className="py-2 pr-4">
                      {finish ? dayName(finish) : "No date"}
                      <span className="block text-[12px]" style={{ color: color(x?.outcome === "kept" ? "ok" : "risk") }}>
                        {x?.outcome === "kept" ? (x.later ? `${days(x.later)} later, in time` : "As now") : x?.outcome === "already" ? "Misses either way" : "Misses the vessel"}
                      </span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {(equal.priced > 0 || first.priced > 0 || equal.unpriced > 0 || first.unpriced > 0) && (
        <p className="mt-3 text-[13px] text-ivory/75">
          Sum of separate estimates: {sumText(equal)} if cut equally, {sumText(first)} if protected.
        </p>
      )}
      <Source label="How far can this be trusted?">
        It was checked on 32 made-up output cuts of Meridian's sample data, against every possible order of priority. It missed no more orders than the best of them. In 17 of the 32 no order was missed either way, so those show little. It does not look for the lowest cost, try mixed splits, or know which customer matters most. It assumes output can move between orders with no changeover loss and that any line can sew any style.
      </Source>
    </section>
  );
}
const sumText = (t: Trial) => {
  const gaps = t.unpriced + t.waiting;
  if (!t.priced && !gaps) return "none needed";
  return `${t.priced ? usd(t.total) : "not known"}${gaps ? ` with ${orders(gaps)} not priced` : ""}`;
};
