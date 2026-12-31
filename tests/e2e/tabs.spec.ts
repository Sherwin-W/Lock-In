import AxeBuilder from "@axe-core/playwright";
import { checkIn, nextTask } from "./checkin";
import { test, expect, type Page } from "@playwright/test";

// 1x1 PNG with no EXIF date, like a screenshot. Accepted while strict proof is off.
const UNDATED_PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const A11Y = ["wcag2a", "wcag2aa", "wcag21aa"];

const nav = (page: Page) => page.getByRole("navigation", { name: "App sections" });
async function tab(page: Page, name: "Friends" | "League" | "Tasks" | "Stats" | "Profile") {
  await nav(page).getByRole("button", { name }).click();
  await expect(page).toHaveURL(new RegExp(`tab=${name.toLowerCase()}`));
  await settle(page);
}
/** Wait for the tab's entrance animation so checks see final colours. */
async function settle(page: Page) {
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
async function signin(page: Page, name: string, suffix: number, next: string) {
  await page.goto(`/login?next=${encodeURIComponent(new URL(next).pathname)}`);
  await page.getByLabel("Email", { exact: true }).fill(`${name.toLowerCase()}-${suffix}@example.com`);
  await page.getByLabel("Password", { exact: true }).fill("local-test-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Tasks" })).toBeVisible();
}
async function photo(page: Page, file: { name: string; mimeType: string; buffer: Buffer }) {
  await checkIn(page, nextTask(page), file);
}
async function axe(page: Page) {
  const r = await new AxeBuilder({ page }).withTags(A11Y).analyze();
  return r.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => ({ target: n.target, summary: n.failureSummary })) }));
}

