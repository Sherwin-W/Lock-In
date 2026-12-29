import { randomUUID } from "node:crypto";
import { test as base, expect, type BrowserContext, type Page } from "@playwright/test";
import { STUB_URL } from "./config";

export { expect };
export const PASSWORD = "first-password-1";

type Mail = { tokenHash: string; type: string; redirectTo: string; link: string };

const control = (path: string, params: Record<string, string>) =>
  fetch(`${STUB_URL}/__test/${path}?${new URLSearchParams(params)}`).then((r) => r.json());

export class Account {
  readonly name = `P${randomUUID().slice(0, 8)}`;
  readonly email = `${this.name.toLowerCase()}@local.test`;
  password = PASSWORD;

  mailCount = async (): Promise<number> => (await control("mail", { email: this.email })).count;
  outage = (status: number) => control("outage", { email: this.email, status: String(status) });
  revoke = () => control("revoke", { email: this.email });
  counts = (): Promise<{ refreshes: number; signups: number }> => control("counts", { email: this.email });

  async mail(atLeast = 1): Promise<Mail> {
    await expect.poll(this.mailCount).toBeGreaterThanOrEqual(atLeast);
    return (await control("mail", { email: this.email })).last;
  }

  /** The link in Supabase's stock email, which goes through /auth/callback. */
  async defaultLink(atLeast = 1) {
    const { tokenHash, type, redirectTo } = await this.mail(atLeast);
    return `${STUB_URL}/auth/v1/verify?${new URLSearchParams({ token: tokenHash, type, redirect_to: redirectTo })}`;
  }

  async signUp(page: Page, path = "/login") {
    await page.goto(path);
    await page.getByRole("button", { name: "New here? Create an account" }).click();
    await page.getByLabel("Display name").fill(this.name);
    await page.getByLabel("Email").fill(this.email);
    await page.getByLabel("Password", { exact: true }).fill(this.password);
    await page.getByRole("button", { name: "Create account", exact: true }).click();
    await expect(page.getByText("Check your email")).toBeVisible();
  }

  async signIn(page: Page, password = this.password) {
    if (!page.url().includes("/login")) await page.goto("/login");
    await page.getByLabel("Email").fill(this.email);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
  }

  /** The home page shows the name stored for whoever is signed in. */
  async expectSignedIn(page: Page) {
    await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
    await expect(page.locator(`input[value="${this.name}"]`)).toBeVisible();
  }

  /** Create and confirm without a browser. */
  async exists() {
    const post = (path: string, body: object) =>
      fetch(`${STUB_URL}/auth/v1${path}`, {
        method: "POST",
        headers: { "content-type": "application/json", apikey: "test-anon-key" },
        body: JSON.stringify(body),
      });
    await post("/signup", { email: this.email, password: this.password, data: { display_name: this.name } });
    const { tokenHash } = await this.mail();
    expect((await post("/verify", { type: "email", token_hash: tokenHash })).status).toBe(200);
    return this;
  }
}

const isSessionCookie = (name: string) => /^sb-.+-auth-token(\.\d+)?$/.test(name);
const sessionCookies = async (context: BrowserContext) =>
  (await context.cookies())
    .filter((c) => isSessionCookie(c.name))
    .sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));

export async function readSession(context: BrowserContext) {
  const value = (await sessionCookies(context)).map((c) => c.value).join("");
  return value ? JSON.parse(Buffer.from(value.replace("base64-", ""), "base64url").toString()) : null;
}

/** Make the stored access token look an hour old, as after a day away. */
export async function expireAccessToken(context: BrowserContext) {
  const session = await readSession(context);
  session.expires_at = Math.floor(Date.now() / 1000) - 3600;
  const value = `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`;
  const cookies = await sessionCookies(context);
  const size = Math.ceil(value.length / cookies.length);
  await context.addCookies(cookies.map((c, i) => ({ ...c, value: value.slice(i * size, (i + 1) * size) })));
  return session.refresh_token as string;
}

export const test = base.extend<{ account: Account }>({
  account: async ({}, provide) => provide(new Account()),
});
