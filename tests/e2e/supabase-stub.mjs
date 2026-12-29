// In-memory stand-in for the parts of Supabase these tests touch. Behaviour was
// checked by running the same specs against Supabase Auth v2.200.0.
//
// createGateway() adds what a test needs around an auth server: outages for one
// user, a mailbox, a refresh counter, and just enough REST for pages to render.
import { createHash, randomUUID } from "node:crypto";
import http from "node:http";

const b64 = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
const claims = (jwt) => {
  try {
    return JSON.parse(Buffer.from(jwt.split(".")[1], "base64url").toString());
  } catch {
    return {};
  }
};
const json = (status, body) => ({ status, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const fail = (status, error_code, msg = error_code) => json(status, { code: status, error_code, msg });

export function createFakeAuth({ siteUrl }) {
  const users = new Map(); // email -> user
  const sessions = new Map(); // id -> { email, refresh, previous }
  const links = new Map(); // token hash -> { email, type, challenge }
  const codes = new Map(); // code -> { email, challenge }
  const outbox = [];

  const publicUser = (u) => ({
    id: u.id,
    aud: "authenticated",
    role: "authenticated",
    email: u.email,
    email_confirmed_at: u.confirmedAt,
    app_metadata: {},
    user_metadata: u.data,
    created_at: u.createdAt,
  });
  const issue = (id) => {
    const session = sessions.get(id);
    const user = users.get(session.email);
    const expires_at = Math.floor(Date.now() / 1000) + 3600;
    const payload = { sub: user.id, email: user.email, user_metadata: user.data, session_id: id, exp: expires_at, n: randomUUID() };
    return json(200, {
      access_token: `${b64({ alg: "HS256", typ: "JWT" })}.${b64(payload)}.${b64("signature")}`,
      refresh_token: session.refresh,
      token_type: "bearer",
      expires_in: 3600,
      expires_at,
      user: publicUser(user),
    });
  };
  const open = (email) => {
    const id = randomUUID();
    sessions.set(id, { email, refresh: randomUUID(), previous: null });
    return issue(id);
  };
  const mail = (email, type, challenge, redirectTo) => {
    const tokenHash = `pkce_${randomUUID()}`;
    links.set(tokenHash, { email, type, challenge });
    outbox.push({
      to: email,
      tokenHash,
      type,
      redirectTo,
      link: `${siteUrl}/auth/confirm?token_hash=${tokenHash}&type=${type}`,
    });
  };
  /** Use up an emailed link. */
  const redeem = (hash, type) => {
    const link = links.get(hash);
    if (!link || link.type !== type) return null;
    links.delete(hash);
    users.get(link.email).confirmedAt ??= new Date().toISOString();
    return link;
  };

  async function handle({ method, path, query, body, bearer }) {
    const session = sessions.get(claims(bearer ?? "").session_id);
    const user = session && users.get(session.email);
    const redirectTo = query.get("redirect_to") ?? siteUrl;

    if (path === "/signup") {
      if (!/^\S+@\S+$/.test(body.email)) return fail(400, "validation_failed");
      const existing = users.get(body.email);
      if (existing?.confirmedAt) return fail(422, "user_already_exists");
      const now = new Date().toISOString();
      // An old unconfirmed account is confirmed and signed in without a password
      // check, and keeps the password it had. Surprising, but that's what it does.
      if (existing) existing.confirmedAt = now;
      else {
        const user = { id: randomUUID(), email: body.email, password: body.password, data: body.data };
        users.set(body.email, { ...user, createdAt: now, confirmedAt: now });
      }
      return open(body.email);
    }
    if (path === "/token" && query.get("grant_type") === "password") {
      const found = users.get(body.email);
      if (!found || found.password !== body.password) return fail(400, "invalid_credentials");
      return found.confirmedAt ? open(body.email) : fail(400, "email_not_confirmed");
    }
    if (path === "/token" && query.get("grant_type") === "refresh_token") {
      const [id, s] = [...sessions].find(([, s]) => [s.refresh, s.previous].includes(body.refresh_token)) ?? [];
      if (!s) return fail(400, "refresh_token_not_found");
      if (s.refresh === body.refresh_token) Object.assign(s, { previous: s.refresh, refresh: randomUUID() });
      return issue(id);
    }
    if (path === "/token" && query.get("grant_type") === "pkce") {
      const pending = codes.get(body.auth_code);
      if (!pending) return fail(404, "flow_state_not_found");
      const challenge = createHash("sha256").update(body.code_verifier).digest("base64url");
      if (challenge !== pending.challenge) return fail(400, "bad_code_verifier");
      codes.delete(body.auth_code);
      return open(pending.email);
    }
    if (path === "/verify" && method === "GET") {
      const link = redeem(query.get("token"), query.get("type"));
      const target = new URL(redirectTo);
      if (link) {
        const code = randomUUID();
        codes.set(code, link);
        target.searchParams.set("code", code);
      } else {
        target.searchParams.set("error_code", "otp_expired");
      }
      return { status: 303, headers: { location: target.href }, body: "" };
    }
    if (path === "/verify") {
      const link = redeem(body.token_hash, body.type);
      return link ? open(link.email) : fail(403, "otp_expired");
    }
    if (path === "/recover") {
      if (users.has(body.email)) mail(body.email, "recovery", body.code_challenge, redirectTo);
      return json(200, {});
    }
    if (!user) return fail(403, "session_not_found");
    if (path === "/user" && method === "GET") return json(200, publicUser(user));
    if (path === "/user") {
      if (user.password === body.password) return fail(422, "same_password");
      user.password = body.password;
      return json(200, publicUser(user));
    }
    if (path === "/logout") {
      const current = claims(bearer).session_id;
      for (const [id, s] of sessions) {
        if (id === current || (query.get("scope") !== "local" && s.email === user.email)) sessions.delete(id);
      }
      return { status: 204, headers: {}, body: "" };
    }
    return fail(404, "not_found");
  }

  return {
    handle,
    // An account from when "Confirm email" was on, never confirmed.
    seedUnconfirmed: async (email, password) => {
      const createdAt = new Date(Date.now() - 86400_000).toISOString();
      users.set(email, { id: randomUUID(), email, password, data: { display_name: "Old" }, createdAt, confirmedAt: null });
    },
    lastMail: async (email) => outbox.findLast((m) => m.to === email) ?? null,
    countMail: async (email) => outbox.filter((m) => m.to === email).length,
    revoke: async (email) => {
      for (const [id, s] of sessions) if (s.email === email) sessions.delete(id);
    },
  };
}

export function createGateway(auth) {
  const outages = new Map(); // email -> status to answer with
  const owners = new Map(); // refresh token -> email
  const refreshes = new Map(); // email -> count
  const calls = new Map(); // "path email" -> count

  return http.createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const body = raw ? JSON.parse(raw) : {};
    const url = new URL(req.url, "http://stub");
    const bearer = req.headers.authorization?.replace("Bearer ", "");
    const send = ({ status, headers, body }) => res.writeHead(status, headers).end(body);

    if (url.pathname.startsWith("/__test/")) {
      const email = url.searchParams.get("email");
      switch (url.pathname.slice("/__test/".length)) {
        case "mail":
          return send(json(200, { count: await auth.countMail(email), last: await auth.lastMail(email) }));
        case "outage": {
          const status = Number(url.searchParams.get("status"));
          if (status) outages.set(email, status);
          else outages.delete(email);
          return send(json(200, {}));
        }
        case "unconfirmed":
          await auth.seedUnconfirmed(email, url.searchParams.get("password"));
          return send(json(200, {}));
        case "revoke":
          await auth.revoke(email);
          return send(json(200, {}));
        case "counts":
          return send(json(200, { refreshes: refreshes.get(email) ?? 0, signups: calls.get(`/signup ${email}`) ?? 0 }));
      }
      return send(json(200, {}));
    }

    const isRefresh = url.searchParams.get("grant_type") === "refresh_token";
    const email = isRefresh ? owners.get(body.refresh_token) : (body.email ?? claims(bearer ?? "").email);
    if (outages.has(email)) return send(fail(outages.get(email), undefined, "outage"));

    if (url.pathname.startsWith("/auth/v1")) {
      const path = url.pathname.slice("/auth/v1".length);
      const result = await auth.handle({ method: req.method, path, query: url.searchParams, body, bearer, raw });
      if (path === "/signup") calls.set(`/signup ${email}`, (calls.get(`/signup ${email}`) ?? 0) + 1);
      if (result.status === 200 && result.body.includes('"refresh_token"')) {
        const session = JSON.parse(result.body);
        owners.set(session.refresh_token, session.user.email);
        if (isRefresh) refreshes.set(email, (refreshes.get(email) ?? 0) + 1);
      }
      return send(result);
    }

    const name = claims(bearer ?? "").user_metadata?.display_name;
    if (url.pathname === "/rest/v1/profiles") return send(json(200, name ? [{ display_name: name }] : []));
    if (url.pathname === "/rest/v1/rpc/preview_invite") {
      return send(json(200, name ? [{ league_id: randomUUID(), league_name: "Test League", already_member: false }] : []));
    }
    return send(json(200, []));
  });
}
