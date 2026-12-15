/** The app must be made with this, since the story speaks for several people. */
export const byHeader = (request: Request) => request.headers.get("x-persona");

/* The demo's steps up to each place a model is asked, so the warmed cache and
   its test ask exactly what the demo will ask. */
import type { createApp } from "../index.js";

/** What the presenter pastes. It names no date a plain reader could use. */
export const DEMO_NOTE = "Sir, sorry, a dye lot problem. The remaining olive will reach your store next Monday, not this Tuesday.";

type App = ReturnType<typeof createApp>;
type Answer = { source: string };

export async function playStory(app: App) {
  const post = async (persona: string, path: string, body: unknown) => {
    const response = await app.request(`/api${path}`, { method: "POST", headers: { "x-persona": persona }, body: JSON.stringify(body) });
    if (!response.ok) throw new Error(`${path} failed: ${await response.text()}`);
    return response.json();
  };
  const command = (persona: string, body: object) => post(persona, "/commands", body);
  const explain = async () => Object.values((await post("nadia", "/ai/explain", { po: "PO-2048" })) as Record<string, Answer>).map((a) => a.source);

  const read = (await post("nadia", "/ai/read-note", { requirementId: "mat-po-2048-olive", note: DEMO_NOTE })) as Answer;
  await command("nadia", { type: "promise", requirementId: "mat-po-2048-olive", qty: 4000, date: "2026-12-28", via: "phone", note: "", replaces: "mat-po-2048-olive-eta" });
  const before = await explain();
  for (const kind of ["lc_partial_shipment", "packing_split"]) await command("nadia", { type: "condition", po: "PO-2048", kind, state: "confirmed" });
  await command("jahid", { type: "ready", po: "PO-2048", quantities: { Olive: 6250, Navy: 5750, Black: 3500 } });
  const after = await explain();
  await command("manager", { type: "decision", po: "PO-2048", option: "split" });
  const draft = ((await post("nadia", "/ai/draft", { po: "PO-2048" })) as Answer).source;
  return [read.source, ...before, ...after, draft];
}
