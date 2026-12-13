/* What the options rest on: conditions, the floor's ready quantity, and the
   figures the factory entered. Every change is kept with who and when. */
import { useState } from "react";
import { fmt } from "../components/panels";
import { Button, Field, Source, inputClass } from "../ui/controls";
import { current } from "../../server/domain/history.js";
import { CONDITION_LABELS, inputsOf, packableByCutoff, type ConditionKind } from "../../server/domain/options.js";
import { can } from "../../server/domain/permissions.js";
import { CONDITION_KINDS, CONDITION_STATES, FIGURE_NAMES } from "../../shared/enums.js";
import { TODAY, nameOf, stamp, useWorld, type Item } from "./world";

type FigureName = (typeof FIGURE_NAMES)[number];
const FIGURE_LABEL: Record<FigureName, string> = {
  fob_per_piece: "FOB price per piece ($)",
  kg_per_piece: "Chargeable kg per packed piece",
  air_rate_per_kg: "Air freight per kg ($)",
  sea_rate_per_kg: "Sea freight per kg ($)",
  fabric_per_piece: "Fabric per piece, with wastage",
  regular_hours: "Regular hours a day",
  max_hours: "Most hours a day with overtime",
  overtime_cost_per_line_hour: "Overtime cost per line-hour ($)",
};
const STATE_LABEL = { unknown: "Unknown", confirmed: "Confirmed", not_allowed: "Not allowed" };

export default function Dependencies({ item }: { item: Item }) {
  const { state, persona } = useWorld();
  const { colours, figure, conditions, confirmations } = inputsOf(state.rows, item.order);
  const money = can(persona, "see_money", item.order);
  const needed = item.options.needed;
  if (!money && !(needed && colours.length)) return null;
  /* Every figure that applies to this order, entered or not. */
  const slots = [
    ...FIGURE_NAMES.filter((name) => name !== "fabric_per_piece").map((name) => ({ name, colour: "" })),
    ...colours.map((c) => ({ name: "fabric_per_piece" as const, colour: c.colour })),
  ].map((slot) => ({ ...slot, row: figure(slot.name, slot.colour) }));
  const missing = slots.filter((x) => !x.row).length;
  return (
    <section className="grid border hair-dark bg-coal md:grid-cols-2">
      {needed && money && <Conditions item={item} rows={conditions} />}
      {needed && colours.length > 0 && <Ready key={confirmations.map((c) => c.id).join()} item={item} />}
      {money && (
        <details key={String(needed && missing > 0)} open={needed && missing > 0} className={`p-5 md:col-span-2 ${needed ? "border-t hair-dark" : ""}`}>
          <summary className="mono cursor-pointer !text-[11px] text-amber">
            Entered figures · {slots.length - missing} of {slots.length}
          </summary>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {slots.map(({ name, colour, row }) => (
              <Figure key={row?.id ?? name + colour} item={item} name={name} colour={colour} value={row?.value} source={row ? `Entered by ${nameOf(state.rows, row.enteredBy)}, ${stamp(row.enteredAt)}` : "Not entered yet"} />
            ))}
          </div>
        </details>
      )}
    </section>
  );
}

