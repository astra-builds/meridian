/* The company's own lists. A name can be corrected; only an entry that no
   record uses can be removed. */
import { useState, type ReactNode } from "react";
import { Panel } from "../components/panels";
import { Button, Field, inputClass } from "../ui/controls";
import { may } from "../../server/domain/permissions.js";
import { dayName } from "../../server/domain/format.js";
import type { SETUP_KINDS, SetupRecord } from "../../shared/commands.js";
import { ROLES, STAGE_KEYS, SUPPLIER_KINDS } from "../../shared/enums.js";
import type { Persona } from "../../server/domain/permissions.js";
import Access from "./Access";
import Backup from "./Backup";
import { useWorld } from "./world";

const title = (s: string) => s[0].toUpperCase() + s.slice(1);

export default function Setup({ replaceData, restored, account }: { replaceData: (how: "empty" | "sample") => Promise<void>; restored: () => Promise<void>; account: Persona }) {
  const { state, persona, run } = useWorld();
  const { rows } = state;
  if (!may(persona, "manage_partners")) return <p className="border hair-dark bg-coal p-6 text-ivory/70">The manager and merchandisers keep these lists.</p>;
  const company = may(persona, "manage_company");
  const save = (record: SetupRecord) => run({ type: "setup", record }, record.id ? "Name updated" : `${record.name} added`);

  return (
    <div className="grid items-start gap-3 lg:grid-cols-2">
      <Panel title="Buyers" kicker={String(rows.buyers.length)}>
        <List>
          {rows.buyers.map((b) => (
            <Entry key={b.id} kind="buyer" id={b.id} name={b.name} rename={(name) => save({ kind: "buyer", id: b.id, name })} />
          ))}
        </List>
        <Add label="New buyer" onAdd={(name) => save({ kind: "buyer", id: null, name })} />
      </Panel>

      <Panel title="Suppliers" kicker={String(rows.suppliers.length)}>
        <List>
          {rows.suppliers.map((s) => (
            <Entry key={s.id} kind="supplier" id={s.id} name={s.name} note={title(s.kind)} rename={(name) => save({ kind: "supplier", id: s.id, name, supplies: s.kind })} />
          ))}
        </List>
        <Add label="New supplier" choices={[{ label: "Supplies", options: SUPPLIER_KINDS.map((k) => [k, title(k)]) }]} onAdd={(name, [supplies]) => save({ kind: "supplier", id: null, name, supplies: supplies as (typeof SUPPLIER_KINDS)[number] })} />
      </Panel>

      {company && (
        <>
          <Panel title="Factories and lines" kicker={String(rows.factories.length)}>
            <div className="space-y-5">
              {rows.factories.map((f) => (
                <div key={f.id}>
                  <List>
                    <Entry kind="factory" id={f.id} name={f.name} rename={(name) => save({ kind: "factory", id: f.id, name, sewingLines: 0 })} strong />
                  </List>
                  <details className="mt-1 pl-3">
                    <summary className="mono cursor-pointer !text-[11px] text-ivory/60 hover:text-amber">{rows.lines.filter((l) => l.factoryId === f.id).length} lines and sections</summary>
                    <List>
                      {STAGE_KEYS.flatMap((stage) => rows.lines.filter((l) => l.factoryId === f.id && l.stage === stage)).map((l) => (
                        <Entry key={l.id} kind="line" id={l.id} name={l.name} note={title(l.stage ?? "sewing")} rename={(name) => save({ kind: "line", id: l.id, name, factoryId: f.id, stage: l.stage ?? "sewing" })} />
                      ))}
                    </List>
                    <Add label="New line" choices={[{ label: "Stage", options: STAGE_KEYS.map((k) => [k, title(k)]), start: "sewing" }]} onAdd={(name, [stage]) => save({ kind: "line", id: null, name, factoryId: f.id, stage: stage as (typeof STAGE_KEYS)[number] })} />
                  </details>
                </div>
              ))}
            </div>
            <AddFactory onAdd={(name, sewingLines) => save({ kind: "factory", id: null, name, sewingLines })} />
          </Panel>

          <Panel title="People" kicker={String(rows.personas.length)}>
            <List>
              {rows.personas.map((p) => (
                <Entry
                  key={p.id}
                  kind="person"
                  id={p.id}
                  name={p.name}
                  note={`${title(p.role)}${p.factoryId ? ` · ${rows.factories.find((f) => f.id === p.factoryId)?.name}` : ""}`}
                  rename={(name) => save({ kind: "person", id: p.id, name, role: p.role, factoryId: p.factoryId ?? null })}
                />
              ))}
            </List>
            <AddPerson onAdd={(name, role, factoryId) => save({ kind: "person", id: null, name, role, factoryId })} />
          </Panel>

          <Panel title="Holidays" kicker="Besides Fridays">
            <List>
              {rows.holidays.map((h) => (
                <Entry key={h.id} kind="holiday" id={h.id} name={h.name} note={dayName(h.date)} rename={(name) => save({ kind: "holiday", id: h.id, name, date: h.date })} />
              ))}
            </List>
            <AddHoliday onAdd={(name, date) => save({ kind: "holiday", id: null, name, date })} />
          </Panel>

          {/* These act as the person signed in, not the one being looked through. */}
          {account.role === "manager" && <Access accountId={account.id} />}
          {account.role === "manager" && <Backup restored={restored} />}

          <ReplaceData own={state.own} replace={replaceData} />
        </>
      )}
    </div>
  );
}

