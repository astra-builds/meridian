/* What has left the factory. Only packed pieces can leave; a wrong entry is
   taken back with a reason and stays in the timeline. */
import { useState } from "react";
import { fmt } from "../components/panels";
import { Button, Field, inputClass } from "../ui/controls";
import { dayName } from "../../server/domain/format.js";
import { can } from "../../server/domain/permissions.js";
import { shippingOf } from "../../server/domain/shipping.js";
import { nameOf, stamp, useWorld, type Item } from "./world";

export default function Shipping({ item }: { item: Item }) {
  const { state, persona } = useWorld();
  const { live, shipped, closed } = shippingOf(state.rows, item.order);
  const ready = (item.health.stages.find((s) => s.stage === "packing")?.good ?? 0) - shipped;
  const mine = can(persona, "ship", item.order);
  if (!live.length && !(mine && ready > 0)) return null;
  return (
    <section aria-label="Shipped" className="border hair-dark bg-coal p-5">
      <p className="mono text-amber">
        Shipped · {fmt(shipped)} of {fmt(item.order.qty)}
      </p>
      {live.length > 0 && (
        <ul className="mt-3 space-y-2">
          {live.map((d) => (
            <li key={d.id} className="border-b hair-dark pb-2 text-[13px] last:border-0">
              {fmt(d.qty)} pieces by {d.mode}, {dayName(d.date)}
              {d.final && d.note && <span className="text-ivory/65"> · closed short: {d.note}</span>}
              <span className="block text-[11.5px] text-ivory/55">
                {nameOf(state.rows, d.recordedBy)}, {stamp(d.recordedAt)}
              </span>
              {mine && <TakeBack po={item.po} id={d.id} />}
            </li>
          ))}
        </ul>
      )}
      {mine && !closed && ready > 0 && <Leave item={item} ready={ready} shipped={shipped} />}
    </section>
  );
}

function Leave({ item, ready, shipped }: { item: Item; ready: number; shipped: number }) {
  const { state, run, busy, today } = useWorld();
  const shipment = state.rows.shipments.find((s) => s.orderId === item.order.id);
  /* With part booked to fly, the sea part goes first. */
  const bySea = shipment?.restQty ? item.order.qty - shipment.restQty - shipped : 0;
  const [qty, setQty] = useState(String(bySea > 0 ? Math.min(ready, bySea) : ready));
  const [mode, setMode] = useState<"sea" | "air">(shipment?.mode === "air" || (shipment?.restQty && bySea <= 0) ? "air" : "sea");
  const [date, setDate] = useState(today);
  const [final, setFinal] = useState(false);
  const [note, setNote] = useState("");
  const short = item.order.qty - shipped - Number(qty);
  return (
    <form
      className="mt-4 space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        run({ type: "ship", po: item.po, qty: Number(qty), mode, date, final: final && short > 0, note }, short <= 0 || final ? `${item.po} shipped and closed` : "Departure recorded");
      }}
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Pieces that left" hint={`${fmt(ready)} packed and still here`}>
          {(id) => <input id={id} type="number" min="1" required className={inputClass} value={qty} onChange={(e) => setQty(e.target.value)} />}
        </Field>
        <Field label="How">
          {(id) => (
            <select id={id} className={inputClass} value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}>
              <option value="sea">By sea</option>
              <option value="air">By air</option>
            </select>
          )}
        </Field>
        <Field label="Left on">{(id) => <input id={id} type="date" required max={today} className={inputClass} value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
      </div>
      {short > 0 && (
        <label className="flex items-center gap-2 text-[13px] text-ivory/80">
          <input type="checkbox" checked={final} onChange={(e) => setFinal(e.target.checked)} />
          Nothing more will ship: close the order {fmt(short)} pieces short
        </label>
      )}
      {short > 0 && final && <Field label="Why is it short? (required)">{(id) => <input id={id} className={inputClass} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>}
      <Button type="submit" className="w-full" disabled={busy || !(Number(qty) > 0) || (final && short > 0 && !note.trim())}>
        {short <= 0 || final ? "Record and close the order" : "Record the departure"}
      </Button>
    </form>
  );
}

function TakeBack({ po, id }: { po: string; id: string }) {
  const { run, busy } = useWorld();
  const [reason, setReason] = useState<string | null>(null);
  if (reason === null)
    return (
      <button type="button" onClick={() => setReason("")} className="mono !text-[10.5px] text-ivory/55 underline-offset-4 hover:text-amber hover:underline">
        Recorded by mistake? Take it back
      </button>
    );
  return (
    <form
      className="mt-2 flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        run({ type: "undo_ship", po, departureId: id, reason }, "Departure taken back");
      }}
    >
      <div className="min-w-[12rem] flex-1">
        <Field label="Why?">{(field) => <input id={field} autoFocus className={inputClass} value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
      </div>
      <Button type="submit" look="outline" disabled={busy || !reason.trim()}>
        Take it back
      </Button>
      <Button look="quiet" onClick={() => setReason(null)}>
        Cancel
      </Button>
    </form>
  );
}
