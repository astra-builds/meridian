/* One cross-order view: required, received, promised, outstanding and risk.
   Promises and arrivals are separate records; neither overwrites the other. */
import { useState } from "react";
import { Link } from "react-router";
import { Panel, fmt, useStatusColor } from "../components/panels";
import type { Status } from "../data";
import { Button, Field, inputClass } from "../ui/controls";
import { dayName } from "../../server/domain/format.js";
import { current } from "../../server/domain/history.js";
import { arriveByText, type Material } from "../../server/domain/health.js";
import { can } from "../../server/domain/permissions.js";
import { askNote, askSlip } from "./api";
import { nameOf, stamp, useWorld, type Item } from "./world";
import type { AiSource } from "../../shared/commands.js";

type Row = { item: Item; m: Material; status: Status; label: string };
type Filter = "outstanding" | "short" | "all";
const FILTERS: { id: Filter; label: string }[] = [
  { id: "outstanding", label: "Outstanding" },
  { id: "short", label: "Short by need date" },
  { id: "all", label: "All" },
];
const RANK: Record<Status, number> = { risk: 0, warn: 1, ok: 2 };
const COLS = "grid-cols-[minmax(0,1fr)_6rem] md:grid-cols-[4.6rem_minmax(0,1fr)_5rem_5rem_5rem_5rem_4.5rem_6rem]";
const VIA = { phone: "By phone", message: "By message", email: "By email", in_person: "In person", purchase_order: "Purchase order", store: "Store" } as const;

export default function Materials() {
  const { items, state } = useWorld();
  const [filter, setFilter] = useState<Filter>("outstanding");
  /* The open row stays listed, so what was just recorded can be seen. */
  const [open, setOpen] = useState<string | null>(null);
  const all: Row[] = items.flatMap((item) =>
    item.health.materials.map((m) => {
      const status: Status = m.shortByNeedBy > 0 ? "risk" : m.outstanding > 0 ? "warn" : "ok";
      return { item, m, status, label: status === "risk" ? "Short" : status === "warn" ? "Due" : "Covered" };
    }),
  );
  const match = (f: Filter) => (r: Row) => (f === "all" ? true : f === "short" ? r.status === "risk" : r.status !== "ok" || r.m.id === open);
  const rows = all.filter(match(filter)).sort((a, b) => RANK[a.status] - RANK[b.status] || a.m.needBy.localeCompare(b.m.needBy));
  return (
    <Panel title="Materials" kicker="Required · received · promised">
      <div className="mono mb-3 flex flex-wrap gap-1" role="group" aria-label="Filter materials">
        {FILTERS.map((f) => (
          <button key={f.id} type="button" onClick={() => setFilter(f.id)} aria-pressed={filter === f.id} className={`border px-2.5 py-1.5 !text-[11px] transition-colors ${filter === f.id ? "border-ivory bg-ivory text-ink" : "hair-dark text-ivory/65 hover:text-ivory"}`}>
            {f.label} <span>{all.filter(match(f.id)).length}</span>
          </button>
        ))}
      </div>
      <div className={`mono hidden gap-3 border-b hair-dark pb-2 !text-[11px] text-ivory/55 md:grid ${COLS}`}>
        <span>PO</span>
        <span>Material · Supplier</span>
        <span className="text-right">Required</span>
        <span className="text-right">Received</span>
        <span className="text-right">Promised</span>
        <span className="text-right">Outstanding</span>
        <span>Needed</span>
        <span>Status</span>
      </div>
      {rows.length === 0 && <p className="py-6 text-center text-[13px] text-ivory/55">Nothing here. Every requirement in this view is covered.</p>}
      {rows.map((r) => (
        <Line key={r.m.id} row={r} supplier={state.rows.suppliers.find((s) => s.id === r.m.supplierId)!.name} open={open === r.m.id} toggle={() => setOpen(open === r.m.id ? null : r.m.id)} />
      ))}
    </Panel>
  );
}

