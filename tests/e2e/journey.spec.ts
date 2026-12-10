import { test, expect, type Page } from "@playwright/test";

async function signup(page: Page, name: string, suffix: number) {
  await page.getByRole("button", { name: "New here? Create an account" }).click();
  await page.getByLabel("Display name").fill(name);
  await page.getByLabel("Email", { exact: true }).fill(`${name.toLowerCase()}-${suffix}@example.com`);
  await page.getByLabel("Password", { exact: true }).fill("local-test-password");
  await page.getByRole("button", { name: "Create account", exact: true }).click();
}

test("two friends: mobile check-in and promotion, desktop invite and privacy", async ({ browser }) => {
  const contexts = await Promise.all([
    browser.newContext({ viewport: { width: 390, height: 844 } }),
    browser.newContext({ viewport: { width: 1440, height: 1050 } }),
    browser.newContext({ viewport: { width: 360, height: 800 }, reducedMotion: "reduce" }),
  ]);
  const errors: string[] = [];
  const [alice, bob, carol] = await Promise.all(contexts.map(async (context) => {
    const page = await context.newPage(); page.on("pageerror", (error) => errors.push(error.message)); return page;
  }));
  const suffix = Date.now();
  try {
    await alice.goto("http://localhost:3000/");
    await expect(alice).toHaveURL(/\/login/);
    await alice.screenshot({ path: "artifacts/login-mobile.png", fullPage: true });
    await signup(alice, "Alice", suffix);
    await expect(alice.getByRole("heading", { name: "Your leagues" })).toBeVisible();
    await alice.screenshot({ path: "artifacts/dashboard-empty-mobile.png", fullPage: true });
    await alice.getByLabel("League name").fill("The little wins club");
    await alice.getByRole("button", { name: "Create league", exact: true }).click();
    await expect(alice.getByRole("heading", { name: "The little wins club" })).toBeVisible();
    const leagueUrl = alice.url();
    const invite = await alice.getByLabel("Invite link").inputValue();
    await bob.goto(invite);
    await bob.getByRole("link", { name: "Continue", exact: true }).click();
    await signup(bob, "Bob", suffix);
    await bob.getByRole("button", { name: "Join league", exact: true }).click();
    await expect(bob).toHaveURL(leagueUrl);
    await bob.getByRole("checkbox").first().click();
    await expect(bob.getByRole("checkbox").first()).toHaveAttribute("aria-checked", "true");
    await expect(bob.getByText("Scout unlocked")).toBeVisible();
    await expect(bob.getByRole("region", { name: "Your weekly rank" })).toContainText("20");
    await bob.screenshot({ path: "artifacts/league-desktop.png", fullPage: true });
    await alice.reload();
    await expect(alice.getByRole("region", { name: "A friendly race" }).getByRole("listitem").first()).toContainText("Bob");
    await alice.getByRole("checkbox").first().click();
    await expect(alice.getByText("Scout unlocked")).toBeVisible();
    await alice.screenshot({ path: "artifacts/promotion-mobile.png", fullPage: true });
    await alice.getByRole("button", { name: "Dismiss promotion" }).click();
    await expect(alice.getByText("1 / 3 shared days")).toBeVisible();
    await alice.getByRole("button", { name: "High-five Bob", exact: true }).click();
    await expect(alice.getByRole("button", { name: "High-five sent to Bob" })).toBeDisabled();
    await alice.screenshot({ path: "artifacts/league-mobile.png", fullPage: true });
    await bob.reload();
    await expect(bob.getByRole("checkbox").first()).toHaveAttribute("aria-checked", "true");
    await bob.getByRole("checkbox").first().click();
    await expect(bob.getByRole("checkbox").first()).toHaveAttribute("aria-checked", "false");
    await expect(bob.getByRole("region", { name: "Your weekly rank" }).getByRole("heading", { name: "Seedling" })).toBeVisible();
    await expect(bob.getByText(/Alice sent you a high-five/)).toBeVisible();
    await alice.getByText("Make a plan together", { exact: false }).click();
    const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    await alice.locator('input[name="when"]').fill(`${tomorrow}T18:00`);
    await alice.getByRole("button", { name: "Set our plan" }).click();
    await expect(alice.getByText("You are in.", { exact: true })).toBeVisible();
    await bob.getByRole("button", { name: "Refresh", exact: true }).click();
    await bob.getByRole("button", { name: "I’m in", exact: true }).click();
    await expect(bob.getByText(/(Alice & You|You & Alice) are in/)).toBeVisible();
    await alice.getByRole("button", { name: "Refresh", exact: true }).click();
    await expect(alice.getByText(/(You & Bob|Bob & You) are in/)).toBeVisible();
    await alice.screenshot({ path: "artifacts/shared-plan-mobile.png", fullPage: true });
    await bob.screenshot({ path: "artifacts/shared-plan-desktop.png", fullPage: true });
    await bob.getByRole("button", { name: "Can’t make it", exact: true }).click();
    await expect(bob.getByRole("button", { name: "I’m in", exact: true })).toBeVisible();
    await alice.getByRole("button", { name: "Cancel plan", exact: true }).click();
    await alice.getByRole("button", { name: "Yes, cancel plan", exact: true }).click();
    await expect(alice.getByText("Make a plan together", { exact: false })).toBeVisible();
    await contexts[0].setOffline(true);
    await alice.getByRole("checkbox").first().click();
    await expect(alice.getByRole("region", { name: "Your little wins" }).getByRole("alert")).toContainText("Couldn’t save");
    await expect(alice.getByRole("checkbox").first()).toHaveAttribute("aria-checked", "true");
    await contexts[0].setOffline(false);
    await alice.reload();
    await expect(alice.getByRole("checkbox").first()).toHaveAttribute("aria-checked", "true");
    await bob.goto(invite);
    await expect(bob).toHaveURL(leagueUrl);
    await alice.getByRole("button", { name: "Reset link", exact: true }).click();
    await alice.getByRole("button", { name: "Keep link" }).click();
    await expect(alice.getByLabel("Invite link")).toHaveValue(invite);
    await alice.getByRole("button", { name: "Reset link", exact: true }).click();
    await alice.getByRole("button", { name: "Reset invite", exact: true }).click();
    await expect(alice.getByText("New link created. The old one is revoked.")).toBeVisible();
    await carol.goto(invite);
    await carol.getByRole("link", { name: "Continue", exact: true }).click();
    await signup(carol, "Carol", suffix);
    await expect(carol.getByRole("heading", { name: "Invite not valid" })).toBeVisible();
    const denied = await carol.goto(leagueUrl);
    expect(denied?.status()).toBe(404);
    for (const page of [alice, bob, carol]) {
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    await alice.getByRole("link", { name: "Habit League home" }).click();
    await alice.getByLabel("Display name").fill("Ally");
    await alice.getByRole("button", { name: "Save", exact: true }).click();
    await expect(alice.getByText("Looking good. Your name is saved.")).toBeVisible();
    await alice.screenshot({ path: "artifacts/dashboard-mobile.png", fullPage: true });
    await alice.getByRole("button", { name: "Sign out", exact: true }).click();
    await expect(alice).toHaveURL(/\/login/);
    await alice.getByLabel("Email", { exact: true }).fill(`alice-${suffix}@example.com`);
    await alice.getByLabel("Password", { exact: true }).fill("local-test-password");
    await alice.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(alice.getByRole("link", { name: /The little wins club/ })).toBeVisible();
    expect(errors).toEqual([]);
  } finally { await Promise.all(contexts.map((context) => context.close())); }
});