const List = ({ children }: { children: ReactNode }) => <ul>{children}</ul>;

function Entry({ kind, id, name, note, rename, strong }: { kind: (typeof SETUP_KINDS)[number]; id: string; name: string; note?: string; rename: (name: string) => Promise<boolean>; strong?: boolean }) {
  const { run, busy } = useWorld();
  const [draft, setDraft] = useState<string | null>(null);
  const small = "mono !text-[10.5px] text-ivory/55 underline-offset-4 hover:text-amber hover:underline disabled:opacity-40";
  if (draft !== null)
    return (
      <li className="border-b hair-dark py-2">
        <form
          className="flex gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (draft.trim() === name || (await rename(draft.trim()))) setDraft(null);
          }}
        >
          <input aria-label={`New name for ${name}`} autoFocus className={inputClass} value={draft} maxLength={60} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setDraft(null)} />
          <button type="submit" disabled={busy || !draft.trim()} className={small}>
            Save
          </button>
          <button type="button" onClick={() => setDraft(null)} className={small}>
            Cancel
          </button>
        </form>
      </li>
    );
  return (
    <li className="flex items-baseline justify-between gap-3 border-b hair-dark py-2">
      <span className={`min-w-0 truncate ${strong ? "text-[15px]" : "text-[13px]"}`}>
        {name}
        {note && <span className="text-ivory/55"> · {note}</span>}
      </span>
      <span className="flex shrink-0 gap-3">
        <button type="button" aria-label={`Rename ${name}`} onClick={() => setDraft(name)} className={small}>
          Rename
        </button>
        <button type="button" aria-label={`Remove ${name}`} disabled={busy} onClick={() => run({ type: "remove", kind, id }, `${name} removed`)} className={small}>
          Remove
        </button>
      </span>
    </li>
  );
}

function Add({ label, choices = [], onAdd }: { label: string; choices?: { label: string; options: [string, string][]; start?: string }[]; onAdd: (name: string, picked: string[]) => Promise<boolean> }) {
  const { busy } = useWorld();
  const [name, setName] = useState("");
  const [picked, setPicked] = useState(() => choices.map((c) => c.start ?? c.options[0][0]));
  return (
    <form
      className="mt-4 flex flex-wrap items-end gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await onAdd(name.trim(), picked)) setName("");
      }}
    >
      <div className="min-w-[9rem] flex-1">
        <Field label={label}>{(id) => <input id={id} className={inputClass} maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
      </div>
      {choices.map((c, i) => (
        <Field key={c.label} label={c.label}>
          {(id) => (
            <select id={id} className={inputClass} value={picked[i]} onChange={(e) => setPicked(picked.map((p, n) => (n === i ? e.target.value : p)))}>
              {c.options.map(([value, text]) => (
                <option key={value} value={value}>
                  {text}
                </option>
              ))}
            </select>
          )}
        </Field>
      ))}
      <Button type="submit" look="outline" disabled={busy || !name.trim()}>
        Add
      </Button>
    </form>
  );
}