function Line({ row, supplier, open, toggle }: { row: Row; supplier: string; open: boolean; toggle: () => void }) {
  const { item, m, status, label } = row;
  const color = useStatusColor();
  const promised = Math.min(m.committed, m.outstanding);
  const name = `${m.item}${m.colour ? ` · ${m.colour}` : ""}`;
  const n = "hidden text-right font-mono text-[12px] md:block";
  return (
    <div className={`border-b hair-dark ${open ? "bg-ivory/[0.04]" : ""}`}>
      <button type="button" onClick={toggle} aria-expanded={open} className={`grid w-full items-center gap-3 py-2.5 text-left transition-colors hover:bg-ivory/[0.04] ${COLS}`}>
        <span className="hidden font-mono text-[12px] md:block">{item.po}</span>
        <span className="min-w-0 text-[13px]">
          <span className="block truncate">{name}</span>
          <span className="block truncate text-ivory/55">
            <span className="md:hidden">{item.po} · {fmt(m.outstanding)} {m.unit} outstanding · </span>
            {supplier}
          </span>
        </span>
        <span className={`${n} text-ivory/75`}>{fmt(m.required)}</span>
        <span className={`${n} text-ivory/75`}>{fmt(m.received)}</span>
        <span className={`${n} text-ivory/75`}>{promised ? fmt(promised) : "—"}</span>
        <span className={n} style={{ color: m.outstanding ? color(status) : undefined }}>{m.outstanding ? fmt(m.outstanding) : "—"}</span>
        <span className="hidden font-mono text-[12px] text-ivory/65 md:block">{dayName(m.needBy).replace(/^\w+ /, "")}</span>
        <span className="mono flex items-center gap-1.5 !text-[11px]" style={{ color: color(status) }}>
          <i aria-hidden className="h-1.5 w-1.5 rounded-full" style={{ background: color(status) }} />
          {label}
        </span>
      </button>
      {open && <Detail item={item} m={m} />}
    </div>
  );
}

function Detail({ item, m }: { item: Item; m: Material }) {
  const { state, persona } = useWorld();
  const live = current(m.events);
  const promise = m.promises.at(-1);
  return (
    <div className="grid gap-5 border-t hair-dark p-4 lg:grid-cols-2">
      <div>
        <p className="mono text-amber">History · {m.unit}</p>
        <ol className="mt-2 space-y-1.5">
          {[...m.events]
            .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))
            .map((e) => (
              <li key={e.id} className={`text-[13px] leading-snug ${live.includes(e) ? "text-ivory/85" : "text-ivory/45 line-through"}`}>
                {e.kind === "receipt" ? `Received ${fmt(e.qty)}` : `Promised ${fmt(e.qty)} for ${dayName(e.date)}`}
                <span className="block text-[11.5px] text-ivory/55">
                  {VIA[e.sourceType as keyof typeof VIA] ?? e.sourceType} · {nameOf(state.rows, e.actorId)}, {stamp(e.recordedAt)}
                  {e.note && ` · ${e.note}`}
                </span>
                {e.kind === "receipt" && live.includes(e) && can(persona, "arrival", item.order) && <Correct requirementId={m.id} event={e} />}
              </li>
            ))}
          {m.events.length === 0 && <li className="text-[13px] text-ivory/60">Nothing recorded yet.</li>}
        </ol>
        <p className="mt-3 text-[12px] text-ivory/55">
          Crossed-out rows were replaced and are kept. <Link to={`/app/order/${item.po}`} className="text-amber underline-offset-4 hover:underline">Open {item.po}</Link>
        </p>
      </div>
      {m.arriveBy && <p className="text-[13px] text-amber lg:col-span-2">{arriveByText(m.arriveBy)}</p>}
      {can(persona, "promise", item.order) && m.outstanding > 0 && <PromiseForm key={promise?.id ?? "new"} m={m} replaces={promise ?? null} />}
      {can(persona, "arrival", item.order) && m.outstanding > 0 && <ArrivalForm key={m.received} m={m} />}
      {!can(persona, "promise", item.order) && !can(persona, "arrival", item.order) && <p className="self-center text-[13px] text-ivory/60">The merchandiser records supplier promises. The operator records arrivals.</p>}
      {m.outstanding === 0 && <p className="self-center text-[13px] text-ivory/60">Fully received. Nothing more to record.</p>}
    </div>
  );
}

