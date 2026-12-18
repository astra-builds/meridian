/* Security, shared-device isolation, cache headers, stale-decision guards, and What-If simulator guards. */
import AxeBuilder from "@axe-core/playwright";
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

test("What-If simulator previews levers in memory, blocks approvals, survives recovery, and passes a11y", async ({ page }) => {
  await signIn(page);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Today");
  await post(page, "/demo/reset");

  const cmd = (persona: string, data: object) => page.request.post("/api/commands", { headers: { "x-meridian": "1", "x-persona": persona }, data });
  expect((await cmd("nadia", slip)).status()).toBe(200);
  expect((await cmd("nadia", { type: "condition", po: "PO-2048", kind: "lc_partial_shipment", state: "confirmed" })).status()).toBe(200);
  expect((await cmd("nadia", { type: "condition", po: "PO-2048", kind: "packing_split", state: "confirmed" })).status()).toBe(200);
  expect((await cmd("jahid", { type: "ready", po: "PO-2048", quantities: { Olive: 6250, Navy: 5750, Black: 3500 } })).status()).toBe(200);

  await lookAs(page, "Manager");
  await page.goto("/app/order/PO-2048");
  const options = page.getByRole("region", { name: "Options" });
  const split = options.getByRole("article").filter({ has: page.getByRole("heading", { name: "Split the shipment" }) });
  await expect(split).toContainText("+$8,000");
  await expect(split.getByRole("button", { name: "Approve: propose to buyer" })).toBeEnabled();

  /* Open Try what-if: reject air rate below sea rate, then raise to $6.50/kg: split becomes +$12,000, Approve & Explain lock. */
  await options.getByRole("button", { name: "Try what-if" }).click();
  await options.getByLabel("Air freight per kg ($)").fill("0.25");
  await expect(options).toContainText("Must be at least $0.50 (sea rate).");
  await expect(options.getByRole("status")).toHaveCount(0);
  await options.getByLabel("Air freight per kg ($)").fill("6.5");
  await expect(options.getByRole("status")).toContainText("Simulated · Illustrative what-if — nothing saved");
  await expect(options.getByRole("status")).toContainText("Packed between");
  await expect(options.getByRole("status").getByText("Assumptions")).toBeVisible();
  await expect(split).toContainText("+$12,000");
  await expect(split.getByRole("button", { name: "Reset to recorded to approve" })).toBeDisabled();
  await expect(options.getByRole("button", { name: "Explain the trade-offs" })).toBeDisabled();

  /* Check accessibility with the What-If panel open and simulated banner visible in dark and light themes. */
  const darkAxe = await new AxeBuilder({ page }).include('section[aria-label="Options"]').withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"]).analyze();
  expect(darkAxe.violations).toEqual([]);
  await page.getByRole("button", { name: "Light theme" }).click();
  await page.waitForTimeout(300);
  const lightAxe = await new AxeBuilder({ page }).include('section[aria-label="Options"]').withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"]).analyze();
  expect(lightAxe.violations).toEqual([]);
  await page.getByRole("button", { name: "Dark theme" }).click();

  /* Narrow phone widths (320px & 375px) must not overflow sideways while the What-If panel & banner are open. */
  for (const width of [320, 375]) {
    await page.setViewportSize({ width, height: 800 });
    await page.waitForTimeout(200);
    const over = await page.evaluate(() => Math.max(document.querySelector("main")!.scrollWidth - document.querySelector("main")!.clientWidth, document.documentElement.scrollWidth - innerWidth));
    expect(over, `horizontal overflow at ${width}px`).toBeLessThanOrEqual(0);
  }
  await page.setViewportSize({ width: 1280, height: 800 });

  /* Check PO-2048 sewing slider matches recorded 2640 number input exactly. */
  await expect(options.getByLabel("Daily sewing pace (pcs/day)", { exact: true })).toHaveValue("2640");
  await expect(options.getByLabel("Daily sewing pace slider")).toHaveValue("2640");

  /* Test Split ready pieces slider & −1 working day stepper button, then recover (!needed) via arrival date. */
  await options.getByLabel("Split ready pieces slider").fill("10000");
  await expect(options.getByLabel("Split ready pieces", { exact: true })).toHaveValue("10000");
  await expect(split).toContainText("+$38,400");
  await options.getByRole("button", { name: "−1 working day" }).click();
  await expect(options.getByLabel("Missing material arrival")).toHaveValue("2026-12-27");
  await options.getByLabel("Missing material arrival").fill("2026-12-22");
  await expect(options).toContainText("No decision would be needed");
  await expect(options.getByRole("status")).toContainText("Simulated · Illustrative what-if — nothing saved");
  await expect(options.getByLabel("Missing material arrival")).toBeVisible();

  /* One-click Reset to recorded restores the recorded $8,000 split and re-enables Approve. */
  await options.getByRole("status").getByRole("button", { name: "Reset to recorded" }).click();
  await expect(options.getByRole("status")).toHaveCount(0);
  await expect(split).toContainText("+$8,000");
  await expect(split.getByRole("button", { name: "Approve: propose to buyer" })).toBeEnabled();

  /* Merchandiser sees "Reset to recorded to suggest" (disabled) when simulating, and "Suggest to the manager" enabled after reset. */
  await lookAs(page, "Merchandiser");
  await page.goto("/app/order/PO-2048");
  const air = options.getByRole("article").filter({ has: page.getByRole("heading", { name: "Air everything" }) });
  await expect(air.getByRole("button", { name: "Suggest to the manager" })).toBeEnabled();
  await expect(split.getByRole("button", { name: "Suggest to the manager" })).toBeEnabled();
  await options.getByRole("button", { name: "Try what-if" }).click();
  await options.getByLabel("FOB price per piece ($)", { exact: true }).fill("24");
  await expect(air.getByRole("button", { name: "Reset to recorded to suggest" })).toBeDisabled();
  await expect(split.getByRole("button", { name: "Reset to recorded to suggest" })).toBeDisabled();
  await options.getByRole("status").getByRole("button", { name: "Reset to recorded" }).click();
  await expect(air.getByRole("button", { name: "Suggest to the manager" })).toBeEnabled();
  await expect(split.getByRole("button", { name: "Suggest to the manager" })).toBeEnabled();

  /* Newly created zero-figure order (PO-2055 shape): sewing+packing 300 shows bottleneck; raising cutting+finishing moves finish; air+kg+sea computes +$3,840. */
  expect(
    (
      await cmd("nadia", {
        type: "order_create",
        order: {
          poNumber: "PO-2055",
          buyerId: "northgate",
          merchandiserId: "nadia",
          factoryId: "ctg2",
          style: "t-notch",
          qty: 1200,
          exFactoryDate: "2026-12-26",
          colours: [],
          materials: [],
          stages: [
            { stage: "cutting", start: "2026-12-09", daily: 150 },
            { stage: "sewing", start: "2026-12-13", daily: 150 },
            { stage: "finishing", start: "2026-12-15", daily: 150 },
            { stage: "packing", start: "2026-12-17", daily: 150 },
          ],
          shipment: { route: "CGP → HAM", vessel: "To be named", cutoff: "2026-12-28", etd: "2026-12-31", mode: "sea", rest: null, next: null },
        },
      })
    ).status(),
  ).toBe(200);
  await page.goto("/app/order/PO-2055");
  const opts2055 = page.getByRole("region", { name: "Options" });
  await opts2055.getByRole("button", { name: "Try what-if" }).click();
  await expect(opts2055).toContainText("Missing for air/split freight cost: chargeable kg per piece, air freight rate, sea freight rate.");
  await opts2055.getByLabel("Daily sewing pace (pcs/day)", { exact: true }).fill("300");
  await opts2055.getByLabel("Daily packing pace (pcs/day)", { exact: true }).fill("300");
  await expect(opts2055).toContainText("Cutting (150/day) and finishing (150/day) are the bottleneck");
  await expect(opts2055.getByRole("status")).toContainText("Sat 2 Jan");
  await opts2055.getByLabel("Air freight per kg ($)", { exact: true }).fill("4.50");
  await expect(opts2055).toContainText("Missing for air/split freight cost: chargeable kg per piece, sea freight rate.");
  await opts2055.getByLabel("Chargeable kg per piece", { exact: true }).fill("0.8");
  await opts2055.getByLabel("Sea freight per kg ($)", { exact: true }).fill("0.50");
  const air2055 = opts2055.getByRole("article").filter({ has: page.getByRole("heading", { name: "Air everything" }) });
  await expect(air2055).toContainText("+$3,840");
  await opts2055.getByLabel("Daily cutting pace (pcs/day)", { exact: true }).fill("300");
  await opts2055.getByLabel("Daily finishing pace (pcs/day)", { exact: true }).fill("300");
  await expect(opts2055.getByRole("status")).toContainText("Mon 28 Dec");
  await expect(opts2055).toContainText("No decision would be needed");

  /* On an order without colours (PO-2051), Split & material arrival are disabled and slowing pace opens simulated options. */
  await page.goto("/app/order/PO-2051");
  const opts2051 = page.getByRole("region", { name: "Options" });
  await expect(opts2051).toContainText("No decision needed");
  await opts2051.getByRole("button", { name: "Try what-if" }).click();
  await expect(opts2051.getByLabel("Split ready pieces", { exact: true })).toBeDisabled();
  await expect(opts2051.getByLabel("Missing material arrival")).toBeDisabled();
  await opts2051.getByLabel("Daily packing pace (pcs/day)", { exact: true }).fill("1000");
  await expect(opts2051.getByRole("status")).toContainText("Misses");
  await expect(opts2051.getByRole("heading", { name: "Air everything" })).toBeVisible();

  /* Reload PO-2048 confirms zero DB writes occurred. */
  await lookAs(page, "Manager");
  await page.goto("/app/order/PO-2048");
  await expect(page.getByRole("region", { name: "Options" }).getByRole("article").filter({ has: page.getByRole("heading", { name: "Split the shipment" }) })).toContainText("+$8,000");
});
