import { chromium, type Page } from "@playwright/test";
import { APP_PORT } from "./config";
import { Account, expect, expireAccessToken, PASSWORD, readSession, test } from "./fixtures";
import { startApp } from "./server";

const signedOut = (page: Page) => expect(page).toHaveURL(/\/login/);

test.describe("sign up and confirm", () => {
  test("sign up, confirm in another browser, then sign in to the app", async ({ page, browser, account }) => {
    await account.signUp(page);

    // Mail scanners fetch links. That must not use this one up.
    const { link } = await account.mail();
    expect((await fetch(link)).status).toBe(200);

    const safari = await browser.newContext();
    const other = await safari.newPage();
    await other.goto(link);
    await other.getByRole("button", { name: "Confirm email" }).click();
    await expect(other.getByRole("heading", { name: "Email confirmed" })).toBeVisible();
    await other.getByRole("link", { name: "Continue" }).click();
    await account.expectSignedIn(other);

    // Nothing crosses over to the app; the password works there.
    expect(await readSession(page.context())).toBeNull();
    await account.signIn(page);
    await account.expectSignedIn(page);
    await safari.close();
  });

  test("Supabase's stock email link signs in the browser that signed up", async ({ page, account }) => {
    await account.signUp(page);
    await page.goto(await account.defaultLink());
    await account.expectSignedIn(page);
  });

  test("the stock link in another browser confirms, and says to sign in", async ({ page, browser, account }) => {
    await account.signUp(page);
    const link = await account.defaultLink();
    const other = await (await browser.newContext()).newPage();
    await other.goto(link);
    await expect(other.getByText("Email confirmed. Sign in")).toBeVisible();
    await account.signIn(other);
    await account.expectSignedIn(other);
    // Opening it again explains itself.
    await page.goto(link);
    await expect(page.getByText("expired or was already used")).toBeVisible();
    await other.context().close();
  });

  test("a used confirmation link explains itself", async ({ page, account }) => {
    await account.exists();
    await page.goto((await account.mail()).link);
    await page.getByRole("button", { name: "Confirm email" }).click();
    await expect(page.locator("form").getByRole("alert")).toContainText("expired or was already used");
  });

  // The production bug: the second sign-up looks successful but changes nothing.
  test("signing up twice keeps the first password and says so", async ({ page, account }) => {
    await account.exists();
    account.password = "second-password-2";
    await account.signUp(page);
    await expect(page.getByText("Your original password still applies")).toBeVisible();
    await account.signIn(page);
    await expect(page.locator("form").getByRole("alert")).toContainText("only the first password counts");
    await account.signIn(page, PASSWORD);
    await account.expectSignedIn(page);
  });

  test("invite links survive sign-up and confirmation in another browser", async ({ page, browser, account }) => {
    await page.goto("/invite/abc123");
    await page.getByRole("link", { name: "Continue" }).click();
    await expect(page).toHaveURL(/next=/);
    await account.signUp(page, page.url());
    const other = await (await browser.newContext()).newPage();
    await other.goto((await account.mail()).link);
    await other.getByRole("button", { name: "Confirm email" }).click();
    await other.getByRole("link", { name: "Continue" }).click();
    await expect(other).toHaveURL(/\/invite\/abc123$/);
    await expect(other.getByText("Test League")).toBeVisible();

    await account.signIn(page);
    await expect(page).toHaveURL(/\/invite\/abc123$/);
    await other.context().close();
  });
});

test.describe("sign in", () => {
  test("wrong password and unknown address look the same, and keep the email", async ({ page, account }) => {
    await account.exists();
    const alert = page.locator("form").getByRole("alert");
    await account.signIn(page, "wrong-password");
    await expect(alert).toContainText("don't match");
    const text = await alert.textContent();
    await expect(page.getByLabel("Email")).toHaveValue(account.email);
    await new Account().signIn(page);
    await expect(alert).toHaveText(text!);
  });

  test("an unconfirmed account is told so and can get a new link", async ({ page, account }) => {
    await account.signUp(page);
    await page.reload();
    await account.signIn(page, "wrong-password");
    await expect(page.locator("form").getByRole("alert")).toContainText("don't match"); // no hint without the password
    await account.signIn(page);
    await expect(page.locator("form").getByRole("alert")).toContainText("isn't confirmed yet");
    await page.waitForTimeout(1100); // Supabase spaces out emails to one address
    await page.getByRole("button", { name: "Resend confirmation email" }).click();
    await expect(page.getByText("a new link is on its way")).toBeVisible();
    await page.goto((await account.mail(2)).link);
    await page.getByRole("button", { name: "Confirm email" }).click();
    await page.getByRole("link", { name: "Continue" }).click();
    await account.expectSignedIn(page);
  });

  test("double-clicking submits once", async ({ page, account }) => {
    await page.goto("/login");
    await page.getByRole("button", { name: "New here? Create an account" }).click();
    await page.getByLabel("Display name").fill(account.name);
    await page.getByLabel("Email").fill(account.email);
    await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
    await page.getByRole("button", { name: "Create account", exact: true }).dblclick();
    await expect(page.getByText("Check your email")).toBeVisible();
    expect((await account.counts()).signups).toBe(1);
  });

  test("password can be shown, and fields are labelled for password managers", async ({ page }) => {
    await page.goto("/login");
    const password = page.getByLabel("Password", { exact: true });
    await expect(password).toHaveAttribute("type", "password");
    await expect(password).toHaveAttribute("autocomplete", "current-password");
    await expect(page.getByLabel("Email")).toHaveAttribute("autocomplete", "username");
    await page.getByRole("button", { name: "Show password" }).click();
    await expect(password).toHaveAttribute("type", "text");
    await page.getByRole("button", { name: "New here? Create an account" }).click();
    await expect(password).toHaveAttribute("autocomplete", "new-password");
  });

  test("an outage is not reported as a wrong password", async ({ page, account }) => {
    await account.exists();
    await account.outage(503);
    await account.signIn(page);
    await expect(page.locator("form").getByRole("alert")).toContainText("couldn't reach");
  });
});

