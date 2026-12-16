/* The Orders list beside one order's workspace. */
import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Link, useNavigate, useParams } from "react-router";
import { Chip, OrdersPanel, fmt, useStatusColor } from "../components/panels";
import { STAGES } from "../data";
import { Button, Field, Source, inputClass } from "../ui/controls";
import { dayName } from "../../server/domain/format.js";
import { arriveByText } from "../../server/domain/health.js";
import { STAGE_KEYS } from "../../shared/enums.js";
import { can, may } from "../../server/domain/permissions.js";
import Causes, { CostRequest } from "./Causes";
import DecisionPanel from "./DecisionPanel";
import Dependencies from "./Dependencies";
import Evidence from "./Evidence";
import Options from "./Options";
import Shipping from "./Shipping";
import { nameOf, panelOrder, stamp, useWorld, type Item } from "./world";

const HIDDEN_FROM_FLOOR = new Set(["rate", "decision", "email", "condition", "reply", "cost"]);

export default function OrderPage() {
  const { items, shipped, older, persona } = useWorld();
  const { po } = useParams();
  const navigate = useNavigate();
  /* With no order in the address the page opens on the most urgent one, then stays there: a refresh can change the ranking under someone who is typing. */
  const [held, setHeld] = useState<string>();
  const current = [...items, ...shipped].find((i) => i.po === (po ?? held)) ?? (po ? undefined : items[0]);
  if (current && current.po !== held) setHeld(current.po);
  const [past, setPast] = useState(!!current?.health.closed);
  const list = past ? shipped : items;
  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)]">
      {/* on a phone the list and the order are two steps, not one long page */}
      <div className={`min-h-[280px] ${po ? "hidden lg:block" : ""}`}>
        {may(persona, "edit_orders") && (
          <div className="mb-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
            <Button onClick={() => navigate("/app/check")}>Can we take it?</Button>
            <Button look="outline" onClick={() => navigate("/app/new")}>
              New order
            </Button>
          </div>
        )}
        {(shipped.length > 0 || older > 0) && (
          <div className="mono mb-3 flex border hair-dark" role="group" aria-label="Which orders">
            {[false, true].map((p) => (
              <button key={String(p)} type="button" aria-pressed={past === p} onClick={() => setPast(p)} className={`flex-1 px-3 py-2.5 !text-[11px] transition-colors ${past === p ? "bg-ivory text-ink" : "text-ivory/65 hover:text-ivory"}`}>
                {p ? `Shipped · ${shipped.length}` : `In hand · ${items.length}`}
              </button>
            ))}
          </div>
        )}
        <OrdersPanel tools key={String(past)} orders={list.map(panelOrder)} selected={current?.po} onSelect={(id) => navigate(`/app/order/${id}`)} />
        {past && older > 0 && <Older count={older} open={(id) => navigate(`/app/order/${id}`)} />}
      </div>
      <AnimatePresence mode="wait">
        {current ? (
          <motion.div key={current.po} initial={{ opacity: 0, x: 18 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }} className={`min-w-0 space-y-3 ${po ? "" : "hidden lg:block"}`}>
            {po && (
              <Link to="/app/order" className="mono block !text-[11px] text-amber lg:hidden">
                ← All orders
              </Link>
            )}
            <Workspace item={current} />
          </motion.div>
        ) : (
          <p className="border hair-dark bg-coal p-6 text-ivory/70">{items.length ? "Order not found. It may belong to someone else." : "No orders yet."}</p>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Orders shipped long ago stay out of the lists; their PO number still opens them. */
function Older({ count, open }: { count: number; open: (po: string) => void }) {
  const [po, setPo] = useState("");
  return (
    <form
      className="mt-3 flex items-end gap-2 border hair-dark bg-coal p-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (po.trim()) open(po.trim());
      }}
    >
      <div className="min-w-0 flex-1">
        <Field label={`${fmt(count)} shipped earlier · open by PO number`}>{(id) => <input id={id} className={inputClass} value={po} onChange={(e) => setPo(e.target.value)} />}</Field>
      </div>
      <Button type="submit" look="outline">
        Open
      </Button>
    </form>
  );
}

