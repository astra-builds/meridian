/* Security, shared-device isolation, cache headers, and stale-decision UI guards. */
import { expect, test } from "@playwright/test";
import { lookAs, post, signIn } from "./helpers";

const slip = { type: "promise", requirementId: "mat-po-2048-olive", qty: 4000, date: "2026-12-28", via: "phone", note: "", replaces: "mat-po-2048-olive-eta" };

test("shared-browser sign-out clears manager state and leaves nothing for the next account", async ({ page }) => {
  await signIn(page);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Today");
  await post(page, "/demo/reset");

  const given = (await (await post(page, "/accounts", { do: "give", personaId: "jahid", username: "jahid" })).json()) as { password: string };
  expect(given.password).toBeTruthy();

  /* Confirm API responses explicitly forbid browser HTTP caching (Cache-Control: no-store). */
  const stateResponsePromise = page.waitForResponse((res) => res.url().includes("/api/state") && res.status() === 200);
  await lookAs(page, "Manager");
  const stateResponse = await stateResponsePromise;
  expect(stateResponse.headers()["cache-control"]).toBe("no-store");

  await page.goto("/app/order/PO-2048");
  await expect(page.getByRole("main")).toContainText("$");
  await page.goto("/app/setup");
  await expect(page.getByRole("heading", { name: "Sign-in" })).toBeVisible();

  /* Sign out through the UI in the same browser context. */
  await page.locator("aside").getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();

  /* Inspect browser storage, caches, IndexedDB, and cookies in the same context. */
  const leaks = await page.evaluate(async () => {
    const hits: string[] = [];
    const needles = ["meridian_session", "farid", "air_rate_per_kg", "fob_per_piece", "Northgate"];
    const has = (value: unknown) => {
      try {
        const s = typeof value === "string" ? value : JSON.stringify(value) ?? "";
        return needles.some((n) => s.includes(n));
      } catch {
        return false;
      }
    };
    if (sessionStorage.getItem("meridian-persona") !== null) hits.push("sessionStorage: meridian-persona");
    for (const [label, store] of [["localStorage", localStorage], ["sessionStorage", sessionStorage]] as const) {
      for (let i = 0; i < store.length; i++) {
        const key = store.key(i) ?? "";
        if (key !== "mcc-theme" && (has(key) || has(store.getItem(key)))) hits.push(`${label}: ${key}`);
      }
    }
    for (const name of await caches.keys()) {
      const cache = await caches.open(name);
      for (const req of await cache.keys()) {
        const res = await cache.match(req);
        if (has(req.url) || has(res ? await res.text() : "")) hits.push(`Cache ${name}: ${req.url}`);
      }
    }
    for (const { name = "" } of await indexedDB.databases()) {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const open = indexedDB.open(name);
        open.onsuccess = () => resolve(open.result);
        open.onerror = () => reject(open.error);
      });
      for (const store of db.objectStoreNames) {
        const rows = await new Promise((resolve) => {
          const all = db.transaction(store).objectStore(store).getAll();
          all.onsuccess = () => resolve(all.result);
          all.onerror = () => resolve([]);
        });
        if (has(rows)) hits.push(`IndexedDB ${name}/${store}`);
      }
      db.close();
    }
    if (has(document.cookie)) hits.push("document.cookie");
    return hits;
  });
  expect(leaks).toEqual([]);

  /* Direct API probes from the signed-out browser page must fail with 401. */
  const statuses = await page.evaluate(async () => {
    const s = await fetch("/api/state");
    const b = await fetch("/api/backup");
    return [s.status, b.status];
  });
  expect(statuses).toEqual([401, 401]);

  /* Account B (operator Jahid) signs into the exact same browser page. */
  await signIn(page, { username: "jahid", password: given.password });
  await page.getByLabel("Temporary password").fill(given.password);
  await page.getByLabel("New password", { exact: true }).fill("jahid fresh phrase");
  await page.getByLabel("New password again").fill("jahid fresh phrase");
  await page.getByRole("button", { name: "Save the new password" }).click();
  await expect(page.getByLabel("Good pieces")).toBeVisible();
  await expect(page.getByRole("group", { name: "View as" })).toHaveCount(0);

  await page.goto("/app/order/PO-2048");
  await expect(page.getByRole("heading", { name: "PO-2048" })).toBeVisible();
  await expect(page.getByRole("main")).not.toContainText("$");
  await expect(page.getByRole("region", { name: "Options" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Decision" })).toHaveCount(0);

  await page.locator("aside").getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
});

test("stale approved decision hides email approval and rebooking until the manager reviews", async ({ page }) => {
  await signIn(page);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Today");
  await post(page, "/demo/reset");

  const cmd = (persona: string, data: object) => page.request.post("/api/commands", { headers: { "x-meridian": "1", "x-persona": persona }, data });
  expect((await cmd("nadia", slip)).status()).toBe(200);
  expect((await cmd("nadia", { type: "condition", po: "PO-2048", kind: "lc_partial_shipment", state: "confirmed" })).status()).toBe(200);
  expect((await cmd("nadia", { type: "condition", po: "PO-2048", kind: "packing_split", state: "confirmed" })).status()).toBe(200);
  expect((await cmd("jahid", { type: "ready", po: "PO-2048", quantities: { Olive: 6250, Navy: 5750, Black: 3500 } })).status()).toBe(200);
  expect((await cmd("manager", { type: "decision", po: "PO-2048", option: "split" })).status()).toBe(200);

  await page.reload();
  await lookAs(page, "Merchandiser");
  await page.goto("/app/order/PO-2048");
  await expect(page.getByRole("button", { name: "Approve this email" })).toBeVisible();
  await expect(page.getByRole("button", { name: /They agreed/ })).toBeVisible();

  /* Mutate an underlying input (air freight rate) after decision approval. */
  expect((await cmd("nadia", { type: "figure", po: "PO-2048", name: "air_rate_per_kg", colour: "", value: 5 })).status()).toBe(200);
  await page.reload();

  await expect(page.getByRole("alert")).toContainText("Inputs changed, review");
  await expect(page.getByRole("button", { name: "Approve this email" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /They agreed/ })).toHaveCount(0);
});