test.describe("staying signed in", () => {
  test.beforeEach(async ({ page, account }) => {
    await account.exists();
    await account.signIn(page);
    await account.expectSignedIn(page);
  });

  test("across reloads and tabs, and /login goes straight in", async ({ page, account }) => {
    await page.reload();
    await account.expectSignedIn(page);
    const tab = await page.context().newPage();
    const response = await tab.goto("/login?next=%2Finvite%2Fabc");
    await expect(tab).toHaveURL(/\/invite\/abc$/);
    expect(response!.request().redirectedFrom()).not.toBeNull(); // redirected, so no login screen flashed
  });

  test("cookies are long-lived and hidden from scripts", async ({ page }) => {
    const cookie = (await page.context().cookies()).find((c) => /auth-token(\.0)?$/.test(c.name))!;
    expect(cookie.expires).toBeGreaterThan(Date.now() / 1000 + 390 * 86400);
    expect(cookie).toMatchObject({ httpOnly: true, sameSite: "Lax", path: "/" });
  });

  test("an expired access token refreshes by itself, also from several tabs at once", async ({ page, account }) => {
    const before = await expireAccessToken(page.context());
    const tabs = [page, await page.context().newPage(), await page.context().newPage()];
    await Promise.all(tabs.map((tab) => tab.goto("/")));
    for (const tab of tabs) await account.expectSignedIn(tab);
    expect((await account.counts()).refreshes).toBeGreaterThan(0);
    const after = await readSession(page.context());
    expect(after.refresh_token).not.toBe(before);
    expect(after.expires_at).toBeGreaterThan(Date.now() / 1000);
    await page.reload();
    await account.expectSignedIn(page);
  });

  for (const status of [503, 500, 429]) {
    test(`a ${status} from Supabase during refresh keeps the session`, async ({ page, account }) => {
      const before = await expireAccessToken(page.context());
      await account.outage(status);
      await page.goto("/", { timeout: 20_000 });
      await expect(page.getByRole("heading", { name: "Can’t connect" })).toBeVisible();
      await expect(page).not.toHaveURL(/login/);
      expect((await readSession(page.context())).refresh_token).toBe(before);
      await account.outage(0);
      await page.getByRole("button", { name: "Try again" }).click();
      await account.expectSignedIn(page);
    });
  }

  test("losing the phone's connection keeps the session", async ({ page, account }) => {
    await page.waitForFunction(() => navigator.serviceWorker.controller?.state === "activated");
    await page.context().setOffline(true);
    await page.goto("/league/x").catch(() => {});
    await page.context().setOffline(false);
    await page.goto("/");
    await account.expectSignedIn(page);
  });

  test("a revoked session goes to sign-in and returns to the same page", async ({ page, account }) => {
    await account.revoke();
    await page.goto("/invite/abc123?x=1");
    await expect(page.getByText("A friend saved you a spot")).toBeVisible(); // public page, now signed out
    await page.goto("/?from=mail");
    await signedOut(page);
    expect(await readSession(page.context())).toBeNull();
    await account.signIn(page);
    await expect(page).toHaveURL(/\/\?from=mail$/);
  });

  test("a revoked session with an expired token does not loop", async ({ page, account }) => {
    await expireAccessToken(page.context());
    await account.revoke();
    await page.goto("/");
    await signedOut(page);
    expect(await readSession(page.context())).toBeNull();
  });

  test("signing out here leaves other devices signed in", async ({ page, browser, account }) => {
    const other = await (await browser.newContext()).newPage();
    await account.signIn(other);
    await account.expectSignedIn(other);
    await page.getByRole("button", { name: "Sign out" }).click();
    await signedOut(page);
    expect(await readSession(page.context())).toBeNull();
    await page.goto("/");
    await signedOut(page);
    await other.reload();
    await account.expectSignedIn(other);
    await other.context().close();
  });

  test("signing out works while Supabase is down", async ({ page, account }) => {
    await account.outage(503);
    await page.getByRole("button", { name: "Sign out" }).click();
    await signedOut(page);
    expect(await readSession(page.context())).toBeNull();
  });

  test("several people at once stay separate", async ({ page, browser, account }) => {
    const others = await Promise.all(
      [1, 2].map(async () => {
        const person = await new Account().exists();
        const tab = await (await browser.newContext()).newPage();
        await person.signIn(tab);
        await person.expectSignedIn(tab);
        return { person, tab };
      }),
    );
    for (const { person, tab } of others) {
      await tab.reload();
      await person.expectSignedIn(tab);
      await tab.context().close();
    }
    await page.reload();
    await account.expectSignedIn(page);
  });

  test("the service worker stores nothing private", async ({ page }) => {
    await page.waitForFunction(() => navigator.serviceWorker.controller?.state === "activated");
    await page.goto("/login");
    await page.goto("/");
    const cached = await page.evaluate(async () => {
      const keys = await caches.keys();
      const requests = await Promise.all(keys.map(async (key) => (await caches.open(key)).keys()));
      return requests.flat().map((request) => new URL(request.url).pathname);
    });
    expect(cached).toEqual(["/offline.html"]);
  });
});

