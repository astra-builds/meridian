/* The record a risk reason rests on (invariant 4). */
import { fmt } from "../components/panels";
import { Source } from "../ui/controls";
import { dayName } from "../../server/domain/format.js";
import type { Evidence as Ref, Health } from "../../server/domain/health.js";
import { STAGE_KEYS } from "../../shared/enums.js";
import { nameOf, stamp, useWorld } from "./world";

export default function Evidence({ reference, health }: { reference: Ref; health: Health }) {
  return (
    <Source label={reference.type === "projection" ? "Show the calculation" : "Open the record"}>
      <Record reference={reference} health={health} />
    </Source>
  );
}

function Record({ reference, health }: { reference: Ref; health: Health }) {
  const { state } = useWorld();
  const { rows } = state;
  if (reference.type === "production_report") {
    const r = rows.productionReports.find((x) => x.id === reference.id);
    if (!r) return <p>Floor report not found.</p>;
    return (
      <>
        <p>
          Floor report: {r.stage}, {rows.lines.find((l) => l.id === r.lineId)?.name}, {dayName(r.reportDate)}
        </p>
        <p>
          {fmt(r.good)} good · {fmt(r.reject ?? 0)} reject · {fmt(r.rework ?? 0)} rework · {fmt(r.downtimeMin ?? 0)} min down{r.note && `: ${r.note.toLowerCase()}`}
        </p>
        <p>
          {nameOf(rows, r.reportedBy)}, {stamp(r.reportedAt)}
          {r.correctionReason && ` · correction: ${r.correctionReason}`}
          {r.unusualReason && ` · ${r.unusualReason}`}
        </p>
      </>
    );
  }
  if (reference.type === "material_event" || reference.type === "requirement") {
    const event = rows.materialEvents.find((x) => x.id === reference.id);
    const m = health.materials.find((x) => x.id === (event?.requirementId ?? reference.id));
    if (!m) return <p>Material record not found.</p>;
    return (
      <>
        <p>
          {m.item}
          {m.colour && ` · ${m.colour}`}: {fmt(m.required)} {m.unit} needed by {dayName(m.needBy)}, {fmt(m.received)} received
        </p>
        {event && (
          <p>
            {event.kind === "receipt" ? "Received" : "Promised"} {fmt(event.qty)} {m.unit} for {dayName(event.date)} · {event.sourceType.replace("_", " ")} · {nameOf(rows, event.actorId)}, {stamp(event.recordedAt)}
            {event.note && ` · ${event.note}`}
          </p>
        )}
      </>
    );
  }
  const { input, projected } = health;
  return (
    <>
      {STAGE_KEYS.filter((s) => input.remaining[s] > 0).map((s) => (
        <p key={s}>
          {s}: {fmt(input.remaining[s])} left at {fmt(Math.round(input.rates[s]))} a day
        </p>
      ))}
      {STAGE_KEYS.filter((s) => input.remaining[s] > input.holds[s].now).map((s) => (
        <p key={s}>
          Material in hand allows {fmt(input.holds[s].now)} more through {s}; the rest {input.holds[s].eta ? `is promised for ${dayName(input.holds[s].eta)}` : "is not promised"}.
        </p>
      ))}
      {projected.likely && <p>Each stage finishes at least one working day after the one before. Result: {dayName(projected.likely)}.</p>}
    </>
  );
}
