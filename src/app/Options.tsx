/* The four ways out, side by side. Figures and labels are computed in code;
   the explanation under them is a template until a model is connected.
   The collapsible What-If panel previews rate, split, material arrival and pace
   changes purely in memory with zero database writes. */
import { useEffect, useMemo, useState } from "react";
import { useStatusColor } from "../components/panels";
import type { Status } from "../data";
import { Button, Field, Source, inputClass } from "../ui/controls";
import { addDays } from "../../server/domain/calendar.js";
import { dayName, num, usd } from "../../server/domain/format.js";
import { OPTION_TITLES, type Option, type OptionStatus } from "../../server/domain/options.js";
import { can } from "../../server/domain/permissions.js";
import { MAX_SIM_HORIZON_DAYS, isValidSimDate, simulateWhatIf, whatIfBaseline, whatIfBounds, type LeverBounds, type WhatIfBaseline, type WhatIfOverrides } from "../../server/domain/whatif.js";
import { SOURCE_LABEL, askExplanations } from "./api";
import { useWorld, type Item } from "./world";

const STATE: Record<OptionStatus, { label: string; tone: Status }> = {
  available: { label: "Available", tone: "ok" },
  to_propose: { label: "To propose to buyer", tone: "warn" },
  conditional: { label: "Conditional", tone: "warn" },
  not_possible: { label: "Not possible", tone: "risk" },
};

type NumericLever = "airRatePerKg" | "fobPerPiece" | "splitReadyQty" | "sewingDailyPace" | "packingDailyPace";

const formatAddedCost = (amount: number) => (amount === 0 ? "No added freight" : amount > 0 ? `+${usd(amount)}` : `-${usd(Math.abs(amount))}`);

