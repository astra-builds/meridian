import { expect, type Page } from "@playwright/test";

export const MANAGER = { username: "farid", password: "a long enough phrase" };

export async function signIn(page: Page, { username, password } = MANAGER) {
  await page.goto("/app");
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}
export const menu = (page: Page, name: string) => page.getByRole("navigation", { name: "Meridian" }).getByRole("button", { name }).click();
export const lookAs = async (page: Page, role: "Merchandiser" | "Manager" | "Operator") => {
  await page.getByRole("button", { name: role, exact: true }).click();
  await expect(page.getByRole("button", { name: role, exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Loading the records…")).toHaveCount(0);
};
/** The message at the foot of the screen after a save. */
export const said = (page: Page, text: string | RegExp) => expect(page.getByTestId("toast")).toHaveText(text);
export const post = (page: Page, path: string, data: object = {}) => page.request.post(`/api${path}`, { headers: { "x-meridian": "1" }, data });
