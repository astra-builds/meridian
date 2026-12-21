import AxeBuilder from "@axe-core/playwright";
/* The demo, as a presenter would click it, with the manager watching in a second window. */
import { expect, test } from "@playwright/test";
import { lookAs, menu, post, said, signIn } from "./helpers";

test("PO-2048: typo, slip, options, decision, email, agreement", async ({ page, context }) => {
  await signIn(page);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Today");
  await post(page, "/demo/reset");
  await page.reload();
  const boss = await context.newPage();
  await boss.goto("/app");
  await lookAs(boss, "Manager");

  await lookAs(page, "Operator");
  await page.getByLabel("Good pieces").fill("18500");
  await expect(page.getByRole("alert")).toContainText("above the order's 18,000");
  await expect(page.getByRole("button", { name: "Save report" })).toBeDisabled();
  /* What was typed stays on screen: dropping the point would turn 12.5 into 125. */
  for (const typed of ["12.5", "12,5", "1e5"]) {
    await page.getByLabel("Good pieces").fill(typed);
    await expect(page.getByLabel("Good pieces")).toHaveValue(typed);
    await expect(page.getByRole("alert")).toContainText("Good pieces must be a whole number");
    await expect(page.getByRole("button", { name: "Save report" })).toBeDisabled();
  }
  await page.getByLabel("Good pieces").fill("1,850");
  await page.getByLabel("Reject").fill("2.5");
  await expect(page.getByRole("alert")).toContainText("Reject must be a whole number");
  await expect(page.getByRole("button", { name: "Save report" })).toBeDisabled();
  await page.getByLabel("Reject").fill("");
  await page.getByRole("button", { name: "Save report" }).click();
  await said(page, "Report saved");

  await lookAs(page, "Merchandiser");
  await menu(page, "Materials");
  await page.getByRole("button", { name: /twill · Olive/ }).click();
  await page.getByLabel(/Paste what they sent/).fill("4,000 m will reach you on 28 Dec");
  await page.getByRole("button", { name: "Read the note" }).click();
  await expect(page.getByLabel("Arrives on")).toHaveValue("2026-12-28");
  /* What was pasted is kept as it came: there is no box to reword it in. */
  await expect(page.getByText("Original message, saved as it came")).toBeVisible();
  await expect(page.getByLabel("Note (optional)")).toHaveCount(0);
  await page.getByRole("button", { name: "Save promise" }).click();
  await said(page, "Supplier promise recorded");
  await expect(boss.getByRole("button", { name: /Choose how to ship this order/ })).toBeVisible({ timeout: 8000 });

  await page.goto("/app/order/PO-2048");
  await expect(page.getByText("+6 days")).toBeVisible();
  await page.getByLabel("Letter of credit allows partial shipment").selectOption("confirmed");
  await said(page, "Condition recorded");
  await expect(page.getByLabel("Packing assortment allows a split")).toBeEnabled();
  await page.getByLabel("Packing assortment allows a split").selectOption("confirmed");
  await expect(page.getByText(/Not yet confirmed: packing/)).toHaveCount(0);

  /* What contributed: the buyer's supplier, without which the vessel would have been made. */
  const whose = page.getByRole("region", { name: "Contributing delays" });
  await expect(whose).toContainText("Sun 27 Dec, 1 working day late and on the vessel");
  await expect(whose).toContainText("Alba Fabrics changed its date");
  await expect(whose).toContainText("chosen by the buyer");
  await expect(whose).toContainText("1 working day not explained by any recorded delay");
  await expect(whose).toContainText("Liability is not assessed here");
  /* The supplier's words were kept; the buyer has not been told until a notice is approved. */
  const evidence = page.getByRole("region", { name: "Evidence check" });
  await expect(evidence).toContainText("The supplier's own words are saved.");
  await expect(evidence).toContainText("The buyer has not been told.");
  await evidence.getByText("Tell the buyer early").click();
  await expect(evidence).not.toContainText("$");
  await evidence.getByRole("button", { name: "Approve this notice" }).click();
  await said(page, /Notice approved/);
  await expect(evidence).toContainText("Meridian cannot tell that it was sent.");

  await lookAs(page, "Operator");
  await page.goto("/app/order/PO-2048");
  await expect(page.getByRole("main")).not.toContainText("$");
  for (const [colour, pieces] of [["Olive", "6250"], ["Navy", "5750"], ["Black", "3500"]]) await page.getByLabel(new RegExp(`^${colour}`)).fill(pieces);
  await page.getByRole("button", { name: "Confirm quantities" }).click();
  await said(page, "Ready quantity confirmed");

  await boss.getByRole("button", { name: /Choose how to ship this order/ }).click();
  const split = boss.getByRole("article").filter({ has: boss.getByRole("heading", { name: "Split the shipment" }) });
  await expect(split).toContainText("+$8,000");
  await expect(split).toContainText("$49,600 less than flying everything (86% less)");
  await split.getByRole("button", { name: "Approve: propose to buyer" }).click();
  await said(boss, "Split the shipment approved");

  /* Opened from the menu, not by its address: the order on screen must stay when it stops being the most urgent. */
  await lookAs(page, "Merchandiser");
  await menu(page, "Orders");
  await expect(page.getByRole("heading", { name: "PO-2048" })).toBeVisible();
  const decision = page.getByRole("region", { name: "Decision" });
  await expect(decision).toContainText("2,500 pieces · by air");
  await expect(decision).not.toContainText("$");
  await page.getByRole("button", { name: "Approve this email" }).click();
  await said(page, /Email approved/);
  await page.getByLabel("What they said").fill("Agreed by phone");
  await page.getByRole("button", { name: /They agreed/ }).click();
  await said(page, /Rebooked/);
  await expect(page.getByRole("button", { name: /They agreed/ })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "PO-2048" })).toBeVisible();
  await expect(page.getByText("No rule has fired.", { exact: false })).toBeVisible();

  /* The cost to discuss: the manager approves the request, the merchandiser records the answer. */
  const pays = (p: typeof page) => p.getByRole("region", { name: "Cost to discuss with the buyer" });
  await boss.goto("/app/order/PO-2048");
  await pays(boss).getByLabel("Ask the buyer to pay ($)").fill("9000");
  await expect(pays(boss).getByRole("button", { name: "Approve this request" })).toBeDisabled();
  await pays(boss).getByLabel("Ask the buyer to pay ($)").fill("8000");
  await expect(pays(boss)).toContainText("moved from Tue 22 Dec to Mon 28 Dec");
  await pays(boss).getByRole("button", { name: "Approve this request" }).click();
  await said(boss, /Request approved/);
  await pays(page).getByLabel("They will pay ($)").fill("4000");
  await pays(page).getByLabel("Their answer on the cost").fill("Half, on the next invoice");
  await pays(page).getByRole("button", { name: "Record answer" }).click();
  await expect(pays(page)).toContainText("The buyer pays $4,000 of $8,000");
});

