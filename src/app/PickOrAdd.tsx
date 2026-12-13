/* Choose a buyer or supplier, or add one without leaving the form. */
import { useEffect, useState } from "react";
import { Field, inputClass } from "../ui/controls";
import type { SUPPLIER_KINDS } from "../../shared/enums.js";
import { useWorld } from "./world";

export default function PickOrAdd({ kind, supplies = "fabric", value, onPick }: { kind: "buyer" | "supplier"; supplies?: (typeof SUPPLIER_KINDS)[number]; value: string; onPick: (id: string) => void }) {
  const { state, run, busy } = useWorld();
  const list = kind === "buyer" ? state.rows.buyers : state.rows.suppliers;
  const [name, setName] = useState<string | null>(null);
  const [added, setAdded] = useState<string | null>(null);
  /* The new entry arrives with the next load; pick it then. */
  const found = added && list.find((x) => x.name === added)?.id;
  useEffect(() => {
    if (!found) return;
    onPick(found);
    setAdded(null);
  }, [found, onPick]);

  const add = async () => {
    const clean = name!.trim();
    if (!clean) return;
    if (await run({ type: "setup", record: kind === "buyer" ? { kind, id: null, name: clean } : { kind, id: null, name: clean, supplies } }, `${clean} added`)) {
      setAdded(clean);
      setName(null);
    }
  };
  const label = kind === "buyer" ? "Buyer" : "Supplier";
  return (
    <Field label={name === null ? label : `New ${kind}`}>
      {(id) =>
        name === null ? (
          <select id={id} className={inputClass} value={value} onChange={(e) => (e.target.value === "+" ? setName("") : onPick(e.target.value))}>
            <option value="">Choose</option>
            {list.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
            <option value="+">+ Add a new {kind}</option>
          </select>
        ) : (
          <div className="flex gap-1">
            <input
              id={id}
              autoFocus
              className={inputClass}
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  add();
                }
                if (e.key === "Escape") setName(null);
              }}
            />
            <button type="button" disabled={busy || !name.trim()} onClick={add} className="mono border border-amber px-2.5 !text-[11px] text-amber hover:bg-amber hover:text-ink disabled:opacity-40">
              Add
            </button>
            <button type="button" aria-label="Cancel" onClick={() => setName(null)} className="mono border hair-dark px-2.5 !text-[11px] text-ivory/70 hover:text-ivory">
              ×
            </button>
          </div>
        )
      }
    </Field>
  );
}