function Correct({ requirementId, event }: { requirementId: string; event: Material["events"][number] }) {
  const { run, busy } = useWorld();
  const [open, setOpen] = useState(false);
  const [qty, setQty] = useState(String(event.qty));
  const [reason, setReason] = useState("");
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="mono !text-[10.5px] text-ivory/55 underline-offset-4 hover:text-amber hover:underline">
        Wrong quantity? Correct it
      </button>
    );
  return (
    <form
      className="mt-2 grid grid-cols-2 gap-2 border-l hair-dark pl-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await run({ type: "correct_arrival", requirementId, eventId: event.id!, qty: Number(qty), reason }, "Arrival corrected. The original is kept.")) setOpen(false);
      }}
    >
      <Field label="What really arrived">{(id) => <input id={id} type="number" min="0" required className={inputClass} value={qty} onChange={(e) => setQty(e.target.value)} />}</Field>
      <Field label="Why">{(id) => <input id={id} required className={inputClass} value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
      <Button type="submit" disabled={busy || !reason.trim()}>
        Save correction
      </Button>
      <Button look="quiet" onClick={() => setOpen(false)}>
        Cancel
      </Button>
    </form>
  );
}

/* Three different things, never called by each other's name: words matched to the
   note by code, a format checked by code, and a person saving it. */
const READ_BY: Record<AiSource, string> = { model: "Read by a model", cache: "Read by a model, saved answer", fallback: "Read by rules, without a model" };

function PromiseForm({ m, replaces }: { m: Material; replaces: Material["promises"][number] | null }) {
  const { run, busy, persona, warn } = useWorld();
  const [pasted, setPasted] = useState("");
  const [read, setRead] = useState<Awaited<ReturnType<typeof askNote>> | null>(null);
  const [reading, setReading] = useState(false);
  const [qty, setQty] = useState(String(replaces?.qty ?? m.outstanding));
  const [date, setDate] = useState("");
  const [via, setVia] = useState("phone");
  const [own, setNote] = useState("");
  /* What was pasted is saved as it came. It cannot be reworded on the way in. */
  const original = pasted.trim() ? pasted : "";
  const note = original || own;
  /* Fills the form. Nothing is recorded until the person saves it. */
  const readIt = async () => {
    setReading(true);
    try {
      const answer = await askNote(persona.id, m.id, pasted);
      setRead(answer);
      if (answer.qty) setQty(String(answer.qty));
      setDate(answer.date ?? "");
    } catch (error) {
      warn((error as Error).message);
    } finally {
      setReading(false);
    }
  };
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        run({ type: "promise", requirementId: m.id, qty: Number(qty), date, via: via as "phone" | "message" | "email" | "in_person", note, replaces: replaces?.id ?? null }, "Supplier promise recorded");
      }}
    >
      <p className="mono text-amber">{replaces ? "Revise the supplier promise" : "Record a supplier promise"}</p>
      <div className="space-y-2 border hair-dark p-3">
        <Field label="Paste what they sent (optional)" hint="With AI live, the note is sent to a language model. Amounts of money are removed first.">
          {(id) => <textarea id={id} rows={2} maxLength={500} className={inputClass} value={pasted} onChange={(e) => { setPasted(e.target.value); setRead(null); if (e.target.value.trim() && via === "phone") setVia("message"); }} />}
        </Field>
        <Button look="outline" disabled={!pasted.trim() || reading} onClick={readIt}>
          {reading ? "Reading…" : "Read the note"}
        </Button>
        {read && (
          <div className="text-[12.5px] leading-snug text-ivory/75" role="status">
            <p className="mono !text-[10px] text-ivory/50">{READ_BY[read.source]} · matched to the words in the note · you confirm by saving</p>
            {read.date && <p>Date {dayName(read.date)}{read.dateWords && `, from “${read.dateWords}”`}</p>}
            {read.qty && <p>Quantity {fmt(read.qty)} {m.unit}{read.qtyWords && `, from “${read.qtyWords}”`}</p>}
            {read.problems.map((p) => <p key={p} className="text-amber">{p}</p>)}
          </div>
        )}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label={`Quantity (${m.unit})`}>{(id) => <input id={id} type="number" min="1" className={inputClass} value={qty} onChange={(e) => setQty(e.target.value)} />}</Field>
        <Field label="Arrives on">{(id) => <input id={id} type="date" required className={inputClass} value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
        <Field label="How you heard">
          {(id) => (
            <select id={id} className={inputClass} value={via} onChange={(e) => setVia(e.target.value)}>
              <option value="phone">By phone</option>
              <option value="message">By message</option>
              <option value="email">By email</option>
              <option value="in_person">In person</option>
            </select>
          )}
        </Field>
        {original ? (
          <div className="text-[12.5px] leading-snug">
            <p className="mono !text-[11px] text-ivory/60">Original message, saved as it came</p>
            <p className="mt-1 whitespace-pre-line break-words text-ivory/80">“{original}”</p>
          </div>
        ) : (
          <Field label="Note (optional)">{(id) => <input id={id} maxLength={500} className={inputClass} value={own} onChange={(e) => setNote(e.target.value)} />}</Field>
        )}
      </div>
      <Button type="submit" className="w-full" disabled={!date || busy}>
        Save promise
      </Button>
    </form>
  );
}

