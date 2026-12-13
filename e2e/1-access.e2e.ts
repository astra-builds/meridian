import { expect, test } from "@playwright/test";
import { MANAGER, lookAs, menu, signIn } from "./helpers";

test("the first account is created once, then everyone signs in", async ({ page, browser }) => {
  await page.goto("/app");
  await expect(page.getByRole("heading", { name: "Create the first account" })).toBeVisible();
  await page.getByLabel("Username").fill(MANAGER.username);
  await page.getByLabel("Password").fill(MANAGER.password);
  await page.getByRole("button", { name: "Create the account" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Today");

  const stranger = await (await browser.newContext()).newPage();
  await stranger.goto("/app/order/PO-2048");
  await expect(stranger.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await expect(stranger.getByText("PO-2048")).toHaveCount(0);
});

test("a colleague gets access, chooses a password, sees their own work, and loses access at once", async ({ page, browser }) => {
  await signIn(page);
  await lookAs(page, "Manager");
  await menu(page, "Setup");
  await page.getByRole("button", { name: "Give access to Jahid" }).click();
  await page.getByRole("button", { name: "Create", exact: true }).click();
  const temporary = await page.getByTestId("temporary-password").innerText();

  const phone = await (await browser.newContext({ viewport: { width: 375, height: 800 } })).newPage();
  await signIn(phone, { username: "jahid", password: temporary });
  await phone.getByLabel("Temporary password").fill(temporary);
  await phone.getByLabel("New password", { exact: true }).fill("jahid long phrase");
  await phone.getByLabel("New password again").fill("jahid long phrase");
  await phone.getByRole("button", { name: "Save the new password" }).click();
  await expect(phone.getByLabel("Good pieces")).toBeVisible();
  await expect(phone.getByRole("group", { name: "View as" })).toHaveCount(0);

  await page.getByRole("button", { name: "Take away access from Jahid" }).click();
  await expect(phone.getByRole("heading", { name: "Sign in" })).toBeVisible({ timeout: 10_000 });
});
