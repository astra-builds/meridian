/* The four ways out, side by side. Figures and labels are computed in code;
   the explanation under them is a template until a model is connected. */
import { useState } from "react";
import { useStatusColor } from "../components/panels";
import type { Status } from "../data";
import { Button, Source } from "../ui/controls";
import { dayName, num, usd } from "../../server/domain/format.js";
import { OPTION_TITLES, type Option, type OptionStatus } from "../../server/domain/options.js";
import { can } from "../../server/domain/permissions.js";
import { SOURCE_LABEL, askExplanations } from "./api";
import { useWorld, type Item } from "./world";

const STATE: Record<OptionStatus, { label: string; tone: Status }> = {
  available: { label: "Available", tone: "ok" },
  to_propose: { label: "To propose to buyer", tone: "warn" },
  conditional: { label: "Conditional", tone: "warn" },
  not_possible: { label: "Not possible", tone: "risk" },
};

export default function Options({ item }: { item: Item }) {
  const { persona, warn } = useWorld();
  const [texts, setTexts] = useState<Awaited<ReturnType<typeof askExplanations>> | null>(null);
  const [asking, setAsking] = useState(false);
  const { options, needed, lowestCost, earliest } = item.options;
  const explain = async () => {
    if (texts) return setTexts(null);
    setAsking(true);
    try {
      setTexts(await askExplanations(persona.id, item.po));
    } catch (error) {
      warn((error as Error).message);
    } finally {
      setAsking(false);
    }
  };
  if (!needed)
    return (
      <section className="border hair-dark bg-coal p-5">
        <p className="mono text-amber">Options</p>
        <p className="mt-2 text-[14px] text-ivory/70">No decision needed: the order is projected to be packed for the booked vessel.</p>
      </section>
    );
  return (
    <section aria-label="Options" className="border hair-dark bg-coal">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b hair-dark px-5 py-3">
        <p className="mono text-amber">Options · against the booked sea shipment</p>
        <Button look="quiet" aria-pressed={!!texts} disabled={asking} onClick={explain}>
          {asking ? "Writing…" : texts ? "Hide the trade-offs" : "Explain the trade-offs"}
        </Button>
      </header>
      <div className="grid xl:grid-cols-2">
        {options.map((o) => (
          <Card key={o.id} item={item} option={o} cheapest={lowestCost.includes(o.id)} soonest={earliest.includes(o.id)} explanation={texts?.[o.id]} />
        ))}
      </div>
      <p className="px-5 py-3 text-[12px] leading-relaxed text-ivory/55">
        Added freight or overtime only. Storage, handling, documents, bank charges, holding cost and any discount the buyer asks are not counted. Daily hours are capped at 10 h under the Bangladesh Labour Act 2006 (§§ 100 & 108; weekly 60 h and yearly-average 56 h caps are not tracked here).
      </p>
    </section>
  );
}

function Card({ item, option: o, cheapest, soonest, explanation }: { item: Item; option: Option; cheapest: boolean; soonest: boolean; explanation?: Awaited<ReturnType<typeof askExplanations>>[Option["id"]] }) {
  const { persona, run, busy } = useWorld();
  const color = useStatusColor();
  const state = STATE[o.status];
  const choosable = o.status === "available" || o.status === "to_propose";
  const decide = can(persona, "decide", item.order);
  const suggest = can(persona, "suggest", item.order);
  return (
    <article className="flex flex-col border-b hair-dark p-5 xl:odd:border-r">
      <div className="flex items-start justify-between gap-3">
        <h3 className="display text-[1.6rem] leading-none">{o.title}</h3>
        <span className="mono shrink-0 !text-[10.5px]" style={{ color: color(state.tone) }}>
          {state.label}
        </span>
      </div>
      {(cheapest || soonest) && (
        <p className="mono mt-2 flex flex-wrap gap-2 !text-[10px]">
          {cheapest && <span className="border border-amber px-2 py-0.5 text-amber">Lowest added freight or overtime</span>}
          {soonest && <span className="border hair-dark px-2 py-0.5 text-ivory/80">Whole order departs earliest</span>}
        </p>
      )}
      {o.departures.length > 0 && (
        <ul className="mt-3 space-y-0.5 text-[13px] text-ivory/80">
          {o.departures.map((d) => (
            <li key={d.how + d.date}>
              <span className="font-mono text-[12px]">{num(d.qty)}</span> pcs · {d.how} · {dayName(d.date)}
            </li>
          ))}
        </ul>
      )}
      {o.late && (
        <p className="mt-2 text-[12.5px]" style={{ color: color("warn") }}>
          {o.late.days} working {o.late.days === 1 ? "day" : "days"} after the {o.late.sailing ? "booked sailing" : "agreed date"}, {dayName(o.late.since)}
        </p>
      )}
      {o.addedCost !== null && (
        <div className="mt-3">
          <p className="display text-[2rem] leading-none">
            {o.addedCost === 0 ? "No added freight" : `+${usd(o.addedCost)}`}
            {o.estimate && <span className="mono ml-2 !text-[10.5px]" style={{ color: color("warn") }}>Estimate</span>}
          </p>
          {o.addedCost > 0 && (
            <Source label="How?">
              {o.formula}. Rates and weights are entered by the factory, listed below.
            </Source>
          )}
        </div>
      )}
      {o.flown && (
        <div className="mt-2">
          <p className="text-[13px] text-ivory/80">{o.flown.kg === 0 ? "Nothing goes by air" : `${num(o.flown.kg)} kg goes by air`}</p>
          {o.flown.kg > 0 && (
            <Source label="How much?">
              {num(o.flown.pieces)} pieces by air × {num(o.flown.kg / o.flown.pieces)} kg each, the weight entered by the factory.
            </Source>
          )}
        </div>
      )}
      {o.breakEven.length > 0 && (
        <ul className="mt-2 space-y-1 text-[12.5px] leading-snug text-ivory/75">
          {o.breakEven.map((b) => (
            <li key={b.against}>
              Costs the same as “{OPTION_TITLES[b.against].toLowerCase()}” if the buyer asks a <b className="font-medium">{b.pct.toFixed(1)}%</b> discount.
            </li>
          ))}
        </ul>
      )}
      {o.notes.map((n) => (
        <p key={n} className="mt-2 text-[12.5px] leading-snug text-ivory/65">
          {n}
        </p>
      ))}
      {explanation && (
        <p className="mt-3 border-l-2 border-amber pl-3 text-[13px] leading-snug text-ivory/85">
          {explanation.text}
          <span className="mono mt-1 block !text-[10px] text-ivory/50">{SOURCE_LABEL[explanation.source]}</span>
        </p>
      )}
      {(decide || suggest) && (
        <div className="mt-auto pt-4">
          <Button className="w-full" look={decide ? "primary" : "outline"} disabled={!choosable || busy} onClick={() => run({ type: "decision", po: item.po, option: o.id }, decide ? `${o.title} approved` : "Sent to the manager")}>
            {decide ? (o.status === "to_propose" ? "Approve: propose to buyer" : "Approve this option") : "Suggest to the manager"}
          </Button>
        </div>
      )}
    </article>
  );
}