export default function Options({ item }: { item: Item }) {
  const { persona, state, today, calendar, warn } = useWorld();
  const [texts, setTexts] = useState<Awaited<ReturnType<typeof askExplanations>> | null>(null);
  const [asking, setAsking] = useState(false);
  const [whatIfOpen, setWhatIfOpen] = useState(false);
  const [overrides, setOverrides] = useState<WhatIfOverrides>({});
  const [drafts, setDrafts] = useState<Partial<Record<NumericLever, string>>>({});
  const [dateDraft, setDateDraft] = useState<string | null>(null);
  const [errors, setErrors] = useState<Partial<Record<NumericLever | "materialEta", string>>>({});
  const [dateInputKey, setDateInputKey] = useState(0);

  const maxSimDate = useMemo(() => addDays(today, MAX_SIM_HORIZON_DAYS), [today]);
  const recordedBaseline = useMemo(
    () => whatIfBaseline(state.rows, item.order, item.health, today),
    [state.rows, item.order, item.health, today],
  );
  const hasOverrides = Object.values(overrides).some((v) => v !== undefined);
  const sim = useMemo(
    () => (hasOverrides && !item.health.problem ? simulateWhatIf(state.rows, item.order, today, overrides) : null),
    [hasOverrides, item.health.problem, state.rows, item.order, today, overrides],
  );
  const activeBaseline = sim?.active ? sim.baseline : recordedBaseline;
  const bounds = useMemo(() => whatIfBounds(recordedBaseline, activeBaseline), [recordedBaseline, activeBaseline]);

  useEffect(() => {
    setOverrides({});
    setDrafts({});
    setDateDraft(null);
    setErrors({});
    setDateInputKey((k) => k + 1);
  }, [item.po]);

  useEffect(() => {
    if (overrides.splitReadyQty === undefined || overrides.splitReadyQty <= activeBaseline.splitCap) return;
    const cap = activeBaseline.splitCap;
    if (cap >= 1) {
      setOverrides((o) => ({ ...o, splitReadyQty: cap }));
      setDrafts((d) => ({ ...d, splitReadyQty: undefined }));
      setErrors((e) => ({ ...e, splitReadyQty: `Adjusted to updated cap (${num(cap)} pcs).` }));
    } else {
      setOverrides((o) => ({ ...o, splitReadyQty: undefined }));
      setDrafts((d) => ({ ...d, splitReadyQty: undefined }));
      setErrors((e) => ({ ...e, splitReadyQty: "Split is unavailable at this pace/arrival." }));
    }
  }, [overrides.splitReadyQty, activeBaseline.splitCap]);

  if (!can(persona, "see_money", item.order)) return null;

  if (item.health.problem) {
    return (
      <section aria-label="Options" className="border hair-dark bg-coal">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b hair-dark px-5 py-3">
          <p className="mono text-amber">Options</p>
        </header>
        <p className="p-5 text-[14px] text-ivory/75">Options are unavailable while this order cannot be calculated.</p>
      </section>
    );
  }

  const simulated = !!sim?.active;
  const displayHealth = simulated && sim ? sim.health : item.health;
  const displayOptions = simulated && sim ? sim.options : item.options;
  const { options, needed, lowestCost, earliest } = displayOptions;

  const resetWhatIf = () => {
    setOverrides({});
    setDrafts({});
    setDateDraft(null);
    setErrors({});
    setDateInputKey((k) => k + 1);
  };

  const formatBound = (key: NumericLever, val: number) =>
    key === "airRatePerKg" || key === "fobPerPiece" ? `$${val.toFixed(2)}` : num(val);

  const validateNumberLever = (key: NumericLever, raw: string, integer: boolean): { valid: true; value: number } | { valid: false; error: string } => {
    const { min, max } = bounds[key];
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return { valid: false, error: "Enter a valid number." };
    if (integer && !Number.isInteger(parsed)) return { valid: false, error: "Enter a whole number." };
    if (parsed <= 0) {
      return { valid: false, error: `Must be greater than 0 (${formatBound(key, min)}–${formatBound(key, max)}).` };
    }
    if (parsed < min) {
      const suffix = key === "airRatePerKg" && recordedBaseline.seaRatePerKg !== null ? " (sea rate)" : "";
      return { valid: false, error: `Must be at least ${formatBound(key, min)}${suffix}.` };
    }
    if (parsed > max) {
      const suffix = key === "splitReadyQty" ? " (current cap)" : "";
      return { valid: false, error: `Must be at most ${formatBound(key, max)}${suffix}.` };
    }
    return { valid: true, value: parsed };
  };

  const setNumberLever = (key: NumericLever, raw: string, recordedValue: number | null, integer = false) => {
    setDrafts((d) => ({ ...d, [key]: raw }));
    if (raw.trim() === "") {
      setOverrides((o) => ({ ...o, [key]: undefined }));
      setErrors((e) => ({ ...e, [key]: undefined }));
      return;
    }
    const check = validateNumberLever(key, raw, integer);
    if (!check.valid) {
      setErrors((e) => ({ ...e, [key]: check.error }));
      return;
    }
    setErrors((e) => ({ ...e, [key]: undefined }));
    const value = check.value;
    const matchesRecorded = recordedValue !== null && (integer ? value === Math.round(recordedValue) : Math.abs(value - recordedValue) < 1e-9);
    setOverrides((o) => ({ ...o, [key]: matchesRecorded ? undefined : value }));
  };

  const blurNumberLever = (key: NumericLever, integer = false) => {
    const raw = (drafts[key] ?? "").trim();
    if (raw === "") {
      setDrafts((d) => ({ ...d, [key]: undefined }));
      setErrors((e) => ({ ...e, [key]: undefined }));
      return;
    }
    const check = validateNumberLever(key, raw, integer);
    if (!check.valid) {
      setDrafts((d) => ({ ...d, [key]: overrides[key] !== undefined ? String(overrides[key]) : undefined }));
      setErrors((e) => ({ ...e, [key]: check.error }));
      return;
    }
    setErrors((e) => ({ ...e, [key]: undefined }));
  };

  const setMaterialEta = (date: string, badInput = false) => {
    if (badInput) {
      setErrors((e) => ({ ...e, materialEta: `Enter a valid date from ${dayName(today)} to ${dayName(maxSimDate)}.` }));
      return;
    }
    setDateDraft(date);
    if (!date) {
      setDateDraft(null);
      setOverrides((o) => ({ ...o, materialEta: undefined }));
      setErrors((e) => ({ ...e, materialEta: undefined }));
      return;
    }
    if (!isValidSimDate(date, today)) {
      setErrors((e) => ({
        ...e,
        materialEta: date < today
          ? `Past dates are not allowed. Choose ${dayName(today)} to ${dayName(maxSimDate)}.`
          : `Choose a date from ${dayName(today)} to ${dayName(maxSimDate)}.`,
      }));
      return;
    }
    setDateDraft(null);
    setErrors((e) => ({ ...e, materialEta: undefined }));
    if (date === recordedBaseline.materialEta) {
      setOverrides((o) => ({ ...o, materialEta: undefined }));
    } else {
      setOverrides((o) => ({ ...o, materialEta: date }));
    }
  };

  const blurMaterialEta = (value: string, badInput = false) => {
    const invalid = badInput || (dateDraft !== null && !isValidSimDate(dateDraft, today)) || (value !== "" && !isValidSimDate(value, today));
    if (!invalid) {
      setErrors((e) => ({ ...e, materialEta: undefined }));
      return;
    }
    setDateDraft(null);
    setDateInputKey((k) => k + 1);
    setErrors((e) => ({
      ...e,
      materialEta: e.materialEta ?? `Choose a valid date from ${dayName(today)} to ${dayName(maxSimDate)}.`,
    }));
  };

  const stepMaterialEta = (deltaWorkingDays: number) => {
    const base = overrides.materialEta ?? recordedBaseline.materialEta ?? today;
    const next = calendar.addWorkingDays(base, deltaWorkingDays);
    const clamped = next < today ? today : next > maxSimDate ? maxSimDate : next;
    setDateDraft(null);
    setErrors((e) => ({ ...e, materialEta: undefined }));
    if (clamped === recordedBaseline.materialEta) {
      setOverrides((o) => ({ ...o, materialEta: undefined }));
    } else {
      setOverrides((o) => ({ ...o, materialEta: clamped }));
    }
  };

  const explain = async () => {
    if (simulated) return;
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

  const recordedById = new Map(item.options.options.map((o) => [o.id, o]));

  return (
    <section aria-label="Options" className="border hair-dark bg-coal">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b hair-dark px-5 py-3">
        <p className="mono text-amber">{needed ? "Options · against the booked sea shipment" : "Options"}</p>
        <div className="flex flex-wrap items-center gap-2">
          <Button look="quiet" aria-expanded={whatIfOpen} onClick={() => setWhatIfOpen((v) => !v)}>
            {whatIfOpen ? "Hide what-if" : "Try what-if"}
          </Button>
          {needed && (
            <Button
              look="quiet"
              aria-pressed={!!texts && !simulated}
              disabled={asking || simulated}
              title={simulated ? "Reset to recorded figures before asking for trade-off explanations" : undefined}
              onClick={explain}
            >
              {asking ? "Writing…" : texts && !simulated ? "Hide the trade-offs" : "Explain the trade-offs"}
            </Button>
          )}
        </div>
      </header>

      {simulated && (
        <div role="status" className="flex flex-wrap items-start justify-between gap-3 border-b border-amber bg-ink px-5 py-3">
          <div className="min-w-0 space-y-1">
            <p className="mono !text-[11px] text-amber">Simulated · Illustrative what-if — nothing saved</p>
            <p className="text-[13px] text-ivory/90">
              Projected finish (Estimated):{" "}
              <b className="font-medium text-ivory">{displayHealth.projected.likely ? dayName(displayHealth.projected.likely) : "Cannot be estimated"}</b>
              {displayHealth.projected.likely !== item.health.projected.likely && (
                <span className="text-ivory/75"> (recorded: {item.health.projected.likely ? dayName(item.health.projected.likely) : "cannot be estimated"})</span>
              )}
              {" · "}
              {displayHealth.missesVessel ? `Misses ${dayName(item.order.shipCutoff)} cut-off` : `Makes ${dayName(item.order.shipCutoff)} cut-off`}
            </p>
            {displayHealth.projected.likely && displayHealth.projected.best && displayHealth.projected.worst && (
              <p className="text-[12px] text-ivory/70">
                Packed between {dayName(displayHealth.projected.best)} and {dayName(displayHealth.projected.worst)} (Estimated).
              </p>
            )}
            {displayHealth.assumptions.length > 0 && (
              <Source label="Assumptions">
                <ul className="space-y-0.5">
                  {displayHealth.assumptions.map((a) => (
                    <li key={a}>{a}</li>
                  ))}
                </ul>
              </Source>
            )}
          </div>
          <Button look="outline" onClick={resetWhatIf}>
            Reset to recorded
          </Button>
        </div>
      )}

      {whatIfOpen && (
        <WhatIfPanel
          recorded={recordedBaseline}
          active={activeBaseline}
          bounds={bounds}
          overrides={overrides}
          drafts={drafts}
          dateDraft={dateDraft}
          dateInputKey={dateInputKey}
          errors={errors}
          simulated={simulated}
          today={today}
          maxSimDate={maxSimDate}
          onNumberChange={setNumberLever}
          onNumberBlur={blurNumberLever}
          onDateChange={setMaterialEta}
          onDateBlur={blurMaterialEta}
          onDateStep={stepMaterialEta}
          onReset={resetWhatIf}
        />
      )}

      {!needed ? (
        <p className="p-5 text-[14px] text-ivory/75">
          {simulated
            ? `In this simulation, the order is projected to be packed by ${displayHealth.projected.likely ? dayName(displayHealth.projected.likely) : "the cut-off"} — in time for the ${dayName(item.order.shipCutoff)} cut-off (Estimated). No decision would be needed.`
            : "No decision needed: the order is projected to be packed for the booked vessel."}
        </p>
      ) : (
        <>
          <div className="grid xl:grid-cols-2">
            {options.map((o) => (
              <Card
                key={o.id}
                item={item}
                option={o}
                recorded={recordedById.get(o.id)}
                simulated={simulated}
                cheapest={lowestCost.includes(o.id)}
                soonest={earliest.includes(o.id)}
                explanation={simulated ? undefined : texts?.[o.id]}
              />
            ))}
          </div>
          <p className="px-5 py-3 text-[12px] leading-relaxed text-ivory/55">
            Added freight or overtime only. Storage, handling, documents, bank charges, holding cost and any discount the buyer asks are not counted. Daily hours are capped at 10 h under the Bangladesh Labour Act 2006 (§§ 100 & 108; weekly 60 h and yearly-average 56 h caps are not tracked here).
          </p>
        </>
      )}
    </section>
  );
}

type WhatIfPanelProps = {
  recorded: WhatIfBaseline;
  active: WhatIfBaseline;
  bounds: LeverBounds;
  overrides: WhatIfOverrides;
  drafts: Partial<Record<NumericLever, string>>;
  dateDraft: string | null;
  dateInputKey: number;
  errors: Partial<Record<NumericLever | "materialEta", string>>;
  simulated: boolean;
  today: string;
  maxSimDate: string;
  onNumberChange: (key: NumericLever, raw: string, recordedValue: number | null, integer?: boolean) => void;
  onNumberBlur: (key: NumericLever, integer?: boolean) => void;
  onDateChange: (date: string, badInput?: boolean) => void;
  onDateBlur: (value: string, badInput?: boolean) => void;
  onDateStep: (deltaWorkingDays: number) => void;
  onReset: () => void;
};

function WhatIfPanel({
  recorded,
  active,
  bounds,
  overrides,
  drafts,
  dateDraft,
  dateInputKey,
  errors,
  simulated,
  today,
  maxSimDate,
  onNumberChange,
  onNumberBlur,
  onDateChange,
  onDateBlur,
  onDateStep,
  onReset,
}: WhatIfPanelProps) {
  const color = useStatusColor();
  const errStyle = (key: NumericLever | "materialEta") => (errors[key] ? { borderColor: color("risk") } : undefined);

  const airValue = drafts.airRatePerKg ?? (recorded.airRatePerKg !== null ? String(recorded.airRatePerKg) : "");
  const airSlider = overrides.airRatePerKg ?? recorded.airRatePerKg ?? bounds.airRatePerKg.min;
  const missingFreightBase = recorded.seaRatePerKg === null || recorded.kgPerPiece === null;
  const airHint = missingFreightBase
    ? `${recorded.airRatePerKg !== null ? `Recorded: $${recorded.airRatePerKg.toFixed(2)}/kg · ` : ""}Enter chargeable kg and sea rate below to compute freight.`
    : recorded.airRatePerKg !== null
      ? `Recorded: $${recorded.airRatePerKg.toFixed(2)}/kg`
      : "Not entered yet";

  const fobValue = drafts.fobPerPiece ?? (recorded.fobPerPiece !== null ? String(recorded.fobPerPiece) : "");
  const fobSlider = overrides.fobPerPiece ?? recorded.fobPerPiece ?? bounds.fobPerPiece.min;

  const splitCap = active.splitCap;
  const splitDefault = recorded.confirmedSplitQty ?? recorded.splitCap;
  const splitValue = drafts.splitReadyQty ?? (recorded.canSplit ? String(splitDefault) : "");
  const splitSlider = Math.min(bounds.splitReadyQty.max, Math.max(bounds.splitReadyQty.min, overrides.splitReadyQty ?? splitDefault));

  const etaValue = dateDraft ?? overrides.materialEta ?? recorded.materialEta ?? "";
  const effectiveEta = overrides.materialEta ?? recorded.materialEta ?? today;
  const canStepEarlier = effectiveEta > today;
  const canStepLater = effectiveEta < maxSimDate;

  const sewRec = Math.max(1, Math.round(recorded.sewingDailyPace));
  const sewValue = drafts.sewingDailyPace ?? String(sewRec);
  const sewSlider = Math.min(bounds.sewingDailyPace.max, Math.max(bounds.sewingDailyPace.min, overrides.sewingDailyPace ?? sewRec));

  const packRec = Math.max(1, Math.round(recorded.packingDailyPace));
  const packValue = drafts.packingDailyPace ?? String(packRec);
  const packSlider = Math.min(bounds.packingDailyPace.max, Math.max(bounds.packingDailyPace.min, overrides.packingDailyPace ?? packRec));

  return (
    <div className="border-b hair-dark bg-coal p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-[13px] text-ivory/75">
          Illustrative data: adjust rates, split quantity, material arrival or daily pace in memory. Nothing is saved to the records.
        </p>
        {simulated && (
          <button type="button" onClick={onReset} className="mono !text-[10.5px] text-amber underline-offset-4 hover:underline">
            Reset to recorded
          </button>
        )}
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <Field label="Air freight per kg ($)" hint={airHint} error={errors.airRatePerKg}>
          {(id) => (
            <div className="space-y-1.5">
              <input
                id={id}
                type="number"
                step="any"
                min={bounds.airRatePerKg.min}
                max={bounds.airRatePerKg.max}
                aria-invalid={!!errors.airRatePerKg}
                style={errStyle("airRatePerKg")}
                className={inputClass}
                value={airValue}
                placeholder="e.g. 4.50"
                onChange={(e) => onNumberChange("airRatePerKg", e.target.value, recorded.airRatePerKg, false)}
                onBlur={() => onNumberBlur("airRatePerKg", false)}
              />
              <input
                type="range"
                aria-label="Air freight per kg slider"
                min={bounds.airRatePerKg.min}
                max={bounds.airRatePerKg.max}
                step="0.01"
                value={Math.min(bounds.airRatePerKg.max, Math.max(bounds.airRatePerKg.min, airSlider))}
                onChange={(e) => onNumberChange("airRatePerKg", e.target.value, recorded.airRatePerKg, false)}
                className="w-full accent-amber"
              />
            </div>
          )}
        </Field>

        <Field
          label="FOB price per piece ($)"
          hint={recorded.fobPerPiece !== null ? `Recorded: $${recorded.fobPerPiece.toFixed(2)}/pc` : "Not entered yet"}
          error={errors.fobPerPiece}
        >
          {(id) => (
            <div className="space-y-1.5">
              <input
                id={id}
                type="number"
                step="any"
                min={bounds.fobPerPiece.min}
                max={bounds.fobPerPiece.max}
                aria-invalid={!!errors.fobPerPiece}
                style={errStyle("fobPerPiece")}
                className={inputClass}
                value={fobValue}
                placeholder="e.g. 12.00"
                onChange={(e) => onNumberChange("fobPerPiece", e.target.value, recorded.fobPerPiece, false)}
                onBlur={() => onNumberBlur("fobPerPiece", false)}
              />
              <input
                type="range"
                aria-label="FOB price per piece slider"
                min={bounds.fobPerPiece.min}
                max={bounds.fobPerPiece.max}
                step="0.01"
                value={Math.min(bounds.fobPerPiece.max, Math.max(bounds.fobPerPiece.min, fobSlider))}
                onChange={(e) => onNumberChange("fobPerPiece", e.target.value, recorded.fobPerPiece, false)}
                className="w-full accent-amber"
              />
            </div>
          )}
        </Field>

        <Field
          label="Split ready pieces"
          hint={
            recorded.canSplit
              ? `Cap: ${num(splitCap)} pcs (Estimate: could be made & packed by cut-off)`
              : "Split is unavailable for this order."
          }
          error={errors.splitReadyQty}
        >
          {(id) => (
            <div className="space-y-1.5">
              <input
                id={id}
                type="number"
                step="1"
                min={bounds.splitReadyQty.min}
                max={bounds.splitReadyQty.max}
                disabled={!recorded.canSplit || splitCap <= 0}
                aria-invalid={!!errors.splitReadyQty}
                style={errStyle("splitReadyQty")}
                className={inputClass}
                value={splitValue}
                placeholder="Pieces on booked vessel"
                onChange={(e) => onNumberChange("splitReadyQty", e.target.value, splitDefault, true)}
                onBlur={() => onNumberBlur("splitReadyQty", true)}
              />
              <input
                type="range"
                aria-label="Split ready pieces slider"
                min={bounds.splitReadyQty.min}
                max={bounds.splitReadyQty.max}
                step="1"
                disabled={!recorded.canSplit || splitCap <= 0}
                value={splitSlider}
                onChange={(e) => onNumberChange("splitReadyQty", e.target.value, splitDefault, true)}
                className="w-full accent-amber disabled:opacity-40"
              />
            </div>
          )}
        </Field>

        <Field
          label="Missing material arrival"
          hint={
            recorded.hasWaitingMaterial
              ? `${recorded.materialLabel} · ${recorded.materialEta ? `recorded ${dayName(recorded.materialEta)}` : "not yet promised"}`
              : "All required materials are already received."
          }
          error={errors.materialEta}
        >
          {(id) => (
            <div className="space-y-1.5">
              <input
                key={dateInputKey}
                id={id}
                type="date"
                disabled={!recorded.hasWaitingMaterial}
                aria-invalid={!!errors.materialEta}
                style={errStyle("materialEta")}
                className={inputClass}
                value={etaValue}
                min={today}
                max={maxSimDate}
                onChange={(e) => onDateChange(e.target.value, e.target.validity.badInput)}
                onBlur={(e) => onDateBlur(e.target.value, e.target.validity.badInput)}
              />
              {recorded.hasWaitingMaterial && (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    title="Move missing material arrival one working day earlier"
                    disabled={!canStepEarlier}
                    onClick={() => onDateStep(-1)}
                    className="mono min-w-0 flex-1 border hair-dark px-2 py-1 !text-[10.5px] text-ivory/80 hover:border-amber hover:text-amber disabled:pointer-events-none disabled:opacity-40"
                  >
                    −1 working day
                  </button>
                  <button
                    type="button"
                    title="Move missing material arrival one working day later"
                    disabled={!canStepLater}
                    onClick={() => onDateStep(1)}
                    className="mono min-w-0 flex-1 border hair-dark px-2 py-1 !text-[10.5px] text-ivory/80 hover:border-amber hover:text-amber disabled:pointer-events-none disabled:opacity-40"
                  >
                    +1 working day
                  </button>
                </div>
              )}
            </div>
          )}
        </Field>

        <Field
          label="Daily sewing pace (pcs/day)"
          hint={recorded.sewingDone ? "Sewing is already complete." : `Recorded pace: ${num(sewRec)} pcs/working day`}
          error={errors.sewingDailyPace}
        >
          {(id) => (
            <div className="space-y-1.5">
              <input
                id={id}
                type="number"
                step="1"
                min={bounds.sewingDailyPace.min}
                max={bounds.sewingDailyPace.max}
                disabled={recorded.sewingDone}
                aria-invalid={!!errors.sewingDailyPace}
                style={errStyle("sewingDailyPace")}
                className={inputClass}
                value={sewValue}
                onChange={(e) => onNumberChange("sewingDailyPace", e.target.value, sewRec, true)}
                onBlur={() => onNumberBlur("sewingDailyPace", true)}
              />
              <input
                type="range"
                aria-label="Daily sewing pace slider"
                min={bounds.sewingDailyPace.min}
                max={bounds.sewingDailyPace.max}
                step="1"
                disabled={recorded.sewingDone}
                value={sewSlider}
                onChange={(e) => onNumberChange("sewingDailyPace", e.target.value, sewRec, true)}
                className="w-full accent-amber disabled:opacity-40"
              />
            </div>
          )}
        </Field>

        <Field
          label="Daily packing pace (pcs/day)"
          hint={recorded.packingDone ? "Packing is already complete." : `Recorded plan: ${num(packRec)} pcs/working day`}
          error={errors.packingDailyPace}
        >
          {(id) => (
            <div className="space-y-1.5">
              <input
                id={id}
                type="number"
                step="1"
                min={bounds.packingDailyPace.min}
                max={bounds.packingDailyPace.max}
                disabled={recorded.packingDone}
                aria-invalid={!!errors.packingDailyPace}
                style={errStyle("packingDailyPace")}
                className={inputClass}
                value={packValue}
                onChange={(e) => onNumberChange("packingDailyPace", e.target.value, packRec, true)}
                onBlur={() => onNumberBlur("packingDailyPace", true)}
              />
              <input
                type="range"
                aria-label="Daily packing pace slider"
                min={bounds.packingDailyPace.min}
                max={bounds.packingDailyPace.max}
                step="1"
                disabled={recorded.packingDone}
                value={packSlider}
                onChange={(e) => onNumberChange("packingDailyPace", e.target.value, packRec, true)}
                className="w-full accent-amber disabled:opacity-40"
              />
            </div>
          )}
        </Field>
      </div>
    </div>
  );
}

function Card({
  item,
  option: o,
  recorded,
  simulated,
  cheapest,
  soonest,
  explanation,
}: {
  item: Item;
  option: Option;
  recorded?: Option;
  simulated: boolean;
  cheapest: boolean;
  soonest: boolean;
  explanation?: Awaited<ReturnType<typeof askExplanations>>[Option["id"]];
}) {
  const { persona, run, busy } = useWorld();
  const color = useStatusColor();
  const state = STATE[o.status];
  const choosable = o.status === "available" || o.status === "to_propose";
  const decide = can(persona, "decide", item.order);
  const suggest = can(persona, "suggest", item.order);
  const costChanged = simulated && recorded && recorded.addedCost !== null && o.addedCost !== null && recorded.addedCost !== o.addedCost;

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
            {formatAddedCost(o.addedCost)}
            {(o.estimate || simulated) && (
              <span className="mono ml-2 !text-[10.5px]" style={{ color: color("warn") }}>
                {simulated ? "Simulated" : "Estimate"}
              </span>
            )}
          </p>
          {costChanged && (
            <p className="mt-1 text-[12px] text-ivory/65">
              Recorded: {formatAddedCost(recorded.addedCost!)}
            </p>
          )}
          {o.addedCost !== 0 && o.formula && (
            <Source label="How?">
              {o.formula}. {simulated ? "Includes simulated what-if inputs; nothing is saved." : "Rates and weights are entered by the factory, listed below."}
            </Source>
          )}
        </div>
      )}
      {o.flown && (
        <div className="mt-2 text-[12.5px] text-ivory/75">
          {o.flown.kg === 0 ? "Nothing goes by air" : <><b className="font-medium">{num(Math.round(o.flown.kg))} kg</b> by air</>}
          {o.flown.kg > 0 && <Source label="How?">{o.flown.formula}, the chargeable weight entered by the factory.</Source>}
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
          <Button
            className="w-full"
            look={decide ? "primary" : "outline"}
            disabled={!choosable || busy || simulated}
            onClick={() => {
              if (!simulated) run({ type: "decision", po: item.po, option: o.id }, decide ? `${o.title} approved` : "Sent to the manager");
            }}
          >
            {simulated
              ? decide
                ? "Reset to recorded to approve"
                : "Reset to recorded to suggest"
              : decide
                ? o.status === "to_propose"
                  ? "Approve: propose to buyer"
                  : "Approve this option"
                : "Suggest to the manager"}
          </Button>
        </div>
      )}
    </article>
  );
}
