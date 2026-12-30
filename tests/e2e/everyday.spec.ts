import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Page } from "@playwright/test";

const UNDATED_PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const A11Y = ["wcag2a", "wcag2aa", "wcag21aa"];

const nav = (page: Page) => page.getByRole("navigation", { name: "App sections" });
async function tab(page: Page, name: "Friends" | "League" | "Tasks" | "Stats" | "Profile") {
  await nav(page).getByRole("button", { name }).click();
  await expect(page).toHaveURL(new RegExp(`tab=${name.toLowerCase()}`));
  await page.locator(".tab-page").evaluate((el) => Promise.all(el.getAnimations({ subtree: true })
    // Loading shimmers loop forever and vanish when data arrives; don't wait on them.
    .filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined))));
}
async function signup(page: Page, name: string, suffix: number) {
  await page.getByRole("button", { name: "New here? Create an account" }).click();
  await page.getByLabel("Display name").fill(name);
  await page.getByLabel("Email", { exact: true }).fill(`${name.toLowerCase()}-${suffix}@example.com`);
  await page.getByLabel("Password", { exact: true }).fill("local-test-password");
  await page.getByRole("button", { name: "Create account", exact: true }).click();
}
async function photo(page: Page) {
  const chooser = page.waitForEvent("filechooser");
  await page.locator(".task:not(.task-done)").first().click();
  await (await chooser).setFiles({ name: "shot.png", mimeType: "image/png", buffer: UNDATED_PNG });
}
async function axe(page: Page, label: string) {
  await page.waitForTimeout(350); // sheet entrance
  const r = await new AxeBuilder({ page }).withTags(A11Y).analyze();
  expect(r.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) })), label).toEqual([]);
}
async function joinWith(page: Page, invite: string, name: string, suffix: number) {
  await page.goto(invite);
  await page.getByRole("link", { name: "Continue", exact: true }).click();
  await signup(page, name, suffix);
  await page.getByRole("button", { name: "Join league", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Tasks" })).toBeVisible();
}
async function inviteLink(page: Page) {
  await tab(page, "League");
  await page.getByRole("button", { name: "Invite", exact: true }).click();
  const link = await page.getByLabel("Invite link").inputValue();
  await page.keyboard.press("Escape");
  return link;
}

test("host edits, captions, emojis, inbox, rest days, calendar, leaving and removing", async ({ browser }) => {
  test.setTimeout(150_000);
  const [a, b, c] = await Promise.all([0, 1, 2].map(() => browser.newContext({ viewport: { width: 390, height: 844 } })));
  const [alice, bob, carol] = await Promise.all([a, b, c].map((ctx) => ctx.newPage()));
  const errors: string[] = [];
  for (const p of [alice, bob, carol]) p.on("pageerror", (e) => errors.push(e.message));
  const suffix = Date.now();
  try {
    await alice.goto("/login");
    await signup(alice, "Alice", suffix);
    await alice.getByLabel("League name").fill("Crew");
    await alice.getByRole("button", { name: "Create league", exact: true }).click();
    await expect(alice.getByRole("heading", { name: "Tasks" })).toBeVisible();

    // First-run tips: three steps, then gone for good.
    await expect(alice.getByRole("heading", { name: "Check in with a photo" })).toBeVisible();
    await alice.getByRole("button", { name: "Next", exact: true }).click();
    await alice.getByRole("button", { name: "Next", exact: true }).click();
    await alice.getByRole("button", { name: "Got it" }).click();
    await alice.reload();
    await expect(alice.getByRole("heading", { name: "Tasks" })).toBeVisible();
    await expect(alice.getByRole("heading", { name: "Check in with a photo" })).toHaveCount(0);

    // Host edits: rename the league, add, rename and remove habits.
    await tab(alice, "League");
    await alice.getByRole("button", { name: "League options" }).click();
    await alice.getByRole("button", { name: /^Manage/ }).click();
    await axe(alice, "manage sheet");
    await alice.getByLabel("League name").fill("Lock in crew");
    await alice.getByRole("button", { name: "Save", exact: true }).click();
    await expect(alice.getByRole("status").filter({ hasText: "League renamed." })).toBeVisible();
    await alice.getByLabel("New habit").fill("Stretch");
    await alice.getByRole("button", { name: "Add", exact: true }).click();
    await expect(alice.locator(".edit-habits li").filter({ hasText: "Stretch" })).toBeVisible();
    await alice.getByRole("button", { name: "Rename Stretch" }).click();
    await alice.getByLabel("New name for Stretch").fill("Stretch 10 min");
    await alice.locator(".edit-habits").getByRole("button", { name: "Save", exact: true }).click();
    await expect(alice.locator(".edit-habits li").filter({ hasText: "Stretch 10 min" })).toBeVisible();
    const before = await alice.locator(".edit-habits li").count();
    await alice.getByRole("button", { name: "Remove Stretch 10 min" }).click();
    await alice.getByRole("button", { name: "Remove habit" }).click();
    await expect(alice.locator(".edit-habits li")).toHaveCount(before - 1);
    await alice.keyboard.press("Escape");
    await expect(alice.getByRole("heading", { name: "Lock in crew" })).toBeVisible();

    const invite = await inviteLink(alice);
    await joinWith(bob, invite, "Bob", suffix);
    await joinWith(carol, invite, "Carol", suffix);

    // Alice checks in, captions it; Bob reacts with an emoji and a thumb.
    await tab(alice, "Tasks");
    await photo(alice);
    await expect(alice.locator(".task-done")).toHaveCount(1);
    await alice.locator(".task-done").first().click();
    await alice.getByLabel(/Caption/).fill("New PR today");
    await alice.getByRole("button", { name: "Save", exact: true }).click();
    await expect(alice.getByRole("status").filter({ hasText: "Caption saved" })).toBeAttached();
    await alice.keyboard.press("Escape");
    await expect(alice.locator(".task-done")).toContainText("New PR today");

    await tab(bob, "League");
    await bob.reload();
    await bob.getByRole("tab", { name: "Wins" }).click();
    await bob.locator(".win-tile").first().click();
    const viewer = bob.getByRole("dialog", { name: /Alice's win/ });
    await expect(viewer.getByText("“New PR today”")).toBeVisible();
    await viewer.getByRole("button", { name: "Add a reaction" }).click();
    await axe(bob, "emoji picker");
    await viewer.getByRole("group", { name: "Pick a reaction" }).getByRole("button", { name: "🔥" }).click();
    await expect(viewer.getByRole("button", { name: /🔥 1, yours/ })).toBeVisible();
    await viewer.getByRole("button", { name: /Thumbs up/ }).click();
    await bob.keyboard.press("Escape");

    // Alice's bell shows them; opening the inbox clears the count.
    await alice.reload();
    await expect(alice.getByRole("button", { name: /^Activity, \d+ new/ }).first()).toBeVisible({ timeout: 15_000 });
    await alice.getByRole("button", { name: /^Activity/ }).first().click();
    const inbox = alice.getByRole("dialog", { name: "Activity" });
    await expect(inbox.getByText("Bob reacted 🔥 to your", { exact: false })).toBeVisible();
    await expect(inbox.getByText(/photo got 👍 1/)).toBeVisible();
    await expect(inbox.getByText("Bob joined Lock in crew")).toBeVisible();
    await axe(alice, "inbox");
    await alice.keyboard.press("Escape");
    await expect(alice.getByRole("button", { name: "Activity", exact: true }).first()).toBeVisible();

    // Bob takes a rest day, then changes his mind.
    await tab(bob, "Tasks");
    await bob.getByRole("button", { name: "Rest today" }).click();
    await expect(bob.getByText("Your streak is safe today.", { exact: false })).toBeVisible();
    await bob.getByRole("button", { name: "Undo", exact: true }).click();
    await expect(bob.getByRole("button", { name: "Rest today" })).toBeVisible();
    await bob.getByRole("button", { name: "Rest today" }).click();
    await expect(bob.getByText("Your streak is safe today.", { exact: false })).toBeVisible();

    // Alice's calendar shows today; tapping it shows the photo and caption.
    await tab(alice, "Stats");
    await alice.getByRole("tab", { name: "Calendar" }).click();
    await alice.getByRole("button", { name: /: 1 check-in$/ }).click();
    await expect(alice.getByRole("dialog").getByText("“New PR today”")).toBeVisible();
    await axe(alice, "calendar day");
    await alice.keyboard.press("Escape");

    // Reminders explain themselves when this browser has no push set up.
    await tab(alice, "Profile");
    await alice.getByRole("button", { name: /^Reminders/ }).click();
    await expect(alice.getByRole("dialog", { name: "Reminders" })).toBeVisible();
    await axe(alice, "reminders");
    await alice.keyboard.press("Escape");

    // Carol leaves; the host removes Bob and the old invite stops working.
    await tab(carol, "League");
    await carol.getByRole("button", { name: "League options" }).click();
    await carol.getByRole("button", { name: /^Leave Lock in crew/ }).click();
    await axe(carol, "leave sheet");
    await carol.getByRole("button", { name: "Leave league", exact: true }).click();
    await expect(carol.getByRole("heading", { name: "Your leagues" })).toBeVisible();

    await tab(alice, "League");
    await alice.reload();
    await alice.locator(".member").filter({ hasText: "Bob" }).click();
    await alice.getByRole("button", { name: "Remove from league" }).click();
    await axe(alice, "remove sheet");
    await alice.getByRole("button", { name: "Remove Bob", exact: true }).click();
    await expect(alice.locator(".member").filter({ hasText: "Bob" })).toHaveCount(0);
    await expect(alice.locator(".member")).toHaveCount(1);
    const oldInvite = await bob.goto(invite);
    await expect(bob.getByRole("heading", { name: "Invite not valid" })).toBeVisible();
    expect(oldInvite?.status()).toBeLessThan(500);
    expect(errors).toEqual([]);
  } finally {
    await Promise.all([a, b, c].map((ctx) => ctx.close()));
  }
});
