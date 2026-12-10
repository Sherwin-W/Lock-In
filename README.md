# Habit League

A private weekly leaderboard where friends compete by completing real-life habits (gym, waking up early, studying). Honor system, invite-only leagues, mobile-first. Working title; designed to live at its own origin (e.g. `habits.sherwinwang.dev`) and link from the portfolio.

Stack: Next.js 15 (App Router, TypeScript) · Tailwind 4 · Supabase Auth + Postgres · npm.

## Quick start

### Without Supabase or Docker

Install dependencies first (`next: command not found` means they are missing), then start the local test backend:

```bash
npm ci
npm run dev:local                   # http://localhost:3000
```

Open the app, choose **New here? Create an account**, and use a made-up email and a password of at least 8 characters. Create a league, check off habits, and try the invite link in a private window with a second account. No environment file or Supabase keys are needed. Use the same hostname in both windows so the sessions and invite links behave consistently.

This development-only mode runs the actual SQL migrations and row-level security rules in embedded Postgres (PGlite). Local accounts and data persist in the gitignored `.local-data/` folder across server restarts. No email is sent, and Supabase Auth, email confirmation, and its HTTP API are not exercised. For a fresh start, stop the server, delete `.local-data/`, and restart. Run only one local dev server against this folder at a time.

To use plain `npm run dev` in this mode, add `LOCAL_DEMO=true` to `.env.local`. To switch to Supabase, set it to `false`, configure the Supabase variables below, and use `npm run dev`. Local test mode is disabled in production even if the flag is set.

### With Supabase

Prerequisites: Node 20+ (developed on 25), npm, Docker Desktop (for the local Supabase stack).

```bash
npm install
cp .env.example .env.local          # then fill in the values below
npx supabase start                  # local Postgres + Auth; prints API URL and anon key
npx supabase db reset               # applies supabase/migrations in order
npm run dev                         # http://localhost:3000
```

Put the `API URL` and `anon key` printed by `supabase start` into `.env.local`. Local email confirmation is off (`supabase/config.toml`), so sign-up signs you straight in. Sent emails, if you turn confirmation on, appear in the local Inbucket (URL printed by `supabase start`).

### Environment (`.env.example`)

| Variable | Purpose |
| --- | --- |
| `LOCAL_DEMO` | Set to `true` for development without Supabase; ignored in production |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase API URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Anon/publishable key (safe for the browser; RLS protects data). **Never** put a service-role key in this app. |
| `NEXT_PUBLIC_SITE_URL` | Public origin, used for invite links and auth redirects |
| `NEXT_PUBLIC_PORTFOLIO_URL` | Optional; shows an "Exit to Portfolio" link |

### Scripts

| Command | What it does |
| --- | --- |
| `npm run dev:local` | Local test app with embedded Postgres; no Docker or Supabase required |
| `npm run lint` | ESLint (Next core-web-vitals + TypeScript) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Vitest: DB rules/RLS tests + unit tests |
| `npm run build` | Production build (needs the two Supabase env vars; dummy values are fine) |
| `npm run check` | All of the above |

## Two-account smoke test

Use `npm run dev:local`, or the local Supabase stack with `npm run dev`. Use two browser profiles (or one normal + one private window) so sessions don't collide.

1. **Window A**: open `/login` → *Create an account* as `alice@example.com`, display name "Alice". On the home page create a league "Test", keep the default time zone, pick 2–3 habits.
2. On the league page copy the invite link from **Invite friends**.
3. **Window B**: paste the link. It asks you to continue → create `bob@example.com` / "Bob" → you land back on the invite → press **Join league**.
4. Re-open the same invite link in Window B: you are sent straight to the league (no duplicate membership).
5. **Window B**: tap a habit → today's points go to 1 immediately. Tap it again → undo, 0. Tap twice quickly or retry: never more than 1 point per habit per day.
6. **Window A**: reload the league page → Bob's total appears; Alice (0) and Bob share rank 1 if tied; zero-point members stay listed.
7. Window A → **Reset link**, then try the old link in a third (private) window with a new account `carol@example.com`: "Invite not valid". Carol cannot open `/league/<id>` (404).
8. Week boundary: the header of Standings shows the league's current Monday–Sunday range; the week rolls over at local midnight Sunday→Monday in the league's time zone (covered by tests below).

## Architecture

```
src/
  app/                     routes only: /, /login, /invite/[token], /league/[id], /auth/callback
  features/
    auth/                  sign-in / sign-up / sign-out actions + form        (friend's area)
    league/                create league, invites, display name, home forms   (friend's area)
    checkin/               TodayChecklist + set_checkin action                (Sherwin's area)
    leaderboard/           Standings + week-range formatting                  (Sherwin's area)
  lib/                     Supabase server client, result/error mapping, safe redirects
  middleware.ts            session refresh + redirect to /login when signed out
supabase/
  config.toml              local stack settings
  migrations/              versioned SQL, applied in filename order
tests/db/                  rules + RLS tests run against in-process Postgres (PGlite)
```

All mutations are Next server actions that call Postgres functions with the user's session (anon key + cookie). The service-role key is never used.

## Database contract

Tables (all RLS-enabled; `anon` has no access):