function AddFactory({ onAdd }: { onAdd: (name: string, sewingLines: number) => Promise<boolean> }) {
  const { busy } = useWorld();
  const [name, setName] = useState("");
  const [lines, setLines] = useState("8");
  return (
    <form
      className="mt-5 flex flex-wrap items-end gap-2 border-t hair-dark pt-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await onAdd(name.trim(), Number(lines) || 0)) setName("");
      }}
    >
      <div className="min-w-[10rem] flex-1">
        <Field label="New factory">{(id) => <input id={id} className={inputClass} maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
      </div>
      <div className="w-28">
        <Field label="Sewing lines">{(id) => <input id={id} type="number" min="0" max="60" className={inputClass} value={lines} onChange={(e) => setLines(e.target.value)} />}</Field>
      </div>
      <Button type="submit" look="outline" disabled={busy || !name.trim()}>
        Add
      </Button>
      <p className="w-full text-[12px] text-ivory/55">Cutting, finishing and packing sections are added with it.</p>
    </form>
  );
}

function AddHoliday({ onAdd }: { onAdd: (name: string, date: string) => Promise<boolean> }) {
  const { busy } = useWorld();
  const [name, setName] = useState("");
  const [date, setDate] = useState("");
  return (
    <form
      className="mt-4 flex flex-wrap items-end gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        /* The name stays: Eid runs over several days. */
        if (await onAdd(name.trim(), date)) setDate("");
      }}
    >
      <div className="min-w-[9rem] flex-1">
        <Field label="New holiday">{(id) => <input id={id} className={inputClass} maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
      </div>
      <Field label="Date">{(id) => <input id={id} type="date" className={inputClass} value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
      <Button type="submit" look="outline" disabled={busy || !name.trim() || !date}>
        Add
      </Button>
      <p className="w-full text-[12px] text-ivory/55">Add Eid and the other moon-based holidays each year, one day at a time. Every projection follows this list.</p>
    </form>
  );
}

function AddPerson({ onAdd }: { onAdd: (name: string, role: (typeof ROLES)[number], factoryId: string | null) => Promise<boolean> }) {
  const { state, busy } = useWorld();
  const [name, setName] = useState("");
  const [role, setRole] = useState<(typeof ROLES)[number]>("merchandiser");
  const [factoryId, setFactoryId] = useState("");
  const factory = factoryId || state.rows.factories[0]?.id;
  return (
    <form
      className="mt-4 flex flex-wrap items-end gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await onAdd(name.trim(), role, role === "operator" ? (factory ?? null) : null)) setName("");
      }}
    >
      <div className="min-w-[9rem] flex-1">
        <Field label="New person">{(id) => <input id={id} className={inputClass} maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
      </div>
      <Field label="Role">
        {(id) => (
          <select id={id} className={inputClass} value={role} onChange={(e) => setRole(e.target.value as typeof role)}>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {title(r)}
              </option>
            ))}
          </select>
        )}
      </Field>
      {role === "operator" && (
        <Field label="Factory">
          {(id) => (
            <select id={id} className={inputClass} value={factory ?? ""} onChange={(e) => setFactoryId(e.target.value)}>
              {state.rows.factories.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          )}
        </Field>
      )}
      <Button type="submit" look="outline" disabled={busy || !name.trim() || (role === "operator" && !factory)}>
        Add
      </Button>
      {role === "operator" && !factory && <p className="w-full text-[12px] text-ivory/55">Add a factory first.</p>}
    </form>
  );
}

function ReplaceData({ own, replace }: { own: boolean; replace: (how: "empty" | "sample") => Promise<void> }) {
  const { busy } = useWorld();
  const [typed, setTyped] = useState("");
  const sure = typed.trim().toLowerCase() === "delete";
  /* Disarmed at once, so a second click cannot wipe again. */
  const go = (how: "empty" | "sample") => {
    setTyped("");
    replace(how);
  };
  return (
    <div className="lg:col-span-2">
      <Panel title="All records" kicker={own ? "Your own data" : "Sample data"}>
        <p className="max-w-[65ch] text-[13px] leading-relaxed text-ivory/75">
          {own ? "You are working with your own records. Loading the sample deletes all of them." : "You are looking at invented sample orders. To use Meridian for your own company, start empty: one manager, and nothing else."} This cannot be undone.
        </p>
        <div className="mt-4 flex flex-wrap items-end gap-2">
          <div className="w-56">
            <Field label="Type delete to confirm">{(id) => <input id={id} className={inputClass} value={typed} autoComplete="off" onChange={(e) => setTyped(e.target.value)} />}</Field>
          </div>
          <Button look="outline" disabled={busy || !sure} onClick={() => go("empty")}>
            Delete everything and start empty
          </Button>
          {own && (
            <Button look="quiet" disabled={busy || !sure} onClick={() => go("sample")}>
              Delete everything and load the sample
            </Button>
          )}
        </div>
      </Panel>
    </div>
  );
}
