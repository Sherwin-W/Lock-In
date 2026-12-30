import { chromium, devices, type Page } from "@playwright/test";
import { APP_PORT } from "./config";
import { Account, expect, expireAccessToken, PASSWORD, readSession, test } from "./fixtures";
import { startApp } from "./server";

const signedOut = (page: Page) => expect(page).toHaveURL(/\/login/);

const alertText = (page: Page) => page.locator("form").getByRole("alert");

test.describe("sign up", () => {
  test("goes straight to the dashboard, with a profile and no email", async ({ page, account }) => {
    await account.signUp(page);
    await expect(page).toHaveURL(/localhost:\d+\/$/);
    await account.expectSignedIn(page); // shows the profile name
    await page.reload();
    await account.expectSignedIn(page);
    expect(await account.mailCount()).toBe(0);

    await page.getByRole("button", { name: "Sign out" }).click();
    await signedOut(page);
    await account.signIn(page);
    await account.expectSignedIn(page);
  });

  test("from an invite link, lands back on the invite", async ({ page, account }) => {
    await page.goto("/invite/abc123");
    await page.getByRole("link", { name: "Continue" }).click();
    await expect(page).toHaveURL(/next=/);
    await account.signUp(page, page.url());
    await expect(page).toHaveURL(/\/invite\/abc123$/);
    await expect(page.getByText("Test League")).toBeVisible();
  });

  test("with a taken address, offers sign-in and keeps the email", async ({ page, account }) => {
    await account.exists();
    account.password = "second-password-2";
    await account.signUp(page);
    await expect(alertText(page)).toContainText("already has an account");
    expect(await readSession(page.context())).toBeNull();
    await expect(page.getByLabel("Email")).toHaveValue(account.email);
    await account.signIn(page, PASSWORD);
    await account.expectSignedIn(page);
  });

  // Supabase hands out a session here without checking the password.
  test("over an old unconfirmed account needs that account's password", async ({ page, account }) => {
    await account.leftUnconfirmed();
    account.password = "second-password-2";
    await account.signUp(page);
    await expect(alertText(page)).toContainText("already has an account");
    expect(await readSession(page.context())).toBeNull();
    await page.goto("/");
    await signedOut(page);
  });

  test("over an old unconfirmed account works with the right password", async ({ page, account }) => {
    await account.leftUnconfirmed();
    await account.signUp(page);
    await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  });

  test("on a phone, in the installed app", async ({ account }, info) => {
    const open = () =>
      chromium.launchPersistentContext(info.outputPath("profile"), {
        // Not isMobile: that emulation switches off the app window's standalone mode.
        viewport: devices["Pixel 7"].viewport,
        userAgent: devices["Pixel 7"].userAgent,
        channel: "chromium",
        args: [`--app=http://localhost:${APP_PORT}/login`],
        baseURL: `http://localhost:${APP_PORT}`,
      });
    let app = await open();
    let page = app.pages()[0];
    await account.signUp(page);
    await account.expectSignedIn(page);
    expect(await page.evaluate(() => matchMedia("(display-mode: standalone)").matches)).toBe(true);
    await expect(page.getByText("Install Lock In")).toBeHidden();
    await app.close();

    app = await open();
    page = app.pages()[0];
    await page.goto("/");
    await account.expectSignedIn(page);
    await app.close();
  });
});