| Table | Key columns | Client access |
| --- | --- | --- |
| `profiles` | `id` (= auth user), `display_name` (1–40) | select/update own row only. Emails stay in `auth.users`. |
| `leagues` | `id`, `name`, `time_zone` (IANA), `created_by` | select if member |
| `league_members` | PK `(league_id, user_id)`, `joined_at` | select own rows only |
| `league_habits` | `id`, `league_id`, `label`, `position` 1–5 | select if member; fixed after creation |
| `checkins` | `league_id, user_id, habit_id, checkin_date`; **unique** on those four | select own rows only; no direct writes |
| `league_invites` | `id`, `league_id`, `token` (244-bit random), `revoked_at` | select if you created it |

`checkins` has composite FKs, so a row can only exist for a member and a habit of that same league. Other members' names/totals are exposed only through `league_standings`.

### Functions (the mutation/read API)

All are `SECURITY DEFINER` with `search_path = ''`, `EXECUTE` granted only to `authenticated`, identity from `auth.uid()`. Errors are plain messages (stable codes) mapped to text in `src/lib/result.ts`.

| Function | Input | Output | Errors |
| --- | --- | --- | --- |
| `create_league(p_name, p_time_zone, p_habits text[])` | name 1–60, IANA zone, 1–5 unique labels ≤40 | league uuid. Atomically creates league, creator membership, habits, first invite | `invalid_name`, `invalid_time_zone`, `invalid_habit_count`, `invalid_habit_label`, `duplicate_habit` |
| `preview_invite(p_token)` | token | rows `(league_id, league_name, already_member)`; empty if unknown/revoked (members still resolve) | `not_authenticated` |
| `join_league(p_token)` | token | league uuid; idempotent for existing members | `invalid_invite` |
| `rotate_invite(p_league_id)` | league | new token; revokes all active tokens. Creator only | `not_league_owner` |
| `league_today(p_league_id)` | league | `{date, points, habits:[{habit_id,label,completed}]}` | `not_a_member` |
| `set_checkin(p_league_id, p_habit_id, p_completed)` | explicit target state | same shape as `league_today` | `not_a_member`, `invalid_habit` |
| `league_standings(p_league_id)` | league | `{week_start, week_end, rows:[{user_id,display_name,points,rank,is_me}]}` | `not_a_member` |

Internal helpers (not executable by API roles): `local_date`, `week_start`, `require_user`, `standings_on(league, date)`.

### Date and scoring rules

- The league day is `now()` converted to the league's `time_zone`, computed in the database. Clients never send a user, date, or score.
- Each completed habit is 1 point. `set_checkin(..., true)` inserts once (`ON CONFLICT DO NOTHING`); `false` deletes. Repeats are safe.
- A week is Monday–Sunday (ISO) in the league's zone. Weekly points = check-ins dated within the current week; older rows are kept and a new week starts at 0 automatically.
- Standings order: points desc, then join time, then user id (stable). Rank is shared on ties (1, 1, 3). Members with 0 points are included.
- Past days cannot be edited: writes only target "today".

## Tests

`npm test` runs `tests/db/league.test.ts` against an in-process Postgres (PGlite) that applies every migration from `supabase/migrations` over a tiny stand-in for Supabase's `auth` schema and roles (`tests/db/harness.ts`). It covers: league creation validation, join idempotency, invite revocation, check-in repeat/undo, time-zone day computation, Monday boundary, tie ranking and zero members, third-account isolation, direct-write denial, and grants on internal functions. Plain unit tests cover redirect sanitising and week formatting.

The harness is a stand-in, so also confirm against real Supabase when you change policies: `npx supabase db reset` then run the smoke test above.

## Working together

- Branch per feature, short-lived, PR into `main`. Keep PRs small.
- **Migrations**: add a new file `supabase/migrations/<timestamp>_<name>.sql`; never edit an applied migration. Mention migrations in the PR description. If two PRs add migrations, the later-merged one re-timestamps so order stays linear. After pulling, run `npx supabase db reset`.
- Use local/dev data only.
- Suggested ownership once this baseline is merged:
  - **Sherwin**: check-in and standings experience (`features/checkin`, `features/leaderboard`, `league/[id]` page, mobile polish).
  - **Friend**: sign-in, league creation, invite onboarding (`features/auth`, `features/league`, `login`, `invite`, home).
- Contract changes (function signatures, JSON shapes) need a README update in the same PR.

## Deploying later (separate from the portfolio)

Nothing is deployed in this pass. When ready:

1. Create a hosted Supabase project; push migrations (`npx supabase link` + `npx supabase db push`).
2. Create a separate Vercel project from this repo with the four env vars above; set `NEXT_PUBLIC_SITE_URL=https://habits.sherwinwang.dev` (or the Vercel URL) and `NEXT_PUBLIC_PORTFOLIO_URL` to the portfolio.
3. In Supabase → Authentication → URL configuration, set Site URL to that origin and add `https://<origin>/auth/callback` to redirect URLs. Turn email confirmation on for production.
4. Point the `habits` subdomain at the Vercel project, then add a portfolio card linking to it (in the portfolio repo).

## Not in this version

Proof uploads, automatic verification, global rankings, streak bonuses, notifications, integrations, live updates, editing a league's habits.