test.describe("password reset", () => {
  for (const kind of ["our", "stock"] as const) {
    test(`with ${kind} email link`, async ({ page, account }) => {
      await account.exists();
      await page.goto("/login");
      await page.getByRole("button", { name: "Forgot password?" }).click();
      await page.getByLabel("Email").fill(account.email);
      await page.waitForTimeout(1100);
      await page.getByRole("button", { name: "Email me a reset link" }).click();
      await expect(page.getByText("a reset link is on its way")).toBeVisible();
      if (kind === "our") {
        await page.goto((await account.mail(2)).link);
        await page.getByRole("button", { name: "Choose a new password" }).click();
      } else {
        await page.goto(await account.defaultLink(2));
      }
      await expect(page).toHaveURL(/\/reset-password$/);
      await page.getByLabel("New password").fill(PASSWORD);
      await page.getByRole("button", { name: "Save new password" }).click();
      await expect(page.locator("form").getByRole("alert")).toContainText("already your password");
      await page.getByLabel("New password").fill("brand-new-password-3");
      await page.getByRole("button", { name: "Save new password" }).click();
      await expect(page.getByText("Password changed")).toBeVisible();
      await page.getByRole("link", { name: "Continue" }).click();
      await account.expectSignedIn(page);

      await page.getByRole("button", { name: "Sign out" }).click();
      await signedOut(page);
      await account.signIn(page, PASSWORD);
      await expect(page.locator("form").getByRole("alert")).toContainText("don't match");
      await account.signIn(page, "brand-new-password-3");
      await account.expectSignedIn(page);
    });
  }

  test("asking for an unknown address looks the same", async ({ page }) => {
    await page.goto("/login");
    await page.getByRole("button", { name: "Forgot password?" }).click();
    await page.getByLabel("Email").fill("nobody@local.test");
    await page.getByRole("button", { name: "Email me a reset link" }).click();
    await expect(page.getByText("a reset link is on its way")).toBeVisible();
  });

  test("the reset page needs a session", async ({ page }) => {
    await page.goto("/reset-password");
    await signedOut(page);
  });
});

test("the session survives quitting the browser", async ({ account }, info) => {
  await account.exists();
  const profile = info.outputPath("profile");
  const open = () =>
    chromium.launchPersistentContext(profile, { channel: "chromium", baseURL: `http://localhost:${APP_PORT}` });
  let context = await open();
  await account.signIn(context.pages()[0]);
  await account.expectSignedIn(context.pages()[0]);
  await context.close();

  context = await open();
  await context.pages()[0].goto("/");
  await account.expectSignedIn(context.pages()[0]);
  await context.close();
});

test("a new deployment keeps people signed in", async ({ page, account }) => {
  const port = APP_PORT + 1;
  await account.exists();
  let stop = await startApp(process.env.E2E_BUILD_A!, port);
  try {
    await page.goto(`http://localhost:${port}/login`);
    await account.signIn(page);
    await account.expectSignedIn(page);
    await page.evaluate(() => localStorage.setItem("unrelated", "kept"));
    await stop();
    stop = await startApp(process.env.E2E_BUILD_B!, port);
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await page.getByRole("button", { name: "Refresh" }).click();
    await expect(page.getByText("Update available")).toBeHidden();
    await account.expectSignedIn(page);
    expect(await page.evaluate(() => localStorage.getItem("unrelated"))).toBe("kept");
  } finally {
    await stop();
  }
});

test("a forged callback goes to sign-in without leaving the site", async ({ page }) => {
  await page.goto("/auth/callback?code=made-up&next=//evil.example");
  await expect(page).toHaveURL(new RegExp(`^http://localhost:${APP_PORT}/login`));
});