/* Redrawn as a JPEG no larger than the reader needs, which also drops the
   photo's location and camera details. */
async function shrink(file: File) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [Math.round(bitmap.width * scale), Math.round(bitmap.height * scale)];
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.85);
}

function ArrivalForm({ m }: { m: Material }) {
  const { run, busy, persona, state, warn } = useWorld();
  const [qty, setQty] = useState("");
  const [note, setNote] = useState("");
  const [photo, setPhoto] = useState("");
  const [read, setRead] = useState<Awaited<ReturnType<typeof askSlip>> | null>(null);
  const [reading, setReading] = useState(false);
  /* The photo is not kept, so the words the model read from it are. A long list is cut, and says so. */
  const list = read?.asRead.length ? `Read from the slip by AI: “${read.asRead.join("; ")}”` : "";
  const words = list.length > 360 ? `${list.slice(0, 345)}… (cut short)` : list;
  /* Fills the form. Nothing is recorded until the person saves it. */
  const readPhoto = async (file: File) => {
    setReading(true);
    setRead(null);
    try {
      const image = await shrink(file);
      setPhoto(image);
      const answer = await askSlip(persona.id, m.id, image);
      setRead(answer);
      if (answer.qty) setQty(String(answer.qty));
      if (answer.challanNo) setNote(`Challan ${answer.challanNo}`);
    } catch (error) {
      warn((error as Error).message);
    } finally {
      setReading(false);
    }
  };
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        run({ type: "arrival", requirementId: m.id, qty: Number(qty), note: [note.trim(), words].filter(Boolean).join(" · ") }, "Arrival recorded");
      }}
    >
      <p className="mono text-amber">Record an arrival</p>
      {state.ai.slips && state.ai.mode !== "off" && (
        <div className="space-y-2 border hair-dark p-3">
          <Field label="Photograph the slip (optional)" hint="The photo goes to a language model and is not stored. Cover prices and names first.">
            {(id) => (
              <input
                id={id}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={reading}
                className={inputClass}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (file) readPhoto(file);
                }}
              />
            )}
          </Field>
          {reading && <p className="text-[12.5px] text-ivory/70" role="status">Reading… this can take 20 seconds.</p>}
          {photo && <img src={photo} alt="The slip being read" className="max-h-72 w-full border hair-dark object-contain" />}
          {read && (
            <div className="text-[12.5px] leading-snug text-ivory/75" role="status">
              <p className="mono !text-[10px] text-ivory/50">{READ_BY[read.source]} · format checked only · compare it with the photo, then save</p>
              {read.lines.map((l, i) => (
                <p key={i}>
                  {l.words}: {fmt(l.qty)} {m.unit}
                </p>
              ))}
              {read.qty && read.lines.length > 1 && <p>Added up: {fmt(read.qty)} {m.unit}</p>}
              {read.challanNo && <p>Challan number {read.challanNo}: check it</p>}
              {read.problems.map((p) => (
                <p key={p} className="text-amber">{p}</p>
              ))}
            </div>
          )}
        </div>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Field label={`Received today (${m.unit})`} hint={`${fmt(m.outstanding)} outstanding`}>
          {(id) => <input id={id} type="number" min="1" required className={inputClass} value={qty} onChange={(e) => setQty(e.target.value)} />}
        </Field>
        <Field label="Gate pass or note">{(id) => <input id={id} maxLength={120} className={inputClass} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
      </div>
      {words && <p className="break-words text-[12.5px] leading-snug text-ivory/70">Saved with it: {words}</p>}
      <Button type="submit" className="w-full" disabled={!qty || busy}>
        Save arrival
      </Button>
    </form>
  );
}