test("the server going away is said plainly, and the screen recovers", async ({ page }) => {
  await signIn(page);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Today");
  await page.route("**/api/**", (route) => route.abort());
  await expect(page.getByRole("alert")).toContainText("Not updating", { timeout: 20_000 });
  await page.unroute("**/api/**");
  await expect(page.getByRole("alert")).toHaveCount(0, { timeout: 15_000 });
});

test("an order too big for the set hours is caught before the yes, and a later date fits", async ({ page }) => {
  await signIn(page);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Today");
  await post(page, "/demo/reset");
  await menu(page, "Orders");
  await page.getByRole("button", { name: "Can we take it?" }).click();
  await page.getByLabel("Pieces", { exact: true }).fill("60000");
  await page.getByLabel("Pieces one line sews a day").fill("1000");
  await page.getByLabel("Ex-factory date the buyer wants").fill("2027-01-11");
  const answer = page.getByRole("region", { name: "Answer" });
  await expect(answer).toContainText("Above the set limit");
  await expect(answer).toContainText("Over the limit");
  await page.getByLabel("Ex-factory date the buyer wants").fill("2027-01-20");
  await expect(answer).toContainText("Yes, in normal hours");
  await page.getByRole("button", { name: "Enter this order" }).click();
  await expect(page.getByLabel("Pieces", { exact: true }).first()).toHaveValue("60000");
  await expect(page.getByLabel("Ex-factory date")).toHaveValue("2027-01-20");
});

test("analytics: a stop and its reason count at once, and the floor sees no money", async ({ page }) => {
  await signIn(page);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Today");
  await post(page, "/demo/reset");
  await menu(page, "Analytics");
  const cost = page.getByRole("region", { name: "Cost of late orders", exact: true });
  await expect(cost).toContainText("was never raised with them");
  await expect(page.getByRole("region", { name: "Sewing lines", exact: true })).toContainText("Line 7 swings the most");
  await expect(page.getByRole("region", { name: "Why lines stopped" })).not.toContainText("Other");

  await lookAs(page, "Operator");
  await page.getByLabel("Stage").selectOption("sewing");
  await page.getByLabel("Good pieces").fill("900");
  await page.getByLabel("Downtime (min)").fill("240");
  await page.getByLabel("What stopped the line?").selectOption("Other");
  await page.getByRole("button", { name: "Save report" }).click();
  await said(page, "Report saved");
  await menu(page, "Analytics");
  await expect(page.getByRole("region", { name: "Why lines stopped" })).toContainText("Other 4 h");
  await expect(page.getByRole("region", { name: "Suppliers" })).toContainText("Alba Fabrics");
  await expect(page.getByRole("main")).not.toContainText("$");

  /* A past order opens from the list, with its cause and the buyer's answer. */
  await lookAs(page, "Manager");
  await menu(page, "Analytics");
  await cost.getByRole("button", { name: "PO-1238" }).click();
  await expect(page.getByRole("region", { name: "Cost to discuss with the buyer" })).toContainText("The buyer pays $18,000 of $18,000");
});

