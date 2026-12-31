import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Page } from "@playwright/test";

const A11Y = ["wcag2a", "wcag2aa", "wcag21aa"];
const nav = (page: Page) => page.getByRole("navigation", { name: "App sections" });
async function tab(page: Page, name: "Friends" | "League" | "Tasks") {
  await nav(page).getByRole("button", { name }).click();
  await expect(page).toHaveURL(new RegExp(`tab=${name.toLowerCase()}`));
}
async function signup(page: Page, name: string, suffix: number) {
  await page.getByRole("button", { name: "New here? Create an account" }).click();
  await page.getByLabel("Display name").fill(name);
  await page.getByLabel("Email", { exact: true }).fill(`${name.toLowerCase()}-${suffix}@example.com`);
  await page.getByLabel("Password", { exact: true }).fill("local-test-password");
  await page.getByRole("button", { name: "Create account", exact: true }).click();
}
async function axe(page: Page, label: string) {
  await page.waitForTimeout(350);
  const r = await new AxeBuilder({ page }).withTags(A11Y).analyze();
  expect(r.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) })), label).toEqual([]);
}
const box = (p: Page) => p.getByRole("textbox", { name: "Message" });
async function say(p: Page, text: string) {
  await box(p).fill(text);
  await p.getByRole("button", { name: "Send" }).click();
  await expect(p.locator(".bubble-row.mine:not(.pending)").filter({ hasText: text })).toBeVisible();
}

test("league chat and direct messages between two people", async ({ browser }) => {
  test.setTimeout(120_000);
  const [a, b] = await Promise.all([0, 1].map(() => browser.newContext({ viewport: { width: 390, height: 844 } })));
  const [ana, ben] = await Promise.all([a.newPage(), b.newPage()]);
  const errors: string[] = [];
  for (const p of [ana, ben]) p.on("pageerror", (e) => errors.push(e.message));
  const suffix = Date.now();
  try {
    await ana.goto("/login");
    await signup(ana, "Ana", suffix);
    await ana.getByLabel("League name").fill("Chat crew");
    await ana.getByRole("button", { name: "Create league", exact: true }).click();
    await expect(ana.getByRole("heading", { name: "Tasks" })).toBeVisible();
    await tab(ana, "League");
    await ana.getByRole("button", { name: "Invite", exact: true }).click();
    const invite = await ana.getByLabel("Invite link").inputValue();
    await ana.keyboard.press("Escape");
    await ben.goto(invite);
    await ben.getByRole("link", { name: "Continue", exact: true }).click();
    await signup(ben, "Ben", suffix);
    await ben.getByRole("button", { name: "Join league", exact: true }).click();
    await expect(ben.getByRole("heading", { name: "Tasks" })).toBeVisible();

    // Ana posts in the league chat.
    await ana.locator(".clan-actions").getByRole("button", { name: "Chat", exact: true }).click();
    await expect(ana.getByRole("dialog", { name: "Chat with Chat crew" })).toBeVisible();
    await say(ana, "Gym at 6 tonight?");
    await axe(ana, "league chat");
    await ana.getByRole("button", { name: "Back" }).click();

    // Ben gets an unread badge, reads it (which clears it) and replies.
    await tab(ben, "Friends");
    await expect(nav(ben).getByLabel("1 new in chats")).toBeVisible({ timeout: 25_000 });
    await expect(ben.getByRole("button", { name: /^Chat crew, 1 unread: Ana: Gym at 6 tonight\?/ })).toBeVisible();
    await ben.getByRole("button", { name: /^Chat crew, 1 unread/ }).click();
    await expect(ben.locator(".bubble").filter({ hasText: "Gym at 6 tonight?" })).toBeVisible();
    await say(ben, "I'm in 💪");
    // Ana sees it arrive while she has the chat open (local mode checks every few seconds).
    await ana.locator(".clan-actions").getByRole("button", { name: /^Chat/ }).click();
    await expect(ana.locator(".bubble").filter({ hasText: "I'm in 💪" })).toBeVisible({ timeout: 15_000 });
    await ana.getByRole("button", { name: "Back" }).click();
    await ben.getByRole("button", { name: "Back" }).click();
    await expect(nav(ben).getByLabel(/new in chats/)).toHaveCount(0);

    // Direct message from Ben to Ana; Ana's reply arrives live.
    await ben.locator('.chat-row:has([aria-label="Ana\'s profile"]) .chat-main').click();
    await say(ben, "Nice streak!");
    await tab(ana, "Friends");
    await ana.reload();
    await ana.getByRole("button", { name: /^Ben, 1 unread: Nice streak!/ }).click();
    await say(ana, "Thanks!");
    await expect(ben.locator(".bubble").filter({ hasText: "Thanks!" })).toBeVisible({ timeout: 15_000 });

    // Ben deletes his message: both see "Message deleted".
    await ben.getByRole("button", { name: /^You: Nice streak!.*Options$/ }).click();
    await axe(ben, "message options");
    await ben.getByRole("button", { name: "Delete for everyone" }).click();
    await expect(ben.locator(".bubble.deleted")).toBeVisible();
    await expect(ana.locator(".bubble.deleted")).toBeVisible({ timeout: 15_000 });

    // Ana reports a message, then blocks Ben: he can no longer send to her.
    await say(ben, "spam spam");
    await ana.getByRole("button", { name: /^Ben: spam spam.*Options$/ }).click({ timeout: 15_000 });
    await ana.getByRole("button", { name: "Report message" }).click();
    await axe(ana, "report sheet");
    await ana.getByRole("dialog", { name: "Report message" }).getByRole("button", { name: "Spam", exact: true }).click();
    await expect(ana.getByRole("status").filter({ hasText: "Thanks. We'll take a look." })).toBeVisible();
    // The dev-mode Next.js badge sits over the top-right corner in development; press the button directly.
    await ana.getByRole("button", { name: "Chat options" }).dispatchEvent("click");
    await ana.getByRole("button", { name: "Block Ben" }).click();
    await expect(ana.getByText("You blocked Ben. Unblock to send messages.")).toBeVisible();
    await expect(ana.getByText(/from someone you blocked/).first()).toBeVisible();
    // Ben's chat closes: a send in flight is refused, then the box is replaced by a neutral notice.
    await expect(ben.getByText("You can't message Ana right now.")).toBeVisible({ timeout: 15_000 });
    await ana.getByRole("button", { name: "Chat options" }).dispatchEvent("click");
    await ana.getByRole("button", { name: "Unblock Ben" }).click();
    await expect(box(ana)).toBeVisible();
    expect(errors).toEqual([]);
  } finally {
    await Promise.all([a.close(), b.close()]);
  }
});