function Workspace({ item }: { item: Item }) {
  const { persona, state } = useWorld();
  const color = useStatusColor();
  const { order, health, status } = item;
  const money = can(persona, "see_money", order);
  const shipment = state.rows.shipments.find((s) => s.orderId === order.id);
  const events = state.rows.events
    .filter((e) => e.orderId === order.id && !(persona.role === "operator" && HIDDEN_FROM_FLOOR.has(e.type)))
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
  const { likely, best, worst } = health.projected;

  return (
    <>
      <section className="border hair-dark bg-coal">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b hair-dark p-5">
          <div>
            <p className="mono text-ivory/60">
              {item.buyer} · {order.style}
            </p>
            <h2 className="display mt-1 whitespace-nowrap text-[2.8rem] leading-none">{item.po}</h2>
            <p className="mt-2 text-[14px] text-ivory/70">
              {fmt(order.qty)} pcs · {item.factory} · ex-factory {dayName(order.exFactoryDate)}
            </p>
            {!health.closed && can(persona, "edit_orders", order) && (
              <Link to={`/app/order/${item.po}/edit`} className="mono mt-2 inline-block !text-[11px] text-amber underline-offset-4 hover:underline">
                Edit this order
              </Link>
            )}
          </div>
          <div className="text-right">
            {!health.closed && <Chip s={status} />}
            {health.closed ? (
              <>
                <p className="display mt-1 text-[2.4rem] leading-none">Shipped</p>
                <p className="mono mt-1 text-ivory/60">{fmt(health.shipped)} of {fmt(order.qty)} pieces</p>
              </>
            ) : health.problem ? (
              <p className="mono mt-2 text-ivory/70">Cannot be calculated</p>
            ) : health.slipDays > 0 || !likely ? (
              <>
                <p className="display mt-1 text-[3.2rem] leading-none" style={{ color: color(status) }}>
                  {likely ? `+${health.slipDays} ${health.slipDays === 1 ? "day" : "days"}` : "No date"}
                </p>
                <p className="mono text-ivory/60">Projected slip · Estimated</p>
              </>
            ) : (
              <p className="mono mt-2 text-ivory/60">{status === "ok" ? "On plan" : "Being watched"}</p>
            )}
          </div>
        </div>

        {/* four stage bars, never one average (invariant 1) */}
        <div className="grid grid-cols-2 gap-x-6 gap-y-3 border-b hair-dark p-5 sm:grid-cols-4">
          {health.stages.map((s, i) => {
            const name = STAGES[STAGE_KEYS.indexOf(s.stage)];
            return (
              <div key={name}>
                <div className="flex items-baseline justify-between">
                  <span className="mono !text-[11px] text-ivory/65">{name}</span>
                  <span className="font-mono text-[12px] text-ivory/85">{s.pct}%</span>
                </div>
                <div className="mt-1.5 h-[6px] bg-ivory/10">
                  <motion.i initial={{ width: 0 }} animate={{ width: `${s.pct}%` }} transition={{ duration: 0.8, delay: 0.1 + i * 0.08 }} className="block h-full" style={{ background: s.pct >= 100 ? "color-mix(in oklab, var(--color-ivory) 55%, transparent)" : color(status) }} />
                </div>
                <Source label={`${fmt(s.good)} pcs`}>
                  {fmt(s.good)} good of {fmt(s.target)}, summed from floor reports.
                </Source>
              </div>
            );
          })}
        </div>

        {!health.closed && <div className="grid md:grid-cols-2">
          <div className="border-b hair-dark p-5 md:border-b-0 md:border-r">
            <p className="mono text-amber">Why</p>
            {health.risks.length === 0 && <p className="mt-3 text-[14px] text-ivory/75">No rule has fired. Meridian watches pace, materials and dates.</p>}
            <ol className="mt-3 space-y-3">
              {health.risks
                .flatMap((r) => r.reasons)
                .map((r, i) => (
                  <motion.li key={r.text} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.1 + i * 0.1 }} className="flex gap-3 text-[14px] leading-snug text-ivory/85">
                    <span className="mono mt-0.5 text-ivory/55">{String(i + 1).padStart(2, "0")}</span>
                    <span>
                      {r.text}
                      <span className="mono mt-1 block !text-[10.5px] normal-case tracking-normal text-ivory/55">{r.source}</span>
                      <Evidence reference={r.evidence} health={health} />
                    </span>
                  </motion.li>
                ))}
            </ol>
          </div>
          <div className="p-5">
            <p className="mono text-amber">Projection · Estimated</p>
            <p className="display mt-2 text-[2rem] leading-none">{likely ? dayName(likely) : "Cannot be estimated"}</p>
            {likely && best && worst && (
              <p className="mt-1 text-[13px] text-ivory/70">
                Packed between {dayName(best)} and {dayName(worst)}.
              </p>
            )}
            <ul className="mt-3 space-y-1 text-[12px] leading-snug text-ivory/60">
              {health.assumptions.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
            {shipment && (
              <p className="mono mt-3 !text-[11px] normal-case tracking-normal text-ivory/70">
                {shipment.route} · {shipment.mode === "air" ? `By air, ${dayName(shipment.etd)}` : `Cut-off ${dayName(shipment.bookingCutoff)} · ETD ${dayName(shipment.etd)}`}
                {shipment.restQty && shipment.restBy && ` · ${fmt(shipment.restQty)} pcs by air, ${dayName(shipment.restBy)}`}
              </p>
            )}
          </div>
        </div>}
      </section>

      <Causes item={item} />

      {health.materials.length > 0 && <section className="border hair-dark bg-coal p-5">
        <p className="mono text-amber">Materials</p>
        <ul className="mt-3 space-y-2">
          {health.materials.map((m) => (
            <li key={m.id} className="flex flex-wrap items-baseline justify-between gap-x-4 border-b hair-dark pb-2 text-[13px] last:border-0">
              <span>
                {m.item}
                {m.colour && <span className="text-ivory/55"> · {m.colour}</span>}
              </span>
              <span className="font-mono text-[12px] text-ivory/75">
                {fmt(m.received)} of {fmt(m.required)} {m.unit} in
                {m.outstanding > 0 && <span style={{ color: color(m.shortByNeedBy > 0 ? "risk" : "warn") }}> · {m.coveredBy ? `rest promised ${dayName(m.coveredBy)}` : "rest not promised"}</span>}
                {m.arriveBy && <span className="block text-right text-ivory/60">{arriveByText(m.arriveBy)}</span>}
              </span>
            </li>
          ))}
        </ul>
      </section>}

      {!health.closed && (
        <>
          {money && <Options item={item} />}
          <Dependencies item={item} />
        </>
      )}
      {money && <DecisionPanel item={item} />}
      {money && <CostRequest item={item} />}
      <Shipping key={health.shipped} item={item} />

      <section className="border hair-dark bg-coal p-5">
        <p className="mono text-amber">Timeline</p>
        <ol className="mt-3 space-y-2">
          {events.length === 0 && <li className="text-[13px] text-ivory/60">Nothing recorded beyond the daily floor reports.</li>}
          {events.map((e) => (
            <li key={e.id} className="grid grid-cols-[6.5rem_1fr] gap-3 text-[13px] leading-snug">
              <span className="font-mono text-[11.5px] text-ivory/55">{stamp(e.occurredAt)}</span>
              <span className="text-ivory/80">
                {e.summary} <span className="text-ivory/50">· {nameOf(state.rows, e.actorId)}</span>
              </span>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}