test.describe("sign in", () => {
  test("wrong password and unknown address look the same, and keep the email", async ({ page, account }) => {
    await account.exists();
    const alert = alertText(page);
    await account.signIn(page, "wrong-password");
    await expect(alert).toContainText("don't match");
    const text = await alert.textContent();
    await expect(page.getByLabel("Email")).toHaveValue(account.email);
    await new Account().signIn(page);
    await expect(alert).toHaveText(text!);
  });

  test("an old unconfirmed account can be activated with a reset link", async ({ page, account }) => {
    await account.leftUnconfirmed();
    await account.signIn(page, "wrong-password");
    await expect(alertText(page)).toContainText("don't match"); // no hint without the password
    await account.signIn(page);
    await expect(alertText(page)).toContainText("never activated");
    await page.getByRole("button", { name: "Forgot password?" }).click();
    await page.getByRole("button", { name: "Email me a reset link" }).click();
    await page.goto((await account.mail()).link);
    await page.getByRole("button", { name: "Choose a new password" }).click();
    await page.getByLabel("New password").fill("brand-new-password-3");
    await page.getByRole("button", { name: "Save new password" }).click();
    await expect(page.getByText("Password changed")).toBeVisible();
    await page.getByRole("link", { name: "Continue" }).click();
    await expect(page.getByRole("heading", { name: "Your leagues" })).toBeVisible();
    await page.getByRole("button", { name: "Sign out" }).click();
    await signedOut(page);
    await account.signIn(page, "brand-new-password-3");
    await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  });

  test("double-clicking submits once", async ({ page, account }) => {
    await page.goto("/login");
    await page.getByRole("button", { name: "New here? Create an account" }).click();
    await page.getByLabel("Display name").fill(account.name);
    await page.getByLabel("Email").fill(account.email);
    await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
    await page.getByRole("button", { name: "Create account", exact: true }).dblclick();
    await account.expectSignedIn(page);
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
    await expect(alertText(page)).toContainText("couldn't reach");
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
      await page.getByRole("button", { name: "Email me a reset link" }).click();
      await expect(page.getByText("a reset link is on its way")).toBeVisible();
      if (kind === "our") {
        await page.goto((await account.mail()).link);
        await page.getByRole("button", { name: "Choose a new password" }).click();
      } else {
        await page.goto(await account.defaultLink());
      }
      await expect(page).toHaveURL(/\/reset-password$/);
      await page.getByLabel("New password").fill(PASSWORD);
      await page.getByRole("button", { name: "Save new password" }).click();
      await expect(alertText(page)).toContainText("already your password");
      await page.getByLabel("New password").fill("brand-new-password-3");
      await page.getByRole("button", { name: "Save new password" }).click();
      await expect(page.getByText("Password changed")).toBeVisible();
      await page.getByRole("link", { name: "Continue" }).click();
      await account.expectSignedIn(page);

      await page.getByRole("button", { name: "Sign out" }).click();
      await signedOut(page);
      await account.signIn(page, PASSWORD);
      await expect(alertText(page)).toContainText("don't match");
      await account.signIn(page, "brand-new-password-3");
      await account.expectSignedIn(page);
    });
  }

  test("our link works in another browser, and scanners can't use it up", async ({ page, browser, account }) => {
    await account.exists();
    await page.goto("/login");
    await page.getByRole("button", { name: "Forgot password?" }).click();
    await page.getByLabel("Email").fill(account.email);
    await page.getByRole("button", { name: "Email me a reset link" }).click();
    const { link } = await account.mail();
    expect((await fetch(link)).status).toBe(200);
    const other = await (await browser.newContext()).newPage();
    await other.goto(link);
    await other.getByRole("button", { name: "Choose a new password" }).click();
    await expect(other.getByLabel("New password")).toBeVisible();
    // Used once: a second try explains itself.
    await page.goto(link);
    await page.getByRole("button", { name: "Choose a new password" }).click();
    await expect(alertText(page)).toContainText("expired or was already used");
    await other.context().close();
  });

  test("the stock link in another browser explains itself", async ({ page, browser, account }) => {
    await account.exists();
    await page.goto("/login");
    await page.getByRole("button", { name: "Forgot password?" }).click();
    await page.getByLabel("Email").fill(account.email);
    await page.getByRole("button", { name: "Email me a reset link" }).click();
    const other = await (await browser.newContext()).newPage();
    await other.goto(await account.defaultLink());
    await expect(other.getByText("couldn't be used in this browser")).toBeVisible();
    await other.context().close();
  });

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

test("the picture endpoint tells signed-out callers so, instead of sending a login page", async ({ request }) => {
  for (const method of ["POST", "DELETE"]) {
    const response = await request.fetch("/api/avatar", { method, data: Buffer.from("x"), headers: { "content-type": "image/webp" }, maxRedirects: 0 });
    expect(response.status(), method).toBe(401);
    expect((await response.json()).ok).toBe(false);
  }
  expect((await request.get("/api/local/avatar?path=x")).status()).toBe(404); // demo only
});