test("two friends: check-ins, thumbs, hexagons and privacy, chat, profile, host transfer and delete", async ({ browser }) => {
  const [a, b, c] = await Promise.all([0, 1, 2].map(() => browser.newContext({ viewport: { width: 390, height: 844 } })));
  const [alice, bob, carol] = await Promise.all([a, b, c].map((ctx) => ctx.newPage()));
  const errors: string[] = [];
  for (const p of [alice, bob, carol]) p.on("pageerror", (e) => errors.push(e.message));
  const suffix = Date.now();
  try {
    await alice.goto("/login");
    await signup(alice, "Alice", suffix);
    await expect(alice.getByRole("heading", { name: "Your leagues" })).toBeVisible();
    await alice.getByLabel("League name").fill("Lock in crew");
    await alice.locator("label.chip").nth(1).click(); // two more habits
    await alice.locator("label.chip").nth(2).click();
    await alice.getByRole("button", { name: "Create league", exact: true }).click();
    await expect(alice.getByRole("heading", { name: "Tasks" })).toBeVisible();
    await expect(nav(alice).getByRole("button", { name: "Tasks" })).toHaveAttribute("aria-current", "page");
    const leagueUrl = await alice.evaluate(() => location.origin + location.pathname);

    // Invite lives behind the League tab's Invite button.
    await tab(alice, "League");
    await alice.getByRole("button", { name: "Invite", exact: true }).click();
    const invite = await alice.getByLabel("Invite link").inputValue();
    await alice.keyboard.press("Escape");

    await bob.goto(invite);
    await bob.getByRole("link", { name: "Continue", exact: true }).click();
    await signup(bob, "Bob", suffix);
    await bob.getByRole("button", { name: "Join league", exact: true }).click();
    await expect(bob.getByRole("heading", { name: "Tasks" })).toBeVisible();

    // Any photo counts: an undated PNG (screenshot-like) and the JPEG sample.
    await tab(alice, "Tasks");
    await photo(alice, { name: "screenshot.png", mimeType: "image/png", buffer: UNDATED_PNG });
    await expect(alice.locator(".task-done")).toHaveCount(1);
    const sample = await alice.request.get("/api/local/sample-photo");
    await photo(alice, { name: "sample.jpg", mimeType: "image/jpeg", buffer: await sample.body() });
    await expect(alice.locator(".task-done")).toHaveCount(2);
    await expect(alice.locator(".head-rank strong")).toHaveText("40");

    // Undo from the check-in's sheet.
    await alice.locator(".task-done").nth(1).click();
    await alice.getByRole("button", { name: "Undo this check-in" }).click();
    await expect(alice.locator(".task-done")).toHaveCount(1);

    // Bob sees Alice's photo on the League page and gives it a thumbs up.
    await tab(bob, "League");
    await bob.reload();
    const tile = bob.locator(".win-tile").first();
    await expect(tile.locator("img")).toBeVisible();
    await tile.click();
    const viewer = bob.getByRole("dialog", { name: /Alice's win/ });
    await expect(viewer.locator("img")).toBeVisible();
    await viewer.getByRole("button", { name: /Thumbs up/ }).click();
    await expect(viewer.getByRole("button", { name: /Thumbs up: counts \(1\)/ })).toHaveAttribute("aria-pressed", "true");
    await bob.keyboard.press("Escape");

    // Alice sees the count on her own photo (and can't vote on it).
    await tab(alice, "League");
    await alice.reload();
    await alice.locator(".win-tile").first().click();
    await expect(alice.getByLabel("1 thumbs up, 0 thumbs down from your league")).toBeVisible();
    await expect(alice.getByRole("button", { name: /Thumbs up/ })).toHaveCount(0);
    await alice.keyboard.press("Escape");

    // Bob opens Alice's hexagon from her member sheet; high-fives her.
    await bob.locator(".member").filter({ hasText: "Alice" }).locator(".member-main").click();
    await bob.getByRole("button", { name: "View full profile" }).click();
    await expect(bob.getByRole("group", { name: /Alice's pillars/ })).toBeVisible();
    await bob.keyboard.press("Escape");
    await bob.locator(".member").filter({ hasText: "Alice" }).locator(".member-main").click();
    await bob.getByRole("button", { name: "High-five Alice", exact: true }).click();
    await expect(bob.getByRole("button", { name: "High-five sent to Alice" })).toBeVisible();
    await bob.keyboard.press("Escape");

    // Alice makes her hexagon private in Profile; Bob now sees that.
    await tab(alice, "Profile");
    const saved = alice.waitForResponse((r) => r.request().method() === "POST" && r.url().includes("/league/")); // the switch moves before it is saved
    await alice.getByRole("switch", { name: /Show my hexagon/ }).click();
    await saved;
    await expect(alice.getByRole("switch", { name: /Show my hexagon/ })).toHaveAttribute("aria-checked", "false");
    await bob.locator(".member").filter({ hasText: "Alice" }).locator(".member-main").click();
    await expect(bob.getByText("Alice keeps their hexagon private.")).toBeVisible();
    await expect(bob.getByRole("button", { name: "View full profile" })).toHaveCount(0);
    await bob.keyboard.press("Escape");

    // Friends + a real chat message that survives a reload.
    await tab(alice, "Friends");
    await expect(alice.locator('.chat-row:has([aria-label="Bob\'s profile"])')).toBeVisible();
    await alice.locator('.chat-row:has([aria-label="Bob\'s profile"]) .chat-main').click();
    await alice.getByRole("textbox", { name: "Message" }).fill("Gym at 6?");
    await alice.getByRole("button", { name: "Send" }).click();
    await expect(alice.locator(".bubble-row.mine:not(.pending)").filter({ hasText: "Gym at 6?" })).toBeVisible();
    await alice.getByRole("button", { name: "Back" }).click();
    await alice.reload();
    await expect(alice.locator(".chat-row").filter({ hasText: "You: Gym at 6?" })).toBeVisible();

    // Stats: info markers, evolution sheet, numbers.
    await tab(alice, "Stats");
    await expect(alice.getByRole("group", { name: /Your pillars/ })).toBeVisible();
    await alice.getByRole("button", { name: "What counts toward Body" }).first().click();
    await expect(alice.getByRole("heading", { name: "What counts: Body" })).toBeVisible();
    await expect(alice.getByText("Run, walk or 10k steps")).toBeVisible();
    await alice.keyboard.press("Escape");
    await alice.locator(".pillar-main").first().click();
    await expect(alice.getByRole("heading", { name: /Evolution/i })).toBeVisible();
    await alice.keyboard.press("Escape");
    await alice.getByRole("tab", { name: "Numbers" }).click();
    await expect(alice.getByText("All-time LP")).toBeVisible();

    // Profile: theme persists; sign out lives here and asks first.
    await tab(alice, "Profile");
    await alice.getByRole("button", { name: /^Theme/ }).click();
    await alice.getByRole("radio", { name: /Midnight/ }).click();
    await alice.reload();
    await expect(alice.locator("html")).toHaveAttribute("data-theme", "midnight");
    await expect(alice.locator(".site-header").getByRole("button", { name: "Sign out" })).toHaveCount(0);
    await alice.getByRole("button", { name: "Sign out" }).click();
    await alice.getByRole("dialog", { name: "Sign out?" }).getByRole("button", { name: "Sign out" }).click();
    await expect(alice).toHaveURL(/\/login/);
    await signin(alice, "Alice", suffix, leagueUrl);

    // Host controls: Alice hands the league to Bob (recommended), Bob deletes it.
    await tab(alice, "League");
    await alice.getByRole("button", { name: "League options" }).click();
    await alice.getByRole("button", { name: /^Manage/ }).click();
    await alice.getByRole("button", { name: "Transfer to Bob" }).click();
    await alice.getByRole("button", { name: "Yes, transfer" }).click();
    await expect(alice.getByRole("button", { name: "Invite", exact: true })).toHaveCount(0);
    await bob.reload();
    await expect(bob.getByRole("button", { name: "Invite", exact: true })).toBeVisible();
    await bob.getByRole("button", { name: "League options" }).click();
    await bob.getByRole("button", { name: /^Manage/ }).click();
    await bob.getByRole("button", { name: "I want to delete the league instead" }).click();
    const del = bob.getByRole("button", { name: "Delete league for everyone" });
    await expect(del).toBeDisabled();
    await bob.getByLabel(/to confirm/).fill("Lock in crew");
    await del.click();
    await expect(bob.getByRole("heading", { name: "Your leagues" })).toBeVisible();
    expect((await alice.goto(leagueUrl))?.status()).toBe(404);

    // Outsider gets a real 404.
    await carol.goto("/login");
    await signup(carol, "Carol", suffix);
    await expect(carol.getByRole("heading", { name: "Your leagues" })).toBeVisible();
    const outsider = await carol.goto(leagueUrl);
    expect(outsider?.status()).toBe(404);
    expect(new URL(carol.url()).pathname).toBe(new URL(leagueUrl).pathname);
    expect(errors).toEqual([]);
  } finally {
    await Promise.all([a, b, c].map((ctx) => ctx.close()));
  }
});

for (const width of [320, 390, 768, 1440]) {
  test(`every tab is accessible and fits at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto("/login");
    await page.getByRole("button", { name: "Try as Alex", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Tasks" })).toBeVisible();
    for (const [name, subs] of [["Tasks", ["Daily", "Weekly"]], ["Friends", ["Chats", "Quick Add"]], ["League", ["Overview", "Ranks"]],
      ["Stats", ["Hexagon", "Calendar", "Numbers"]], ["Profile", []]] as const) {
      await tab(page, name);
      for (const sub of subs.length ? subs : [null]) {
        if (sub) { await page.getByRole("tab", { name: new RegExp(`^${sub}`) }).click(); await settle(page); }
        if (sub === "Calendar") await expect(page.locator(".cal-grid")).toHaveAttribute("aria-busy", "false");
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name}/${sub} overflows`).toBe(true);
        expect(await axe(page), `${name}/${sub}`).toEqual([]);
      }
    }
    await page.screenshot({ path: `artifacts/tabs-${width}.png`, fullPage: true });
  });
}

test("keyboard reaches the tab bar; reduced motion disables animations", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/login");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  await page.getByRole("button", { name: "Try as Alex", exact: true }).click();
  await nav(page).getByRole("button", { name: "Stats" }).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/tab=stats/);
  expect(await page.locator(".tab-page").evaluate((el) => getComputedStyle(el).animationName)).toBe("none");
});
