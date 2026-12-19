/* Every screen, in both themes and on a phone: accessibility rules and layout. */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { post, signIn } from "./helpers";

const SCREENS = ["/app", "/app/order", "/app/order/PO-2048", "/app/order/PO-2066/edit", "/app/new", "/app/check", "/app/what-if", "/app/materials", "/app/floor", "/app/analytics", "/app/setup", "/app/account"];
const slip = { type: "promise", requirementId: "mat-po-2048-olive", qty: 4000, date: "2026-12-28", via: "phone", note: "", replaces: "mat-po-2048-olive-eta" };

async function problems(page: Page, skip: string[] = []) {
  /* Fades are over, so colours are measured as they stay. */
  await page.waitForTimeout(1200);
  const { violations } = await new AxeBuilder({ page }).disableRules(skip).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"]).analyze();
  return violations.flatMap((v) => v.nodes.slice(0, 4).map((n) => `${v.id}: ${n.target.join(" ")} ${(n.any[0]?.message ?? "").slice(0, 160)}`));
}
const ready = (page: Page) => expect(page.getByText("Loading the records…")).toHaveCount(0);

for (const theme of ["dark", "light"]) {
  test(`${theme} theme passes the accessibility rules on every screen`, async ({ page }) => {
    test.setTimeout(210_000);
    await page.addInitScript((t) => localStorage.setItem("mcc-theme", t), theme);
    await page.goto("/app");
    const found: Record<string, string[]> = { "sign in": await problems(page) };
    await signIn(page);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Today");
    await post(page, "/demo/reset");
    /* At risk, so the options and conditions are on the screen. */
    await page.request.post("/api/commands", { headers: { "x-meridian": "1", "x-persona": "nadia" }, data: slip });
    for (const persona of ["nadia", "jahid"]) {
      await page.evaluate((p) => sessionStorage.setItem("meridian-persona", p), persona);
      for (const path of persona === "nadia" ? SCREENS : ["/app/floor", "/app/order/PO-2048", "/app/analytics"]) {
        await page.goto(path);
        await ready(page);
        found[`${persona} ${path}`] = await problems(page);
      }
    }
    expect(Object.fromEntries(Object.entries(found).filter(([, list]) => list.length))).toEqual({});
  });
}

test("nothing scrolls sideways at phone, tablet or laptop width", async ({ page }) => {
  /* Twelve screens at four widths. */
  test.setTimeout(180_000);
  await signIn(page);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Today");
  const wide: string[] = [];
  for (const width of [320, 375, 768, 1024]) {
    await page.setViewportSize({ width, height: 800 });
    for (const path of SCREENS) {
      await page.goto(path);
      await ready(page);
      await expect(page.getByRole("main")).toBeVisible();
      await page.waitForTimeout(400);
      const over = await page.evaluate(() => Math.max(document.querySelector("main")!.scrollWidth - document.querySelector("main")!.clientWidth, document.documentElement.scrollWidth - innerWidth));
      if (over > 0) {
        const culprit = await page.evaluate(() => [...document.querySelectorAll("main *")].filter((e) => e.getBoundingClientRect().right > innerWidth - 11).map((e) => `${e.tagName} ${e.className}`.slice(0, 90)).at(0));
        wide.push(`${width} ${path} +${over}: ${culprit}`);
      }
    }
  }
  expect(wide).toEqual([]);
});

test("a window made larger after entering shows the whole screen", async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 600 });
  await signIn(page);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Today");
  await page.setViewportSize({ width: 1920, height: 1080 });
  await expect.poll(() => page.evaluate(() => document.elementFromPoint(innerWidth - 12, innerHeight - 12)?.closest("[data-cc]") !== null)).toBe(true);
  expect(await page.evaluate(() => getComputedStyle(document.querySelector("[data-cc]")!.closest(".fixed.z-\\[100\\]")!.parentElement!).clipPath)).toBe("none");
});

test("a report can be entered with the keyboard alone", async ({ page }) => {
  await signIn(page);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Today");
  await post(page, "/demo/reset");
  await page.evaluate(() => sessionStorage.setItem("meridian-persona", "jahid"));
  await page.goto("/app/floor");
  await expect(page.getByLabel("Good pieces")).toBeVisible();
  /* The first stop skips the menu. */
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to the content" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main")).toBeFocused();
  for (let i = 0; i < 12 && !(await page.getByLabel("Good pieces").evaluate((e) => e === document.activeElement)); i++) await page.keyboard.press("Tab");
  await expect(page.getByLabel("Good pieces")).toBeFocused();
  await page.keyboard.type("1850");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("toast")).toHaveText("Report saved");
});

/* Its sections are dim until they are scrolled to, so contrast cannot be judged standing still. */
test("the story page passes the accessibility rules", async ({ page }) => {
  await page.goto("/");
  await page.waitForTimeout(2500);
  expect(await problems(page, ["color-contrast"])).toEqual([]);
});
