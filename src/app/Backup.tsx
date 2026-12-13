/* Take a copy of every record, or put one back. */
import { useState } from "react";
import { Panel } from "../components/panels";
import { Button, Field, inputClass } from "../ui/controls";
import { request } from "./api";
import { ordersCsv } from "./csv";
import { useWorld } from "./world";

const save = (blob: Blob, name: string) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
};

export default function Backup({ restored }: { restored: () => Promise<void> }) {
  const { items, shipped, today, warn } = useWorld();
  const [file, setFile] = useState<File | null>(null);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const attempt = async (work: () => Promise<void>) => {
    setBusy(true);
    try {
      await work();
    } catch (error) {
      warn((error as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Panel title="Backup" kicker="Your copy">
      <p className="text-[13px] leading-relaxed text-ivory/75">A backup holds every record, but no passwords. Keep it somewhere other than this computer, and take one before big changes.</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button
          look="outline"
          disabled={busy}
          onClick={() =>
            attempt(async () => {
              const response = await request(null, "/backup");
              const name = response.headers.get("content-disposition")?.match(/filename="(.+)"/)?.[1] ?? "meridian-backup.json.gz";
              save(await response.blob(), name);
            })
          }
        >
          Download a backup
        </Button>
        <Button look="quiet" onClick={() => save(new Blob([ordersCsv([...items, ...shipped])], { type: "text/csv" }), `meridian-orders-${today}.csv`)}>
          Orders as a spreadsheet
        </Button>
      </div>
      <form
        className="mt-5 space-y-3 border-t hair-dark pt-4"
        onSubmit={(e) => {
          e.preventDefault();
          attempt(async () => {
            await request(null, "/restore", { method: "POST", headers: { "Content-Type": "application/gzip", "x-confirm": "replace all records" }, body: file });
            setTyped("");
            setFile(null);
            await restored();
          });
        }}
      >
        <Field label="Put a backup back" hint="Replaces every record here now.">
          {(id) => <input id={id} type="file" accept=".gz,application/gzip" className="block w-full text-[13px] text-ivory/75 file:mr-3 file:border file:border-ivory/25 file:bg-transparent file:px-3 file:py-2 file:text-ivory" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />}
        </Field>
        {file && (
          <div className="flex items-end gap-2">
            <div className="w-56">
              <Field label="Type replace to confirm">{(id) => <input id={id} autoComplete="off" className={inputClass} value={typed} onChange={(e) => setTyped(e.target.value)} />}</Field>
            </div>
            <Button type="submit" look="outline" disabled={busy || typed.trim().toLowerCase() !== "replace"}>
              Replace all records
            </Button>
          </div>
        )}
      </form>
    </Panel>
  );
}
