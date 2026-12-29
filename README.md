# Habit League

A private weekly leaderboard where friends compete by completing real-life habits (gym, waking up early, studying). Every check-in needs a same-day photo, and friends keep each other honest by challenging and voting on proof. Invite-only leagues, mobile-first. Working title; designed to live at its own origin (e.g. `habits.sherwinwang.dev`) and link from the portfolio.

Stack: Next.js 15 (App Router, TypeScript) · Tailwind 4 · Supabase Auth + Postgres · npm.

## Quick start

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
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase API URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Anon/publishable key (safe for the browser; RLS protects data). **Never** put a service-role key in this app. |
| `NEXT_PUBLIC_SITE_URL` | Public origin, used for invite links and auth redirects |
| `NEXT_PUBLIC_PORTFOLIO_URL` | Optional; shows an "Exit to Portfolio" link |

### Scripts

| Command | What it does |
| --- | --- |
| `npm run lint` | ESLint (Next core-web-vitals + TypeScript) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Vitest: DB rules/RLS tests + unit tests |
| `npm run build` | Production build (needs the two Supabase env vars; dummy values are fine) |
| `npm run check` | All of the above |
| `npm run test:e2e` | Playwright: sign-in, sessions, email links, updates |

## Two-account smoke test

Needs the local stack and `npm run dev`. Use two browser profiles (or one normal + one private window) so sessions don't collide.

