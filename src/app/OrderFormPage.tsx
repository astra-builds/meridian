/* Enter a new order, or edit one. The checks are the server's own, run here
   first, so a person sees every problem at once. */
import { useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { fmt, useStatusColor } from "../components/panels";
import { Button, Field, inputClass } from "../ui/controls";
import { dayName } from "../../server/domain/format.js";
import { LONGEST_STAGE, checkOrderForm, orderToForm } from "../../server/domain/orderForm.js";
import { can, may } from "../../server/domain/permissions.js";
import { stageDays, stageEnd, suggestPlan } from "../../server/domain/plan.js";
import { OrderForm } from "../../shared/commands.js";
import { STAGE_KEYS, type StageKey } from "../../shared/enums.js";
import type { Wanted } from "./OrderCheck";
import PickOrAdd from "./PickOrAdd";
import { useWorld, type Item } from "./world";

type Colour = { colour: string; qty: string; perPiece: string };
type Chooser = OrderForm["materials"][number]["chosenBy"];
type Extra = { id: string | null; item: string; colour: string | null; unit: string; required: string; neededFor: StageKey; needBy: string; supplierId: string; chosenBy: Chooser; promised: string };
type Draft = {
  poNumber: string;
  buyerId: string;
  merchandiserId: string;
  factoryId: string;
  style: string;
  qty: string;
  exFactoryDate: string;
  colours: Colour[];
  fabric: { item: string; unit: string; supplierId: string; chosenBy: Chooser; needBy: string; promised: string };
  extras: Extra[];
  /** null until someone edits the plan: it then follows the quantity and date. */
  stages: { stage: StageKey; start: string; daily: string }[] | null;
  route: string;
  vessel: string;
  cutoff: string;
  etd: string;
  nextVessel: string;
  nextCutoff: string;
  nextEtd: string;
};

const title = (s: string) => s[0].toUpperCase() + s.slice(1);
const same = (a: string | null, b: string) => !!a && a.trim().toLowerCase() === b.trim().toLowerCase();

export default function OrderFormPage() {
  const { po } = useParams();
  const { items, persona } = useWorld();
  const item = po ? items.find((i) => i.po === po) : undefined;
  if (!may(persona, "edit_orders") || (po && (!item || !can(persona, "edit_orders", item.order)))) return <p className="border hair-dark bg-coal p-6 text-ivory/70">This order cannot be edited by you.</p>;
  return <Form key={po ?? "new"} item={item} />;
}

/* Who chose a supplier is kept, so a delay can be raised with the buyer. */
function ChosenBy({ value, onChange }: { value: Chooser; onChange: (v: Chooser) => void }) {
  return (
    <Field label="Supplier chosen by">
      {(id) => (
        <select id={id} className={inputClass} value={value} onChange={(e) => onChange(e.target.value as Chooser)}>
          <option value="factory">Us</option>
          <option value="buyer">The buyer</option>
        </select>
      )}
    </Field>
  );
}

function toDraft(was: OrderForm): Draft {
  /* The coloured fabric, even if it was entered as one total. */
  const main = was.materials.find((m) => m.required === null) ?? was.materials.find((m) => m.colour && m.neededFor === "cutting");
  const { shipment } = was;
  return {
    ...was,
    qty: String(was.qty),
    colours: was.colours.map((c) => ({ colour: c.colour, qty: String(c.qty), perPiece: String(c.perPiece) })),
    fabric: { item: main?.item ?? "", unit: main?.unit ?? "m", supplierId: main?.supplierId ?? "", chosenBy: main?.chosenBy ?? "factory", needBy: main?.needBy ?? "", promised: "" },
    extras: was.materials.filter((m) => m.required !== null).map((m) => ({ ...m, required: String(m.required), promised: "" })),
    stages: was.stages.map((s) => ({ ...s, daily: String(s.daily) })),
    route: shipment.route,
    vessel: shipment.vessel,
    cutoff: shipment.cutoff,
    etd: shipment.etd,
    nextVessel: shipment.next?.vessel ?? "",
    nextCutoff: shipment.next?.cutoff ?? "",
    nextEtd: shipment.next?.etd ?? "",
  };
}

function Form({ item }: { item?: Item }) {
  const { state, persona, run, busy, today, calendar } = useWorld();
  const { rows } = state;
  const navigate = useNavigate();
  /* Carried over from "Can we take this order?" */
  const wanted = useLocation().state as Partial<Wanted> | null;
  const color = useStatusColor();
  /* The form as it was opened: the server refuses the edit if it has moved on. */
  const [was] = useState(() => (item ? orderToForm(rows, item.order) : null));
  const [d, setDraft] = useState<Draft>(() =>
    was
      ? toDraft(was)
      : {
          poNumber: "", buyerId: "", merchandiserId: persona.role === "merchandiser" ? persona.id : "", factoryId: wanted?.factoryId ?? (rows.factories.length === 1 ? rows.factories[0].id : ""), style: "", qty: wanted?.qty ?? "", exFactoryDate: wanted?.exFactoryDate ?? "",
          colours: [{ colour: "", qty: "", perPiece: "" }], fabric: { item: "", unit: "m", supplierId: "", chosenBy: "factory", needBy: "", promised: "" }, extras: [], stages: null,
          route: "", vessel: "To be named", cutoff: "", etd: "", nextVessel: "", nextCutoff: "", nextEtd: "",
        },
  );
  const [tried, setTried] = useState(false);
  const set = (change: Partial<Draft>) => setDraft((x) => ({ ...x, ...change }));
  const merch = persona.role === "merchandiser";

  const qty = Number(d.qty);
  const plan = d.stages ?? (qty > 0 && d.exFactoryDate ? suggestPlan(calendar, qty, d.exFactoryDate).map((s) => ({ ...s, daily: String(s.daily) })) : STAGE_KEYS.map((stage) => ({ stage, start: "", daily: "" })));
  const startOf = (stage: StageKey) => plan.find((s) => s.stage === stage)!.start;
  const colours = d.colours.filter((c) => c.colour || c.qty || c.perPiece);
  const fabricNeedBy = d.fabric.needBy || startOf("cutting");
  /* A colour's existing fabric row is kept, and one entered as a total becomes pieces × fabric per piece. */
  const rowFor = (colour: string) => was?.materials.find((m) => same(m.colour, colour));
  const extras = d.extras.filter((x) => !colours.some((c) => same(x.colour, c.colour)));

  const form = {
    poNumber: d.poNumber.trim(),
    buyerId: d.buyerId,
    merchandiserId: d.merchandiserId,
    factoryId: d.factoryId,
    style: d.style.trim(),
    qty,
    exFactoryDate: d.exFactoryDate,
    colours: colours.map((c) => ({ colour: rowFor(c.colour)?.colour ?? c.colour.trim(), qty: Number(c.qty), perPiece: Number(c.perPiece) })),
    materials: [
      ...colours.map((c) => {
        const row = rowFor(c.colour);
        return { id: row?.id ?? null, item: d.fabric.item.trim(), colour: row?.colour ?? c.colour.trim(), unit: d.fabric.unit.trim(), required: null, neededFor: "cutting" as const, needBy: fabricNeedBy, supplierId: d.fabric.supplierId, chosenBy: d.fabric.chosenBy, promised: row ? null : d.fabric.promised || null };
      }),
      ...extras.map((x) => ({ id: x.id, item: x.item.trim(), colour: x.colour, unit: x.unit.trim(), required: Number(x.required), neededFor: x.neededFor, needBy: x.needBy || startOf(x.neededFor), supplierId: x.supplierId, chosenBy: x.chosenBy, promised: x.id ? null : x.promised || null })),
    ],
    stages: plan.map((s) => ({ stage: s.stage, start: s.start, daily: Number(s.daily) })),
    shipment: {
      route: d.route.trim(), vessel: d.vessel.trim(), cutoff: d.cutoff, etd: d.etd, mode: was?.shipment.mode ?? ("sea" as const), rest: was?.shipment.rest ?? null,
      next: d.nextVessel || d.nextCutoff || d.nextEtd ? { vessel: d.nextVessel.trim() || "To be named", cutoff: d.nextCutoff, etd: d.nextEtd } : null,
    },
  };

  /* Empty boxes first, in plain words; then the rules the server also applies. */
  const blanks = [
    [form.poNumber, "PO number"], [form.buyerId, "Buyer"], [form.factoryId, "Factory"], [form.merchandiserId, "Merchandiser"], [form.style, "Style"], [qty > 0, "Pieces"], [form.exFactoryDate, "Ex-factory date"],
    ...colours.flatMap((c, i) => [[c.colour.trim(), `Name of colour ${i + 1}`], [Number(c.qty) > 0, `Pieces in ${c.colour || `colour ${i + 1}`}`], [Number(c.perPiece) > 0, `Fabric per piece for ${c.colour || `colour ${i + 1}`}`]]),
    ...(colours.length ? [[form.materials[0].item, "Main fabric"], [d.fabric.unit.trim(), "Fabric unit"], [d.fabric.supplierId, "Fabric supplier"]] : []),
    ...extras.flatMap((x, i) => [[x.item.trim(), `Name of other material ${i + 1}`], [Number(x.required) > 0, `Quantity of ${x.item || `other material ${i + 1}`}`], [x.unit.trim(), `Unit of ${x.item || `other material ${i + 1}`}`], [x.supplierId, `Supplier of ${x.item || `other material ${i + 1}`}`]]),
    ...plan.flatMap((s) => [[s.start, `${title(s.stage)} start`], [Number(s.daily) > 0, `${title(s.stage)} pieces a day`]]),
    [form.shipment.route, "Route"], [form.shipment.vessel, "Vessel"], [d.cutoff, "Vessel cut-off"], [d.etd, "Departure"],
    ...(form.shipment.next ? [[d.nextCutoff, "Next vessel's cut-off"], [d.nextEtd, "Next vessel's departure"]] : []),
  ].flatMap(([ok, label]) => (ok ? [] : [String(label)]));
  const parsed = OrderForm.safeParse(form);
  const problems = blanks.length
    ? [`Still empty: ${blanks.join(", ")}.`]
    : !parsed.success
      ? [...new Set(parsed.error.issues.map((i) => (/^Invalid|^Too|expected/i.test(i.message) ? `Check the value of ${i.path.join(" ")}.` : i.message)))]
      : checkOrderForm(rows, persona, parsed.data, item?.order ?? null, today);

  const ends = plan.map((s) => (s.start && qty > 0 && Number(s.daily) > 0 && stageDays(qty, Number(s.daily)) <= LONGEST_STAGE ? stageEnd(calendar, s.start, qty, Number(s.daily)) : null));
  const packed = ends.at(-1);
  const total = colours.reduce((sum, c) => sum + (Number(c.qty) || 0), 0);

  const save = async () => {
    setTried(true);
    if (problems.length || !parsed.success) return;
    const order = parsed.data;
    const saved = was ? await run({ type: "order_edit", po: item!.po, order, was }, "Order updated") : await run({ type: "order_create", order }, "Order created");
    if (saved) navigate(`/app/order/${order.poNumber}`);
  };

  const text = (label: string, value: string, onChange: (v: string) => void, more: { hint?: string; placeholder?: string; type?: string; disabled?: boolean } = {}) => (
    <Field label={label} hint={more.hint}>
      {(id) => <input id={id} type={more.type ?? "text"} inputMode={more.type === "number" ? "decimal" : undefined} min={more.type === "number" ? "0" : undefined} step={more.type === "number" ? "any" : undefined} placeholder={more.placeholder} disabled={more.disabled} className={inputClass} value={value} onChange={(e) => onChange(e.target.value)} />}
    </Field>
  );
  const colour = (i: number, change: Partial<Colour>) => set({ colours: d.colours.map((c, n) => (n === i ? { ...c, ...change } : c)) });
  const extra = (x: Extra, change: Partial<Extra>) => set({ extras: d.extras.map((e) => (e === x ? { ...e, ...change } : e)) });
  const stage = (i: number, change: Partial<{ start: string; daily: string }>) => set({ stages: plan.map((s, n) => (n === i ? { ...s, ...change } : s)) });

  return (
    <form
      className="mx-auto max-w-[1080px] space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 className="display text-[2rem] leading-none">{item ? `Edit ${item.po}` : "New order"}</h2>
        <Link to={item ? `/app/order/${item.po}` : "/app/order"} className="mono !text-[11px] text-amber">
          ← Leave without saving
        </Link>
      </div>

      <Section name="Order">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {text("PO number", d.poNumber, (poNumber) => set({ poNumber }))}
          <PickOrAdd kind="buyer" value={d.buyerId} onPick={(buyerId) => set({ buyerId })} />
          {text("Style", d.style, (style) => set({ style }), { placeholder: "Utility jacket" })}
          {text("Pieces", d.qty, (v) => set({ qty: v }), { type: "number" })}
          <Field label="Factory" hint={rows.factories.length ? undefined : "The manager adds factories in Setup."}>
            {(id) => (
              <select id={id} className={inputClass} value={d.factoryId} onChange={(e) => set({ factoryId: e.target.value })}>
                <option value="">Choose</option>
                {rows.factories.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
          {!merch && (
            <Field label="Merchandiser" hint={rows.personas.some((p) => p.role === "merchandiser") ? undefined : "Add one under People in Setup."}>
              {(id) => (
                <select id={id} className={inputClass} value={d.merchandiserId} onChange={(e) => set({ merchandiserId: e.target.value })}>
                  <option value="">Choose</option>
                  {rows.personas
                    .filter((p) => p.role === "merchandiser")
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                </select>
              )}
            </Field>
          )}
          {text("Ex-factory date", d.exFactoryDate, (exFactoryDate) => set({ exFactoryDate }), { type: "date" })}
        </div>
      </Section>

      <Section name="Colours and main fabric" note={colours.length ? `${fmt(total)} of ${qty > 0 ? fmt(qty) : "—"} pieces` : "Optional, but a split shipment needs them"}>
        <div className="space-y-3">
          {d.colours.map((c, i) => (
            <div key={i} className="grid grid-cols-2 items-end gap-3 sm:grid-cols-[1fr_1fr_1fr_auto]">
              {text(`Colour ${i + 1}`, c.colour, (v) => colour(i, { colour: v }))}
              {text("Pieces", c.qty, (v) => colour(i, { qty: v }), { type: "number" })}
              {text(`Fabric per piece (${d.fabric.unit || "m"}, with wastage)`, c.perPiece, (v) => colour(i, { perPiece: v }), { type: "number" })}
              <Button look="quiet" aria-label={`Remove colour ${i + 1}`} onClick={() => set({ colours: d.colours.filter((_, n) => n !== i) })}>
                Remove
              </Button>
            </div>
          ))}
          <Button look="quiet" onClick={() => set({ colours: [...d.colours, { colour: "", qty: "", perPiece: d.colours.at(-1)?.perPiece ?? "" }] })}>
            Add a colour
          </Button>
        </div>
        {colours.length > 0 && (
          <div className="mt-5 grid gap-4 border-t hair-dark pt-4 sm:grid-cols-2 lg:grid-cols-3">
            {text("Main fabric", d.fabric.item, (v) => set({ fabric: { ...d.fabric, item: v } }), { placeholder: "Shell fabric · twill" })}
            {text("Unit", d.fabric.unit, (unit) => set({ fabric: { ...d.fabric, unit } }))}
            <PickOrAdd kind="supplier" supplies="fabric" value={d.fabric.supplierId} onPick={(supplierId) => set({ fabric: { ...d.fabric, supplierId } })} />
            <ChosenBy value={d.fabric.chosenBy} onChange={(chosenBy) => set({ fabric: { ...d.fabric, chosenBy } })} />
            {text("Needed by", fabricNeedBy, (needBy) => set({ fabric: { ...d.fabric, needBy } }), { type: "date" })}
            {merch && colours.some((c) => !rowFor(c.colour)) && text("Supplier promised (optional)", d.fabric.promised, (promised) => set({ fabric: { ...d.fabric, promised } }), { type: "date" })}
          </div>
        )}
      </Section>

      <Section name="Other materials" note="Trims, labels, cartons">
        <div className="space-y-4">
          {extras.map((x, i) => (
            <div key={x.id ?? i} className="grid gap-3 border-b hair-dark pb-4 last:border-0 last:pb-0 sm:grid-cols-2 lg:grid-cols-4">
              {text("Material", x.item, (v) => extra(x, { item: v }), { hint: x.colour ?? undefined })}
              {text("Total needed", x.required, (required) => extra(x, { required }), { type: "number" })}
              {text("Unit", x.unit, (unit) => extra(x, { unit }))}
              <PickOrAdd kind="supplier" supplies="trims" value={x.supplierId} onPick={(supplierId) => extra(x, { supplierId })} />
              <ChosenBy value={x.chosenBy} onChange={(chosenBy) => extra(x, { chosenBy })} />
              <Field label="Needed for">
                {(id) => (
                  <select id={id} className={inputClass} value={x.neededFor} onChange={(e) => extra(x, { neededFor: e.target.value as StageKey })}>
                    {STAGE_KEYS.map((s) => (
                      <option key={s} value={s}>
                        {title(s)}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
              {text("Needed by", x.needBy || startOf(x.neededFor), (needBy) => extra(x, { needBy }), { type: "date" })}
              {merch && !x.id && text("Supplier promised (optional)", x.promised, (promised) => extra(x, { promised }), { type: "date" })}
              <div className="self-end">
                <Button look="quiet" className="w-full" onClick={() => set({ extras: d.extras.filter((e) => e !== x) })}>
                  Remove
                </Button>
              </div>
            </div>
          ))}
          <Button look="quiet" onClick={() => set({ extras: [...d.extras, { id: null, item: "", colour: null, unit: "pcs", required: "", neededFor: "sewing", needBy: "", supplierId: "", chosenBy: "factory", promised: "" }] })}>
            Add a material
          </Button>
        </div>
      </Section>

      <Section name="Production plan" note={d.stages ? "Your plan" : "Suggested from the pieces and the ex-factory date"}>
        <div className="space-y-3">
          {plan.map((s, i) => (
            <div key={s.stage} className="grid grid-cols-2 items-end gap-3 sm:grid-cols-[8rem_1fr_1fr_1fr]">
              <p className="col-span-2 text-[14px] sm:col-span-1 sm:pb-2">{title(s.stage)}</p>
              {text("Starts", s.start, (start) => stage(i, { start }), { type: "date" })}
              {text("Pieces a day", s.daily, (daily) => stage(i, { daily }), { type: "number" })}
              <p className="col-span-2 font-mono text-[12px] text-ivory/65 sm:col-span-1 sm:pb-2.5">{ends[i] ? `Ends ${dayName(ends[i])}` : "—"}</p>
            </div>
          ))}
        </div>
        {packed && d.exFactoryDate && packed > d.exFactoryDate && (
          <p className="mt-3 border-l-2 pl-3 text-[13px]" style={{ borderColor: color("warn"), color: color("warn") }}>
            This plan packs the last piece on {dayName(packed)}, after the ex-factory date. It can still be saved.
          </p>
        )}
        {d.stages && qty > 0 && d.exFactoryDate && (
          <Button look="quiet" className="mt-4" onClick={() => set({ stages: null })}>
            Suggest the plan again
          </Button>
        )}
      </Section>

      <Section name="Shipment" note={was?.shipment.rest ? `${fmt(was.shipment.rest.qty)} pieces fly by ${dayName(was.shipment.rest.by)}, as agreed` : was?.shipment.mode === "air" ? "Booked by air, as decided" : undefined}>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {text("Route", d.route, (route) => set({ route }), { placeholder: "CGP → HAM" })}
          {text("Vessel", d.vessel, (vessel) => set({ vessel }))}
          {text("Cut-off", d.cutoff, (cutoff) => set({ cutoff }), { type: "date" })}
          {text("Departs", d.etd, (etd) => set({ etd }), { type: "date" })}
        </div>
        <div className="mt-4 grid gap-4 border-t hair-dark pt-4 sm:grid-cols-3">
          {text("Next vessel (optional)", d.nextVessel, (nextVessel) => set({ nextVessel }), { hint: "Needed to compare waiting for a later sailing." })}
          {text("Its cut-off", d.nextCutoff, (nextCutoff) => set({ nextCutoff }), { type: "date" })}
          {text("It departs", d.nextEtd, (nextEtd) => set({ nextEtd }), { type: "date" })}
        </div>
      </Section>

      <div className="border hair-dark bg-coal p-5">
        {tried && problems.length > 0 && (
          <div role="alert" className="mb-4 border-l-2 pl-3 text-[13px] leading-relaxed" style={{ borderColor: color("risk"), color: color("risk") }}>
            <ul>
              {problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </div>
        )}
        <Button type="submit" className="w-full" disabled={busy}>
          {item ? "Save changes" : "Create order"}
        </Button>
      </div>
    </form>
  );
}

function Section({ name, note, children }: { name: string; note?: string; children: ReactNode }) {
  return (
    <fieldset className="border hair-dark bg-coal p-5">
      <legend className="sr-only">{name}</legend>
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <p aria-hidden className="mono text-amber">
          {name}
        </p>
        {note && <p className="text-[12px] text-ivory/55">{note}</p>}
      </div>
      {children}
    </fieldset>
  );
}
