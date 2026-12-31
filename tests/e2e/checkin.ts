import { expect, type Locator, type Page } from "@playwright/test";

type File = { name: string; mimeType: string; buffer: Buffer } | string;

/** Tap a habit and pick a file: ends on the preview. */
export async function pickProof(page: Page, task: Locator, file: File) {
  await task.click();
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: /^Choose from Library/ }).click();
  await (await chooser).setFiles(file);
}
/** The whole check-in, as a person does it. */
export async function checkIn(page: Page, task: Locator, file: File) {
  await pickProof(page, task, file);
  await page.getByRole("button", { name: "Check in", exact: true }).click();
  await expect(page.locator(".proof-sheet")).toHaveCount(0);
}
export const nextTask = (page: Page) => page.locator(".task:not(.task-done)").first();