1. **Window A**: open `/login` → *Create an account* as `alice@example.com`, display name "Alice". On the home page create a league "Test", keep the default time zone, pick 2–3 habits.
2. On the league page copy the invite link from **Invite friends**.
3. **Window B**: paste the link. It asks you to continue → create `bob@example.com` / "Bob" → you land back on the invite → press **Join league**.
4. Re-open the same invite link in Window B: you are sent straight to the league (no duplicate membership).
5. **Window B**: tap a habit and pick a photo taken today (a screenshot or an old photo is refused) → today's points go to 1. Tap it again → undo, 0. The same photo can't be used twice.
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
    checkin/               TodayChecklist, photo prep (EXIF date, shrink), submit/undo actions (Sherwin's area)
    review/                proof feed: challenge, blind voting, appeals
    pwa/                   install prompt, service worker registration, update notice
    leaderboard/           Standings + week-range formatting                  (Sherwin's area)
  lib/                     Supabase server client, proof upload/signing, result/error mapping, safe redirects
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
| `checkin_proofs` | `checkin_id`, `round` (1 = original, 2 = appeal), `photo_path`, `photo_hash` (SHA-256 of the original file, unique per user), `taken_at`, `note` | none (via `league_feed`) |
| `challenges` | `checkin_id`, `round` 1–2, `opened_by`, `opened_at`, `closes_at`; unique per check-in and round | none |
| `challenge_votes` | PK `(challenge_id, voter_id)`, `legit` | none, which keeps votes blind |

Storage: private bucket `proofs` (JPEG, ≤3 MB), paths `<league_id>/<user_id>/<random>.jpg`. League members can read; you can upload only into your own folder of a league you're in; you can delete only your own files that no check-in references (so evidence under review can't be removed).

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
| `submit_checkin(p_league_id, p_habit_id, p_photo_path, p_photo_hash, p_taken_local, p_taken_offset_min)` | uploaded photo + EXIF wall-clock time and optional UTC offset (minutes) | same shape as `league_today` | `not_a_member`, `invalid_habit`, `invalid_photo`, `photo_reused`, `photo_missing_date`, `photo_in_future`, `photo_not_today`, `already_checked_in` |
| `undo_checkin(p_league_id, p_habit_id, p_date)` | own, unchallenged check-in on an open day | `league_today` plus `removed_paths` (storage files to delete) | `day_closed`, `checkin_challenged` |
| `league_feed(p_league_id)` | league | last 7 league days of check-ins: `[{checkin_id, display_name, is_me, habit_label, checkin_date, status, counts, can_challenge, can_appeal, appeal_until, proofs:[{path,round,taken_at,note}], rounds:[{challenge_id, round, opened_by, closes_at, open, result, legit, not_legit, eligible, my_vote, can_vote}]}]`; tallies are null while a round is open | `not_a_member` |
| `challenge_checkin(p_checkin_id)` | someone else's check-in, ≤48h old | challenge uuid; records the challenger's "not legit" vote | `invalid_checkin`, `cannot_challenge_own`, `already_challenged`, `challenge_window_closed` |
| `cast_vote(p_challenge_id, p_legit)` | open round you're eligible for | void; can be changed while open | `invalid_challenge`, `cannot_vote_own`, `not_eligible`, `voting_closed` |
| `appeal_checkin(p_checkin_id, p_photo_path, p_photo_hash, p_taken_local, p_taken_offset_min, p_note)` | own rejected check-in, within 24h, same-day photo, note ≤280 | void; opens round 2 | `cannot_appeal`, `photo_wrong_day`, `invalid_note`, plus the photo errors |
| `league_standings(p_league_id)` | league | `{week_start, week_end, rows:[{user_id,display_name,points,rank,trust,is_me}]}` | `not_a_member` |

`league_today` returns `{date, points, habits:[{habit_id,label,completed,checkin_id,status,counts}], grace}`, where `grace` is the same shape for yesterday while it is still open (before 02:00), otherwise null. `status` is `clear | challenged | upheld | rejected | appealing`; `points` only counts check-ins with `counts = true`.

Internal helpers (not executable by API roles): `local_date`, `week_start`, `require_user`, `standings_on(league, date)`, `app_now` (clock; tests replace it), `day_is_open`, `proof_taken_at`, `check_proof_upload`, `challenge_tally`, `checkin_state`, `league_trust`, `day_habits`, `member_league_tz`. Storage policy helpers `proof_can_upload/read/delete` are executable by `authenticated` because policies run as the caller.

### Date and scoring rules

- The league day is `now()` converted to the league's `time_zone`, computed in the database. Clients never send a user, date, or score.
- Each completed habit is 1 point and needs a photo. The check-in counts for the league day the photo was **taken** (EXIF `DateTimeOriginal`, else `CreateDate`, with `OffsetTimeOriginal` when present; no offset means the league's zone).
- A day stays open until **02:00 the next morning**, so a Sunday 23:59 photo uploaded at 01:30 Monday counts for Sunday and last week.
- A week is Monday–Sunday (ISO) in the league's zone. Weekly points = check-ins dated within the current week; older rows are kept and a new week starts at 0 automatically.
- Standings order: points desc, then join time, then user id (stable). Rank is shared on ties (1, 1, 3). Members with 0 points are included.
- Older days cannot be edited.

### Verification rules (peer review)

- The phone reads the EXIF date, hashes the original file, and redraws the photo as a ≤1600px JPEG, which strips all metadata (GPS included) before upload. The capture time is supplied by the client, so this stops lazy cheating (old photos, screenshots, reused photos), not someone who edits EXIF; peer review covers the rest.
- Any other member can **challenge** a check-in within 48h of it being logged; the challenge counts as the challenger's "not legit" vote. It still counts while under review.
- Members who joined before the round opened (except the owner) vote **blind**. A round closes when all of them have voted or after 48h.
- Result = majority of votes cast, quorum `min(2, eligible)`. More "not legit" means **rejected** (point removed); more "legit" means **upheld**; a tie or no quorum means it **stands**. Points stand unless a majority actually says no. In a two-person league the single other member decides.
- A rejected owner may **appeal** once within 24h of the round closing, with another photo taken the same day and an optional note. Round 2 is a fresh blind vote under the same rules and is final. The point is off while the appeal is open.
- **Trust**: +1 to each voter whose latest vote (round 2 if they voted in it) matches the final outcome, only when the deciding round had a real majority and ≥3 eligible voters. It's computed from votes and shown in standings as an all-time stat.

## Installable app (PWA)

- `src/app/manifest.ts` → `/manifest.webmanifest`; icons in `public/icons`; UI in `src/features/pwa`.
- **Nothing private is cached.** `public/sw.js` (production only) tries the network for every page and falls back to `public/offline.html`, the only file it stores. Pages, photos and API responses are never cached, and `/auth/*` bypasses the worker. Keep it that way: every page is rendered for one user.
- **Updates**: each build gets a random id, compiled into the client and `/version.json`. Open pages compare the two on load, on focus, when back online and every 15 minutes, and show "Update available" when they differ.
- New public static files must be added to the matcher in `src/middleware.ts`, or signed-out requests are redirected to `/login`.
- To test locally: `npm run build && npm start`, then open `http://localhost:3000` (service workers need HTTPS or localhost).

## Sign-in and sessions

- **Sessions** live in `sb-…-auth-token` cookies (HttpOnly, 400 days, renewed at each refresh). `src/middleware.ts` checks the session on every request and refreshes expired access tokens. If Supabase can't be reached it shows `public/offline.html` with a 503 and leaves the cookies alone, instead of sending people to `/login`.
- An installed iOS app has its own cookies, separate from Safari, so people sign in once in each.
- **Email links** go to `/auth/confirm` (`token_hash`), which works in any browser and waits for a button press so mail scanners can't use the link up. `/auth/callback` handles Supabase's stock PKCE emails.
- **Signing up again with an existing address changes nothing**, including the password, and Supabase reports it like a new sign-up. The way out is "Forgot password?".
- **Logs**: failures are one JSON line each. Search the Vercel logs for `auth_failure`; `stage` and `code` say what went wrong. Don't add emails, tokens or messages to them.

Hosted Supabase settings (Authentication):

1. URL Configuration → **Site URL**: the production origin. **Redirect URLs**: `<origin>/**`, plus `http://localhost:3000/**` for development.
2. Emails → Templates: paste `supabase/templates/confirmation.html` and `recovery.html`. Deploy the app first, as they link to `/auth/confirm`.
3. Emails → SMTP: use your own provider. The built-in one sends about 2 emails an hour, and only to members of the Supabase organization.

## Tests

`npm run test:e2e` runs the sign-in flows in a real browser (once: `npx playwright install chromium`). It builds the app in a temp folder against an in-memory Supabase stand-in (`tests/e2e/supabase-stub.mjs`), so it never touches the real project. It isn't part of `npm run check`.


`npm test` runs `tests/db/league.test.ts` and `tests/db/verification.test.ts` against an in-process Postgres (PGlite) that applies every migration from `supabase/migrations` over a tiny stand-in for Supabase's `auth` schema, roles and storage tables, with a pinnable clock (`tests/db/harness.ts`). It covers: league creation validation, join idempotency, invite revocation, check-in repeat/undo, time-zone day computation, Monday boundary, tie ranking and zero members, third-account isolation, direct-write denial, and grants on internal functions. The verification suite covers photo dates across zones and offsets, the 02:00 grace window, reused and foreign photos, challenge eligibility and windows, blind votes, majority/tie/quorum outcomes, appeals, trust scoring, two-person leagues and storage policies. Plain unit tests cover redirect sanitising, week formatting and EXIF parsing.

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
2. Create a separate Vercel project from this repo with the four env vars above; set `NEXT_PUBLIC_SITE_URL` to the production origin and `NEXT_PUBLIC_PORTFOLIO_URL` to the portfolio.
3. Apply the hosted Supabase settings under "Sign-in and sessions". Turn email confirmation on for production.
4. Point the `habits` subdomain at the Vercel project, then add a portfolio card linking to it (in the portfolio repo).

## Not in this version

Automatic verification (Strava, health data), notifications for new challenges, global rankings, streak bonuses, notifications, integrations, live updates, editing a league's habits.