function Conditions({ item, rows }: { item: Item; rows: ReturnType<typeof inputsOf>["conditions"] }) {
  const { persona, run, busy, state } = useWorld();
  const editable = can(persona, "conditions", item.order);
  return (
    <div className="border-b hair-dark p-5 md:border-b-0 md:border-r">
      <p className="mono text-amber">Conditions</p>
      <div className="mt-3 space-y-3">
        {CONDITION_KINDS.map((kind: ConditionKind) => {
          const row = rows.find((c) => c.kind === kind);
          return (
            <Field key={kind} label={CONDITION_LABELS[kind]} hint={row ? `${nameOf(state.rows, row.recordedBy)}, ${stamp(row.recordedAt)}` : undefined}>
              {(id) => (
                <select id={id} className={inputClass} value={row?.state ?? "unknown"} disabled={!editable || busy} onChange={(e) => run({ type: "condition", po: item.po, kind, state: e.target.value as (typeof CONDITION_STATES)[number] }, "Condition recorded")}>
                  {CONDITION_STATES.map((s) => (
                    <option key={s} value={s}>
                      {STATE_LABEL[s]}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          );
        })}
      </div>
    </div>
  );
}

function Ready({ item }: { item: Item }) {
  const { persona, run, warn, busy, state } = useWorld();
  const { colours } = inputsOf(state.rows, item.order);
  const live = current(state.rows.dispatchConfirmations.filter((c) => c.orderId === item.order.id));
  const editable = can(persona, "confirm_ready", item.order);
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(colours.map((c) => [c.colour, String(live.find((x) => x.colour === c.colour)?.qty ?? "")])));
  const limit = packableByCutoff(state.rows, item.order, item.health, TODAY);
  return (
    <form
      className="p-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (colours.some((c) => !values[c.colour])) return warn("Enter a quantity for every colour.");
        run({ type: "ready", po: item.po, quantities: Object.fromEntries(colours.map((c) => [c.colour, Number(values[c.colour])])) }, "Ready quantity confirmed");
      }}
    >
      <p className="mono text-amber">Ready to dispatch by the cut-off</p>
      <div className="mt-3 space-y-3">
        {colours.map((c) => {
          const made = item.health.materials.find((m) => m.colour === c.colour && m.canMake !== null)?.canMake ?? 0;
          const row = live.find((x) => x.colour === c.colour);
          return (
            <Field key={c.colour} label={`${c.colour} · ${fmt(c.qty)} ordered`} hint={`Could be made from fabric in hand: ${fmt(made)} (estimate, not finished goods)`}>
              {(id) => (
                <>
                  <input id={id} inputMode="numeric" className={inputClass} disabled={!editable} value={values[c.colour] ?? ""} placeholder="Not confirmed" onChange={(e) => setValues((v) => ({ ...v, [c.colour]: e.target.value.replace(/\D/g, "") }))} />
                  {row && (
                    <span className="mono mt-1 block !text-[10px] text-ivory/55">
                      Confirmed by floor · {nameOf(state.rows, row.confirmedBy)}, {stamp(row.confirmedAt)}
                    </span>
                  )}
                </>
              )}
            </Field>
          );
        })}
      </div>
      <Source label="Limits">
        A colour cannot exceed what its fabric could make. The total cannot exceed {fmt(limit)}, what is packed plus what packing can add by the cut-off.
      </Source>
      {editable && (
        <Button type="submit" className="mt-4 w-full" disabled={busy}>
          Confirm quantities
        </Button>
      )}
    </form>
  );
}

function Figure({ item, name, colour, value, source }: { item: Item; name: FigureName; colour: string; value?: number; source: string }) {
  const { persona, run, busy } = useWorld();
  const [draft, setDraft] = useState(String(value ?? ""));
  const editable = can(persona, "rates", item.order);
  const changed = draft !== "" && draft !== String(value ?? "");
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        run({ type: "figure", po: item.po, name, colour, value: Number(draft) }, value === undefined ? "Figure saved" : "Figure updated. The old value is kept.");
      }}
    >
      <Field label={`${FIGURE_LABEL[name]}${colour && ` · ${colour}`}`} hint={source}>
        {(id) => (
          <div className="flex gap-2">
            <input id={id} type="number" step="any" min="0" className={inputClass} value={draft} disabled={!editable} onChange={(e) => setDraft(e.target.value)} />
            {changed && (
              <button type="submit" disabled={busy} className="mono border border-amber px-3 !text-[11px] text-amber hover:bg-amber hover:text-ink">
                Save
              </button>
            )}
          </div>
        )}
      </Field>
    </form>
  );
}