test("a disruption is tried on every order, shows its working and its gaps, and saves nothing", async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Today");
  await post(page, "/demo/reset");
  const version = async () => (await (await page.request.get("/api/state")).json()) as { rows: object };
  const before = JSON.stringify((await version()).rows);
  await menu(page, "What if");
  await expect(page.getByText("Nothing here has happened and nothing is saved.")).toBeVisible();
  const buffers = page.getByRole("region", { name: "Buffers today" });
  await expect(buffers.getByRole("listitem").first()).toContainText("PO-2051");

  await page.getByLabel("Factory", { exact: true }).selectOption({ label: "Dhaka · Unit 3" });
  await page.getByLabel("Output", { exact: true }).selectOption("closed");
  await page.getByLabel("For how many working days").fill("3");
  const result = page.getByRole("region", { name: "Result" });
  await expect(result).toContainText("No order needs a way out");
  await page.getByLabel("For how many working days").fill("4");
  await expect(result).toContainText("$8,000");
  const row = result.getByRole("listitem").filter({ hasText: "PO-2048" });
  await row.getByText("Show the working").click();
  for (const part of ["Dhaka · Unit 3 closed for 4 working days from Mon 21 Dec", "Cut-off Tue 29 Dec", "2,500 pieces × 0.8 kg × ($4.50 air − $0.50 sea per kg) = $8,000", "Rates entered by Nadia, Wed 9 Dec", "Storage, handling, bank charges"]) await expect(row).toContainText(part);

  /* A rate that was never entered is a gap, not a zero. */
  await page.getByLabel("Factory", { exact: true }).selectOption({ label: "Chattogram · Unit 2" });
  await page.getByLabel("For how many working days").fill("10");
  await expect(result.getByRole("listitem").filter({ hasText: "PO-2066" })).toContainText("Not priced: chargeable kg per piece");
  await expect(result).toContainText("1 order not priced");
  await page.getByLabel("For how many working days").fill("0");
  await expect(page.getByRole("alert")).toContainText("A whole number from 1 to 60");
  await expect(result).toHaveCount(0);

  /* What to protect first: it helps at Dhaka, and says so when it does not at Gazipur. */
  const protect = page.getByRole("region", { name: "What to protect first" });
  await page.getByLabel("Factory", { exact: true }).selectOption({ label: "Dhaka · Unit 3" });
  await page.getByLabel("Output", { exact: true }).selectOption("percent");
  await page.getByLabel("For how many working days").fill("10");
  await expect(protect).toContainText("no order would miss its vessel, instead of 1");
  await expect(protect.getByRole("row").nth(1)).toContainText("1. PO-2048");
  await page.getByLabel("Factory", { exact: true }).selectOption({ label: "Gazipur · Unit 1" });
  await page.getByLabel("For how many working days").fill("12");
  await expect(protect).toContainText("No fewer orders missed: the miss moves to PO-2063");
  for (const theme of ["Light theme", "Dark theme"]) {
    await page.getByRole("button", { name: theme }).click();
    await page.waitForTimeout(900);
    expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"]).analyze()).violations.map((v) => `${v.id}: ${v.nodes[0].html}`)).toEqual([]);
  }
  for (const width of [320, 768]) {
    await page.setViewportSize({ width, height: 800 });
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => document.querySelector("main")!.scrollWidth - document.querySelector("main")!.clientWidth)).toBeLessThanOrEqual(0);
  }
  await page.setViewportSize({ width: 1440, height: 900 });

  expect(JSON.stringify((await version()).rows)).toBe(before);
  await lookAs(page, "Merchandiser");
  await menu(page, "What if");
  await page.getByLabel("Output", { exact: true }).selectOption("percent");
  await expect(page.getByText("Only your own orders are tried.", { exact: false })).toHaveCount(1);
  await expect(protect).toHaveCount(0);
  await lookAs(page, "Operator");
  await expect(page.getByRole("navigation", { name: "Meridian" }).getByRole("button", { name: "What if" })).toHaveCount(0);
  await page.goto("/app/what-if");
  await expect(page.getByText("Hypothetical.")).toHaveCount(0);
});
