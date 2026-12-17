/* The daily production sheet, entered once. Impossible values are blocked,
   unusual ones need a reason, the effect is shown before saving, and a second
   entry for the same day is a correction. */
import { useState } from "react";
import { Chip, Panel, fmt, useStatusColor } from "../components/panels";
import { Button, Field, Problem, inputClass } from "../ui/controls";
import { dayName } from "../../server/domain/format.js";
import { assess } from "../../server/domain/health.js";
import { can } from "../../server/domain/permissions.js";
import { checkReport, type ReportDraft } from "../../server/domain/report.js";
import type { Rows } from "../../server/domain/rows.js";
import type { StageKey } from "../../shared/enums.js";
import { DOWNTIME_REASONS, STAGE_KEYS } from "../../shared/enums.js";
import { STATUS_OF, nameOf, stamp, useWorld, type Item } from "./world";

type Reason = (typeof DOWNTIME_REASONS)[number];
const title = (s: string) => s[0].toUpperCase() + s.slice(1);

export default function Floor() {
  const { items, persona } = useWorld();
  /* Every order in hand, the unfinished first. A finished one stays, so it can still be corrected. */
  const open = (i: Item) => i.health.stages.some((s) => s.good < s.target);
  const list = [...items.filter(open), ...items.filter((i) => !open(i))];
  const [po, setPo] = useState("");
  const item = list.find((i) => i.po === po) ?? list[0];
  if (!item) return <p className="mono p-6 text-ivory/60">No orders in this view.</p>;
  const pick = (
    <Field label="Order">
      {(id) => (
        <select id={id} className={inputClass} value={item.po} onChange={(e) => setPo(e.target.value)}>
          {list.map((i) => (
            <option key={i.po} value={i.po}>
              {i.po} · {i.order.style}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
      <div className="lg:col-span-7">
        <Panel title="Daily report" kicker={item.factory}>
          {can(persona, "report", item.order) ? (
            <Entry key={item.po} item={item} pick={pick} />
          ) : (
            <div className="space-y-3">
              {pick}
              <p className="text-[13px] text-ivory/65">Only the operator records floor figures. Switch to Operator to enter a report.</p>
            </div>
          )}
        </Panel>
      </div>
      <div className="lg:col-span-5">
        <Recent item={item} />
      </div>
    </div>
  );
}

/* A whole number, with or without thousands commas (1,850 or 1,00,000). Anything
   else is refused as typed: dropping the point would turn 12.5 into 125. */
const WHOLE = /^-?(\d+|\d{1,3}(,\d{2,3})*,\d{3})$/;
const FIGURES = { good: "Good pieces", reject: "Reject", rework: "Rework", downtimeMin: "Downtime (min)" };
type Figure = keyof typeof FIGURES;
const whole = (typed: string) => Number(typed.replaceAll(",", ""));

function Entry({ item, pick }: { item: Item; pick: React.ReactNode }) {
  const { state, persona, run, busy, today, calendar } = useWorld();
  const color = useStatusColor();
  const [stage, setStage] = useState<StageKey>(item.health.stages.every((s) => s.good === 0) ? "cutting" : "packing");
  const [date, setDate] = useState(today);
  const lines = linesFor(state.rows, item.order.id, item.order.factoryId, stage);
  const [chosen, setChosen] = useState("");
  const lineId = lines.includes(chosen) ? chosen : (lines[0] ?? "");
  const [values, setValues] = useState({ good: "", reject: "", rework: "", downtimeMin: "" });
  const [unusual, setUnusual] = useState("");
  const [correction, setCorrection] = useState("");
  const [stopped, setStopped] = useState<Reason | "">("");
  const lineName = (id: string) => state.rows.lines.find((l) => l.id === id)?.name ?? id;

  const draft: ReportDraft = { stage, lineId, reportDate: date, good: whole(values.good), reject: whole(values.reject), rework: whole(values.rework), downtimeMin: whole(values.downtimeMin) };
  const notWhole = (Object.keys(FIGURES) as Figure[]).filter((key) => values[key].trim() !== "" && !WHOLE.test(values[key].trim()));
  const filled = values.good.trim() !== "" && !notWhole.length && date !== "" && lineId !== "";
  const checked = filled ? checkReport(state.rows, item.order, draft, today) : null;
  const ok = checked && !checked.errors.length;

  /* The effect, computed on a copy before anything is saved. */
  const after = ok
    ? assess({ ...state.rows, productionReports: [...state.rows.productionReports, { ...draft, id: "preview", orderId: item.order.id, reportedBy: persona.id, reportedAt: `${today}T00:00:00+06:00`, correctsId: checked.duplicate?.id ?? null }] }, item.order, today)
    : null;
  const k = STAGE_KEYS.indexOf(stage);
  const ready = !busy && ok && (!checked.warnings.length || unusual.trim()) && (!checked.duplicate || correction.trim());

  const number = (key: Figure, big?: boolean) => (
    <Field label={FIGURES[key]}>
      {(id) => <input id={id} inputMode="numeric" className={`${inputClass} ${big ? "!py-3 font-mono !text-[22px]" : ""}`} value={values[key]} onChange={(e) => setValues((v) => ({ ...v, [key]: e.target.value }))} />}
    </Field>
  );

  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await run({ type: "report", po: item.po, draft, stopped: draft.downtimeMin && stopped ? stopped : undefined, unusual: unusual || undefined, correction: correction || undefined }, checked?.duplicate ? "Correction saved. The original is kept." : "Report saved")) {
          setValues({ good: "", reject: "", rework: "", downtimeMin: "" });
          setStopped("");
          setUnusual("");
          setCorrection("");
        }
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {pick}
        <Field label="Date">{(id) => <input id={id} type="date" max={today} min={calendar.addWorkingDays(today, -10)} className={inputClass} value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
        <Field label="Stage">
          {(id) => (
            <select id={id} className={inputClass} value={stage} onChange={(e) => setStage(e.target.value as StageKey)}>
              {STAGE_KEYS.map((s) => (
                <option key={s} value={s}>
                  {title(s)}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Line">
          {(id) => (
            <select id={id} className={inputClass} value={lineId} onChange={(e) => setChosen(e.target.value)}>
              {lines.map((l) => (
                <option key={l} value={l}>
                  {lineName(l)}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>
      {!lineId && <Problem>This factory has no line for {stage}. The manager adds one in Setup.</Problem>}
      {number("good", true)}
      <div className="grid grid-cols-3 gap-3">
        {number("reject")}
        {number("rework")}
        {number("downtimeMin")}
      </div>

      {draft.downtimeMin > 0 && (
        <Field label="What stopped the line?">
          {(id) => (
            <select id={id} className={inputClass} value={stopped} onChange={(e) => setStopped(e.target.value as Reason | "")}>
              <option value="">Not given</option>
              {DOWNTIME_REASONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          )}
        </Field>
      )}

      {notWhole.map((key) => <Problem key={key}>{FIGURES[key]} must be a whole number, such as 1850.</Problem>)}
      {checked?.errors.map((e) => <Problem key={e}>{e}</Problem>)}
      {checked && !checked.errors.length && checked.warnings.map((w) => (
        <p key={w} className="border-l-2 pl-3 text-[13px]" style={{ borderColor: color("warn"), color: color("warn") }}>
          Unusual: {w}
        </p>
      ))}
      {ok && checked.warnings.length > 0 && <Field label="Why is it unusual? (required)">{(id) => <input id={id} className={inputClass} value={unusual} onChange={(e) => setUnusual(e.target.value)} />}</Field>}
      {ok && checked.duplicate && (
        <div className="border border-amber/60 bg-amber/10 p-3">
          <p className="text-[13px]">
            {lineName(lineId)} already reported {fmt(checked.duplicate.good)} good on {dayName(date)} ({nameOf(state.rows, checked.duplicate.reportedBy)}, {stamp(checked.duplicate.reportedAt)}). Saving corrects it; the original is kept.
          </p>
          <div className="mt-2">
            <Field label="Why are you correcting it? (required)">{(id) => <input id={id} className={inputClass} value={correction} onChange={(e) => setCorrection(e.target.value)} />}</Field>
          </div>
        </div>
      )}

      {after && (
        <div className="border hair-dark p-3" aria-live="polite">
          <p className="mono !text-[11px] text-ivory/60">If you save · Estimated</p>
          <dl className="mt-2 grid gap-1 text-[13px]">
            <Change label={`${title(stage)} progress`} from={`${item.health.stages[k].pct}%`} to={`${after.stages[k].pct}%`} />
            <Change label="Packed by" from={item.health.projected.likely ? dayName(item.health.projected.likely) : "Unknown"} to={after.projected.likely ? dayName(after.projected.likely) : "Unknown"} />
          </dl>
          <div className="mt-2 flex items-center gap-2 text-[13px]">
            <Chip s={item.status} small />
            <span aria-label="becomes">→</span>
            <Chip s={STATUS_OF[after.severity]} small />
          </div>
        </div>
      )}
      <Button type="submit" className="w-full" disabled={!ready}>
        {checked?.duplicate ? "Save correction" : "Save report"}
      </Button>
    </form>
  );
}

function Change({ label, from, to }: { label: string; from: string; to: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-ivory/65">{label}</dt>
      <dd className="font-mono text-[12px]">
        {from} <span aria-label="becomes">→</span> {to}
      </dd>
    </div>
  );
}

/** The factory's lines for a stage, with those already on this order first. */
function linesFor(rows: Rows, orderId: string, factoryId: string, stage: StageKey) {
  const used = new Set(rows.productionReports.filter((r) => r.orderId === orderId && r.stage === stage).map((r) => r.lineId));
  const all = rows.lines.filter((l) => l.factoryId === factoryId && l.stage === stage).map((l) => l.id);
  return [...all.filter((id) => used.has(id)), ...all.filter((id) => !used.has(id))];
}

function Recent({ item }: { item: Item }) {
  const { state } = useWorld();
  const mine = state.rows.productionReports.filter((r) => r.orderId === item.order.id);
  const replaced = new Set(mine.map((r) => r.correctsId));
  const rows = [...mine].sort((a, b) => b.reportDate.localeCompare(a.reportDate) || b.reportedAt.localeCompare(a.reportedAt)).slice(0, 14);
  return (
    <Panel title="Recent reports" kicker={item.po}>
      <ol className="space-y-2">
        {rows.map((r) => (
          <li key={r.id} className={`grid grid-cols-[4.2rem_1fr_auto] gap-3 border-b hair-dark pb-2 text-[13px] last:border-0 ${replaced.has(r.id) ? "text-ivory/45 line-through" : ""}`}>
            <span className="font-mono text-[11.5px] text-ivory/55">{dayName(r.reportDate).replace(/^\w+ /, "")}</span>
            <span>
              {title(r.stage)} · {state.rows.lines.find((l) => l.id === r.lineId)?.name}
              <span className="block text-[11.5px] text-ivory/55">
                {nameOf(state.rows, r.reportedBy)}, {stamp(r.reportedAt)}
                {r.correctsId && ` · correction: ${r.correctionReason}`}
                {r.unusualReason && ` · ${r.unusualReason}`}
              </span>
            </span>
            <span className="font-mono text-[12px]">{fmt(r.good)}</span>
          </li>
        ))}
      </ol>
    </Panel>
  );
}
