/* A company from nothing to a shipped order, every record typed into the screens. */
import { expect, test } from "@playwright/test";
import { MANAGER, menu, said, signIn } from "./helpers";

const day = (offset: number) => {
  const d = new Date(Date.now() + 6 * 3_600_000 + offset * 86_400_000);
  /* Fridays are off. */
  if (d.getUTCDay() === 5) d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

test("from an empty company to a shipped order, and back from a backup", async ({ page, browser }) => {
  test.setTimeout(120_000);
  await signIn(page);
  await menu(page, "Setup");
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download a backup" }).click()]);
  await download.saveAs(".e2e/backup.json.gz");

  await page.getByLabel("Type delete to confirm").fill("delete");
  await page.getByRole("button", { name: "Delete everything and start empty" }).click();
  await expect(page.getByText("Your own data", { exact: true }).first()).toBeVisible();
  await page.getByLabel("New factory").fill("Savar Unit");
  await page.getByLabel("New factory").press("Enter");
  await said(page, "Savar Unit added");
  await page.getByLabel("New person").fill("Salma");
  await page.getByLabel("New person").press("Enter");
  await said(page, "Salma added");
  await page.getByLabel("New person").fill("Badol");
  await page.getByLabel("Role").selectOption("operator");
  await page.getByLabel("New person").press("Enter");
  await said(page, "Badol added");

  /* On own data each person signs in as themselves. */
  const join = async (name: string) => {
    await page.getByRole("button", { name: `Give access to ${name}` }).click();
    await page.getByRole("button", { name: "Create", exact: true }).click();
    await expect(page.getByTestId("temporary-password")).toBeVisible();
    const temporary = await page.getByTestId("temporary-password").innerText();
    await page.getByRole("button", { name: "Done" }).click();
    const p = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
    await signIn(p, { username: name.toLowerCase(), password: temporary });
    await p.getByLabel("Temporary password").fill(temporary);
    await p.getByLabel("New password", { exact: true }).fill(MANAGER.password);
    await p.getByLabel("New password again").fill(MANAGER.password);
    await p.getByRole("button", { name: "Save the new password" }).click();
    await expect(p.getByRole("navigation", { name: "Meridian" }).first()).toBeVisible();
    return p;
  };
  const salma = await join("Salma");
  const badol = await join("Badol");

  await menu(salma, "Orders");
  await salma.getByRole("button", { name: "New order" }).click();
  await salma.getByRole("button", { name: "Create order" }).click();
  await expect(salma.getByRole("alert")).toContainText("Still empty: PO number");
  await salma.getByLabel("PO number").fill("A-100");
  await salma.getByLabel("Buyer", { exact: true }).selectOption("+");
  await salma.getByLabel("New buyer").fill("Nordic");
  await salma.getByLabel("New buyer").press("Enter");
  await expect(salma.getByLabel("Buyer", { exact: true })).not.toHaveValue("");
  await salma.getByLabel("Style").fill("Work shirt");
  await salma.getByLabel("Pieces", { exact: true }).first().fill("100");
  await salma.getByLabel("Ex-factory date").fill(day(30));
  await salma.getByLabel("Colour 1", { exact: true }).fill("Blue");
  await salma.getByLabel("Pieces", { exact: true }).nth(1).fill("100");
  await salma.getByLabel(/Fabric per piece/).fill("1.5");
  await salma.getByLabel("Main fabric").fill("Oxford");
  await salma.getByLabel("Supplier", { exact: true }).selectOption("+");
  await salma.getByLabel("New supplier").fill("Meghna");
  await salma.getByLabel("New supplier").press("Enter");
  await expect(salma.getByLabel("Supplier", { exact: true })).not.toHaveValue("");
  await salma.getByLabel("Route").fill("CGP → HAM");
  await salma.getByLabel("Cut-off", { exact: true }).fill(day(33));
  await salma.getByLabel("Departs", { exact: true }).fill(day(36));
  await salma.getByRole("button", { name: "Create order" }).click();
  await expect(salma.getByRole("heading", { name: "A-100" })).toBeVisible();

  await menu(badol, "Materials");
  await badol.getByRole("button", { name: /Oxford · Blue/ }).click();
  await badol.getByLabel(/Received today/).fill("150");
  await badol.getByRole("button", { name: "Save arrival" }).click();
  await said(badol, "Arrival recorded");

  const today = new Date(Date.now() + 6 * 3_600_000);
  if (today.getUTCDay() !== 5) {
    await menu(badol, "Floor entry");
    for (const stage of ["cutting", "sewing", "finishing", "packing"]) {
      await badol.getByLabel("Stage").selectOption(stage);
      await badol.getByLabel("Good pieces").fill("100");
      await badol.getByRole("button", { name: "Save report" }).click();
      await expect(badol.getByRole("listitem").filter({ hasText: new RegExp(stage, "i") }).first()).toBeVisible();
      await expect(badol.getByLabel("Good pieces")).toHaveValue("");
    }
    await menu(salma, "Today");
    await salma.getByRole("button", { name: /Record what has left/ }).click({ timeout: 10_000 });
    await salma.getByRole("button", { name: "Record and close the order" }).click();
    await said(salma, "A-100 shipped and closed");
  }

  await menu(page, "Setup");
  await page.getByLabel("Put a backup back").setInputFiles(".e2e/backup.json.gz");
  await page.getByLabel("Type replace to confirm").fill("replace");
  await page.getByRole("button", { name: "Replace all records" }).click();
  await expect(page.getByText("Illustrative data")).toBeVisible({ timeout: 15_000 });
  await menu(page, "Orders");
  await expect(page.getByRole("heading", { name: "PO-2048" })).toBeVisible();
});
