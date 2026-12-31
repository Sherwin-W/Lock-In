# Habit League

A private weekly leaderboard where friends compete by completing real-life habits (gym, waking up early, studying). Every check-in needs a same-day photo, and friends keep each other honest by challenging and voting on proof. Invite-only leagues, mobile-first. Working title; designed to live at its own origin (e.g. `habits.sherwinwang.dev`) and link from the portfolio.

Stack: Next.js 15 (App Router, TypeScript) · Tailwind 4 · Supabase Auth + Postgres · npm.

## Quick start

### Without Supabase or Docker

Install dependencies first (`next: command not found` means they are missing), then start the local test backend:

```bash
npm ci
npm run dev:local                   # http://127.0.0.1:3000 (use this exact address)
```

Open the app and choose **Try as Alex** or **Try as Sam** to explore the sample league. Use **Switch to Sam/Alex** for quick role switching, or two browser profiles for independent sessions. You can also choose **New here? Create an account** with a made-up email and a password of at least 8 characters, create a league, and invite a second account. No environment file or Supabase keys are needed. Use the same hostname in both windows so the sessions and invite links behave consistently.

To test photos and videos, tap a task in **Tasks** and choose any image or a video of up to 15 seconds. While strict proof is off (the default, see below) any photo counts for today, including screenshots. No camera handy? Use **Get a sample photo** under the checklist.

Try a review in the other friend's window: open the photo feed → **Challenge** → confirm. In a two-person league the other friend's vote decides immediately. Switch to the photo owner, choose **Appeal with more proof**, attach a new photo from the same day, then switch back and vote **Legit**. Rejected/appealing wins lose their LP and shared-day contribution; an upheld appeal restores both.

This development-only mode runs the actual SQL migrations and row-level security rules in embedded Postgres (PGlite). Local accounts and data persist in the gitignored `.local-data/` folder across server restarts. Photo bytes also persist in this database and use the same Storage row-level policies as Supabase. Local image URLs require a current session and league membership on every read; production uses Supabase signed URLs instead. No email is sent, and Supabase Auth, email confirmation, signed-URL expiration, and its HTTP API are not exercised. For a fresh start, stop the server, delete `.local-data/`, and restart. Run only one local dev server against this folder at a time.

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
| `npm run test:e2e` | Chrome/Playwright: two-friend photo journey, responsive layouts and accessibility |
| `npm run lint` | ESLint (Next core-web-vitals + TypeScript) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Vitest: DB rules/RLS tests + unit tests |
| `npm run build` | Production build (needs the two Supabase env vars; dummy values are fine) |
| `npm run check` | All of the above |
| `npm run test:e2e` | Playwright: sign-in, sessions, email links, updates |

## Two-account smoke test

Use `npm run dev:local`, or the local Supabase stack with `npm run dev`. Use two browser profiles (or one normal + one private window) so sessions don't collide.

1. **Window A**: open `/login` → *Create an account* as `alice@example.com`, display name "Alice". On the home page create a league "Test", keep the default time zone, pick 2–3 habits.
2. On the league page copy the invite link from **Invite friends**.
3. **Window B**: paste the link. It asks you to continue → create `bob@example.com` / "Bob" → you land back on the invite → press **Join league**.
4. Re-open the same invite link in Window B: you are sent straight to the league (no duplicate membership).
5. **Window B**: tap a habit and pick a photo taken today (a screenshot or an old photo is refused) → today's points go to 1. Tap it again → undo, 0. The same photo can't be used twice.
6. **Window A**: reload the league page → Bob's total appears; Alice (0) and Bob share rank 1 if tied; zero-point members stay listed.
7. Window A → **Reset link**, then try the old link in a third (private) window with a new account `carol@example.com`: "Invite not valid". Carol cannot open `/league/<id>` (404).
8. Week boundary: the header of Standings shows the league's current Monday–Sunday range; the week rolls over at local midnight Sunday→Monday in the league's time zone (covered by tests below).

## App layout (bottom tabs)

A league opens as a phone-style app with five tabs (`?tab=` keeps your place on reload):

| Tab | What's there | Sub-pages |
| --- | --- | --- |
| **Friends** | Snapchat-style chat list: each of your leagues' group chats and a direct message with everyone who shares a league with you, with last message and unread counts (badge on the tab) | Chats · Quick Add (your add link, username search placeholder, sample suggestions in local mode) |
| **League** | Header: crest, League LP, members, today, duo-day quest, reset countdown, **Chat** (red unread count) and host-only **Invite**; ⋯ menu to switch, join or start leagues, or **Leave** (members); host-only **Manage** (rename the league; add, rename or remove habits; transfer hosting, recommended; or delete the league after typing its name) | Overview (members in this week's order, leaders and you in bigger leagues; then the last 7 days of wins as a photo grid, filtered by person, with a full-screen viewer) · Ranks (crest ladder with who's where) |
| **Tasks** (centre) | Activity bell; first-run tips; last week's recap (Mon–Wed, shareable as an image); photo check-ins with confetti and a buzz (bigger for a perfect day); an optional caption from the check-in's sheet; undo; rest days; yesterday until 2 am; plan-together sheet | Daily · Weekly (quests derived from the week: show up 5 days, one perfect day, 3 duo days, check-in total) |
| **Stats** | Your crest and week | Hexagon (six pillars; tap a pillar's name or its **i** to see which tasks grow it) · Calendar (month heatmap of your days and rest days; tap a day for its photos) · Numbers (all-time LP, streaks, days shared, high-fives, LP by week, per-habit totals) |
| **Profile** | You, your crest and leagues | Settings: display name, your leagues, **Reminders**, **Privacy** (show my hexagon to league members), theme, and sign out (asks first) |

**Pillars.** Body, Mind, Rest and Craft grow from habit check-ins (habits are placed by keyword; move one from its pillar sheet and the choice is saved to your account). Heart = high-fives sent + received + days shared. Grit = days you showed up. Each pillar has its own creature with five forms at 0/3/10/25/50 points, cute to cool (Ember → Phoenix, Hoot → Archmage, Puff → Nightkeeper, Bolt → Titan, Bun → Paladin, Seed → Worldtree). In local mode `/demo/creatures` shows every form.

**Themes.** Cream (default), Matcha, Sunset, Arcade, Midnight. Profile → Theme. Stored per browser; all colours are CSS tokens in `src/app/app.css`.

**Thumbs.** Everyone in the league can see each photo and give it 👍 (counts) or 👎 (doesn't count); tap again to take it back. Only totals are shown, not who voted, you can't vote on your own photo, and thumbs don't change points yet.

**Hexagon privacy.** League members can open each other's hexagon from the member sheet (or a friend's profile). Turn off Profile → Privacy to keep yours to yourself; others then see a lock.

**Leaving and removing.** A member can leave from the League ⋯ menu; the host can remove a member from their member sheet. Either way that person's check-ins and photos in the league are deleted (storage files too), and removing someone renews the invite link so the old one stops working. Hosts can't leave: transfer or delete first.

**Task bank.** 120 ready-made habits in six categories (Body, Mind, Rest, Craft, Heart, and Together for things a whole league does as a group), each tagged with the hexagon pillar it grows; Together tasks grow Heart. Browse or search them from the create-league form ("Browse 120 habit ideas") or Manage → Edit league ("Browse habit ideas"). They live in the `task_bank` table (`20261231000200_task_bank.sql`); any habit whose label matches one, ignoring case, gets its pillar automatically (`league_habits.pillar`), so the hexagon only guesses by keyword for custom habits. Heart now counts check-ins on Heart habits as well as high-fives and shared days, and people can move any habit to Heart.

**Habits after creation.** The host can add (up to 5 active), rename and remove habits. A removed habit is *retired*: it leaves everyone's daily list and the perfect-day count, but check-ins already made keep their points, and Stats shows it as retired.

**Rest days.** Up to two per Monday–Sunday week, per league, for today or the next two weeks. A rest day keeps a streak alive without adding to it, and reminders skip it.

**Captions and emojis.** Your own check-in can carry an optional caption (≤80 characters), shown on Wins and in your calendar. League members can react to others' photos with 🔥 💪 👏 😂 😮 ❤️; unlike thumbs, emojis show who sent them.

**Activity.** The bell (Tasks and Friends) lists the last 14 days across your leagues: new members, high-fives, emoji reactions, plans, thumbs totals on your photos (never who voted) and becoming host. Opening it clears the count.

**Pull to refresh.** Swipe down at the top of any tab on a phone to reload the league.

**Reminders (web push).** Profile → Reminders: a daily reminder at a time you pick, sent only if you haven't checked in or rested anywhere that day, and an optional "last call" between 1 and 2 am when yesterday is still empty. Settings are per device. On iPhone they work only in the installed app (iOS 16.4+). To switch them on for a deployment:
1. `npx web-push generate-vapid-keys`, then set `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT` (a `mailto:`) in Vercel.
2. Set `SUPABASE_SERVICE_ROLE_KEY` (server only) and `CRON_SECRET` (any long random string) in Vercel, and redeploy.
3. Something must call `POST /api/cron/reminders` with `Authorization: Bearer $CRON_SECRET` every 15 minutes. `.github/workflows/reminders.yml` does this once the repository secrets `APP_URL` and `CRON_SECRET` exist (Vercel's own cron on the Hobby plan only runs daily).
Each push is claimed once per local day, so overlapping or retried runs never double-send; endpoints the push service reports gone are forgotten.

**Profile pictures.** Tap your picture in **Profile** (or on the home page) to take, choose, view or remove one. `src/features/avatar/` holds everything: `Avatar` (used wherever a person appears; pass a user id as `seed`), the editor, and `image-bytes.ts`, which checks files by content.
- The phone crops to at most 512px and re-encodes as WebP (JPEG in Safari), which drops EXIF and GPS. `/api/avatar` checks the file again and strips any metadata left.
- `profiles.avatar_path` stores a path, never a URL. Every upload gets a new path, so an old picture can't linger in a cache. Order: upload, `set_avatar(path)`, delete the old file; a failure at any step leaves the current picture in place.
- `visible_avatars()` returns the caller's own picture and those of people who share a league with them; storage policies enforce the same rule on the files. Pages get signed URLs that last an hour.
- If pictures can't be loaded (say, `20261229000200_profile_pictures.sql` isn't applied yet), everyone shows as their initial and the rest of the app works.
- Deleting an account from the Supabase dashboard leaves its files in the bucket; delete the `avatars/<user_id>` folder too.

**Background reads.** Next runs server actions one at a time, so one slow read used to freeze every screen behind it. Anything the app loads by itself (snapshot, stats, calendar, chats, inbox) goes through `src/features/app/data.ts` → `/api/data/<name>`: side by side, never cached, and giving up after 12 seconds. Use server actions for changes only. Answers can arrive out of order, so guard state with `useNewest()`.

**My Garden.** The banner on Tasks opens a garden where the six hexagon creatures live. Everything is in `src/features/garden/`; the full screen loads only when opened.
- **Growth is the hexagon.** A pet's form always comes from `pillarStates(stats)`; the garden stores no levels. `garden_pets.seen_stage` only remembers the last form shown, so a hatch or evolution plays once. The SQL copies of `guessPillar`, `STAGE_AT` and `pillarStates` (used to refuse care for eggs) are held to the TypeScript by `tests/db/garden.test.ts`; change both together.
- **Care is separate.** Food, water, energy and happiness live in `garden_pets` with the time they were true. `garden_advance()` works out what happened since, on the server's clock; nothing runs in the background. Care never changes LP, check-ins or pillar points.
- **RPCs:** `garden_state` (read-only, for the banner), `visit_garden` (opening the garden), `care_for_pet(league, pet, feed|drink|sleep|wake, action_id)` (a repeated id is applied once), `finish_garden_intro`. People can read their own rows and write none.
- **Balancing:** every number is in `garden_balance()` in `20261230000300_my_garden.sql`. Once that is deployed, rebalance with a new migration that does `create or replace function public.garden_balance()`.
- **The map** (homes, drop zones, beds) is `world.ts`; the drawings are `art/`. `motion.ts` moves pets outside React with one animation loop that stops when nothing moves.
- **Per league:** care belongs to the person, but forms follow the hexagon of the league you opened the garden from.
- **Testing locally:** Alex and Sam start with different pets (`src/lib/local/garden.ts`). The gear in the garden changes forms and needs, passes time and resets. It exists only in the local demo and is left out of production builds. Its form changes are a local bonus on top of real check-ins, so the hexagon shows them too.

**Messaging.** Every league has a group chat (League → Chat, or Friends), and people who share a league can message each other directly. Messages are stored in Supabase and arrive live.
- **Who can read and send:** league chat is for current members only; leaving or being removed cuts off access, and old messages stay under the sender's name. Direct messages need a shared league and no block in either direction; history stays readable if you stop sharing a league, but nobody can send.
- **Safety:** tap a message to copy it, delete your own ("Message deleted" for everyone), or report someone else's (reports land in `message_reports`). In a direct message, ⋯ blocks or unblocks: blocked people can't message you, and their messages are collapsed for you everywhere, league chats included. Sending is limited to 20 messages a minute.
- **Live updates:** the session cookie is server-only (there is no browser Supabase client), so a trigger sends a content-free Realtime broadcast on topic `chat:<conversation id>` and the open chat fetches through the usual server functions. The app also re-checks every 30 seconds (every 4 in local mode, which has no Realtime). If the Supabase project only allows private Realtime channels, allow public ones, or chats will update on that slower timer.
- **Notifications:** Profile → Reminders → New messages (per device) sends a push for each new message from someone you haven't blocked, with the same setup as reminders. Tapping it opens `/chat/<id>`, which lands on the right league with the chat open. The chat's notifications replace each other instead of piling up.

**Device-only for now.** Quick Add's "added" state lives in the browser's localStorage and is labelled as such.

## Architecture

```
src/
  app/                     routes only: /, /login, /invite/[token], /league/[id], /auth/callback
  features/
    auth/                  sign-in / sign-up / sign-out actions + form        (friend's area)
    league/                create league, invites, display name, home forms   (friend's area)
    app/                   tabbed app shell, tabs (tasks, friends, league, wins, stats), pillars, themes
    checkin/               photo prep (EXIF date, shrink), submit/undo actions (Sherwin's area)
    review/                proof feed with challenge/vote/appeal UI (parked while strict proof is off)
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

Storage: private bucket `proofs` (JPEG or MP4, ≤5 MB; photos ≤3 MB and thumbnails ≤256 KB are enforced on check-in), paths `<league_id>/<user_id>/<random>.jpg|mp4` with the thumbnail beside it as `<random>-t.jpg`. League members can read; you can upload only into your own folder of a league you're in; you can delete only your own files that no check-in references (so evidence under review can't be removed).

Storage: private bucket `avatars` (WebP or JPEG, ≤512 KB), paths `<user_id>/<random>.webp|jpg`, kept apart from `proofs`. See **Profile pictures** below.

`checkins` has composite FKs, so a row can only exist for a member and a habit of that same league. Member-facing snapshots, standings and the proof feed expose the league’s names, totals and shared photo evidence; direct personal table access stays restricted.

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
| `my_stats(p_league_id)` | league | your pillars/numbers (`habits[].pillar` = saved pillar or null) plus `hexagon_public` | `not_a_member` |
| `member_stats(p_league_id, p_user_id)` | a fellow member | the same shape plus `display_name` | `not_a_member`, `invalid_member`, `stats_private` |
| `set_habit_pillar(p_habit_id, p_pillar)` | habit in one of your leagues; `body/mind/rest/craft`, or null to go back to the keyword guess | void | `invalid_habit`, `invalid_pillar` |
| `set_hexagon_public(p_public)` | boolean | the new value | `invalid_setting` |
| `react_to_proof(p_checkin_id, p_vote)` | someone else's check-in in your league; 1, -1, or 0/null to clear | `{up, down, mine}`. `league_feed` items carry the same `reactions` | `invalid_checkin`, `cannot_react_own`, `invalid_vote` |
| `transfer_league(p_league_id, p_new_owner)` | host only; another member | void; the active invite moves with it | `not_league_owner`, `invalid_member` |
| `delete_league(p_league_id, p_confirm)` | host only; the league's name (case and spaces ignored) | `{removed_paths}`; everything in the league is removed. The caller may then delete those storage files and calls `forget_deleted_paths(p_paths)` | `not_league_owner`, `confirm_mismatch` |
| `leave_league(p_league_id)` | a league you're in, not as host | `{removed_paths}` to delete from storage | `not_a_member`, `host_cannot_leave` |
| `remove_member(p_league_id, p_user_id)` | host only; another member | `{removed_paths}`; renews the invite | `not_league_owner`, `invalid_member` |
| `rename_league(p_league_id, p_name)` | host only | the trimmed name | `not_league_owner`, `invalid_name` |
| `add_habit(p_league_id, p_label)` / `rename_habit(p_habit_id, p_label)` / `retire_habit(p_habit_id)` | host only; labels 1–40, unique among active habits; at most 5 active, never fewer than 1 | habit id / label / void | `not_league_owner`, `invalid_habit`, `invalid_habit_label`, `duplicate_habit`, `invalid_habit_count`, `last_habit` |
| `set_checkin_caption(p_checkin_id, p_caption)` | your own check-in; ≤80 characters, empty clears | the caption or null | `invalid_checkin`, `invalid_caption` |
| `set_rest_day(p_league_id, p_date, p_rest)` | today to 13 days ahead; two per week | `{rest_today, rest_left}` | `invalid_rest_day`, `rest_days_used` |
| `toggle_proof_emoji(p_checkin_id, p_emoji)` | someone else's check-in in your league | `[{emoji, count, mine, names}]`; feed items carry the same `emojis` and `caption` | `invalid_checkin`, `cannot_react_own`, `invalid_emoji` |
| `my_activity()` / `mark_activity_seen()` | — | `{seen_at, unread, items:[{kind, at, league_id, league_name, actor_id, actor_name, habit_label, checkin_id, up, down, emoji, unread}]}` | — |
| `my_calendar(p_league_id, p_month)` | a date in the month | `{month, today, first_day, checkins:[{checkin_id, date, habit_label, caption, counts, path}], rest_days}` | `not_a_member` |
| `my_week_recap(p_league_id)` | league | last Monday–Sunday: `{week_start, week_end, league_name, points, rank, members, days, active_days, perfect_days, habit_count, top}` | `not_a_member` |
| `save_reminders(endpoint, p256dh, auth, time_zone, remind_at, last_call)` / `my_reminders(endpoint)` | this device's push subscription; all off forgets it | `{remind_at, last_call}` | `invalid_subscription`, `invalid_time_zone` |
| `task_bank()` | — | `[{label, category, pillar}]` in display order (body, mind, rest, craft, heart, together) | — |
| `league_chat(p_league_id)` / `open_dm(p_user_id)` | a league you're in / someone you share a league with (an existing DM always opens) | conversation id | `not_a_member`, `not_friends`, `blocked`, `invalid_member` |
| `get_messages(p_conversation_id, p_before, p_limit)` | a chat you can read; ≤100 | `{messages:[{id, sender_id, sender_name, body, created_at, deleted, mine, hidden}], has_more}` oldest first | `invalid_conversation` |
| `send_message(p_conversation_id, p_body)` | 1–1000 characters; 20 a minute | the message | `invalid_conversation`, `invalid_message`, `blocked`, `not_friends`, `slow_down` |
| `delete_message(p_message_id)` / `mark_chat_read(p_conversation_id)` | your own message / a chat you can read | void | `invalid_message`, `invalid_conversation` |
| `my_chats()` | — | `[{kind, conversation_id, league_id, title, other_id, can_send, blocked, shares_league, last, unread}]` | — |
| `block_user(p_user_id, p_block)` / `report_message(p_message_id, p_reason)` | someone else / a message you can see, not yours | boolean / void | `invalid_member`, `invalid_message` |
| `set_message_push(endpoint, p256dh, auth, time_zone, on)` / `chat_landing(p_conversation_id)` | this device / a chat you can read | boolean / league id to open | `invalid_subscription`, `invalid_conversation` |
| `message_push_targets(p_message_id)` | **service role only** | rows `(endpoint, p256dh, auth, title, body, conversation_id)` | — |
| `claim_due_reminders(p_now)` / `forget_push_endpoint(endpoint)` | **service role only** (used by `/api/cron/reminders`) | rows `(endpoint, p256dh, auth, kind)` | — |
| `league_standings(p_league_id)` | league | `{week_start, week_end, rows:[{user_id,display_name,points,rank,trust,is_me}]}` | `not_a_member` |

`league_today` returns `{date, points, habits:[{habit_id,label,completed,checkin_id,status,counts}], grace}`, where `grace` is the same shape for yesterday while it is still open (before 02:00), otherwise null. `status` is `clear | challenged | upheld | rejected | appealing`; `points` only counts check-ins with `counts = true`.

The visual league experience uses `league_snapshot(league_id)` → `{today, week, feed}`. `week` includes valid weekly points, trust, daily activity, shared days, four prior weeks, personal best and social plans. `submit_checkin_snapshot` takes the same arguments as `submit_checkin` and returns the full snapshot atomically. `undo_checkin_snapshot` likewise wraps `undo_checkin`, returning the snapshot plus `removed_paths`. Server code adds authorized photo URLs. The legacy `set_checkin` and `set_checkin_snapshot` endpoints are removed; new check-ins always need photos.

Existing check-ins made before the photo migration are preserved. The feed labels them as predating photo check-ins, including seeded demo history. New demo uploads go through the complete photo validation pipeline.

### Photo and video proof

1. **On the phone** (`src/features/media`): photos become a ≤1600px JPEG of about 200–500 KB. Videos become H.264/AAC MP4, at most 15 seconds, 720p, 30 fps and 5 MB, using the phone's own video hardware (WebCodecs) through [mediabunny](https://mediabunny.dev), downloaded only when someone picks a video. Both get a 400px square thumbnail. Location and other notes never leave the phone. Limits live in `limits.ts`.
2. **Upload:** the server hands out two one-time Storage addresses (`startCheckin`) and the files go straight there, not through Vercel.
3. **Check:** `finishCheckin` reads the stored files' own headers (`src/lib/proof-check.ts`): real type, size, codec, length and location. Refused, cancelled and failed uploads are deleted; anything left over is removed on a later check-in.
4. **Record:** `submit_media_checkin_snapshot` applies the same rules as before (day, duplicates, strict proof). A member who skips the app and calls it directly also skips step 3's look inside the file, but not the folder, type, size, thumbnail or stated-length checks.

`league_wins(p_league_id, p_user_id, p_before, p_before_id, p_limit)` returns the last 7 days, 24 at a time. The grid downloads thumbnails only; a photo or video is fetched when opened. Older photos have no thumbnail and use the photo itself.

**Unread messages** come from a per-person, per-conversation position. `mark_chat_read_to(conversation, message)` moves it forward only, when the newest message is on screen.

**Test data (local demo):** signed in as Alex or Sam, open **Test data** in the demo bar (`/demo/social`) for a 12-person league with about 90 wins, or 1, 5 or 120 unread messages. The pictures and clips are drawn by `scripts/demo-media.py`.

Internal helpers (not executable by API roles): `local_date`, `week_start`, `require_user`, `standings_on(league, date)`, `app_now` (clock; tests replace it), `day_is_open`, `proof_taken_at`, `check_proof_upload`, `challenge_tally`, `checkin_state`, `league_trust`, `day_habits`, `member_league_tz`, `require_host`, `drop_member`, `check_habit_label`, `proof_emoji_summary`, `habit_is_active` (trigger), `showed_up`, `stats_for`. Storage policy helpers `proof_can_upload/read/delete` are executable by `authenticated` because policies run as the caller.

### Date and scoring rules

- The league day is `now()` converted to the league's `time_zone`, computed in the database. Clients never send a user, date, or score.
- Each completed habit is 1 point and needs a photo. The check-in counts for the league day the photo was **taken** (EXIF `DateTimeOriginal`, else `CreateDate`, with `OffsetTimeOriginal` when present; no offset means the league's zone).
- A day stays open until **02:00 the next morning**, so a Sunday 23:59 photo uploaded at 01:30 Monday counts for Sunday and last week.
- Each valid point displays as **20 League Points (LP)**. Rank thresholds scale with the number of habits. Rejected or appealing check-ins do not count toward LP, ranks, active/shared days, past weeks or personal bests; upheld appeals restore them. Trust remains separate.
- A week is Monday–Sunday (ISO) in the league's zone. Weekly points = check-ins dated within the current week; older rows are kept and a new week starts at 0 automatically.
- Standings order: points desc, then join time, then user id (stable). Rank is shared on ties (1, 1, 3). Members with 0 points are included.
- Older days cannot be edited.

### Photo proof switch

`app_config.strict_proof` (default **off**). Off: any image is accepted and counts for the day it is uploaded; the same image can be reused; the review UI is hidden. On: the EXIF-date, 02:00 grace and no-reuse rules below apply. Turn it on in SQL:

```sql
insert into public.app_config values ('strict_proof', 'true')
on conflict (key) do update set value = excluded.value;
```

Read models for the tabs: `my_stats(p_league_id)` (per-habit totals, active days, current/best streak, weeks played, days shared, high-fives) and `my_friends()` (everyone sharing a league with you, their leagues, last check-in, wins in the last 7 days).

### Verification rules (peer review, strict mode)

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
- **Signing up** creates the account and profile and signs the person in, with no email. So an address on an account is only what someone typed: don't treat it as proof of who they are, or grant anything because of it.
- **Accounts left unconfirmed** from when confirmation was on: Supabase activates one on a repeat sign-up without checking its password, so `signUp` in `src/features/auth/actions.ts` checks it and ends the session if it's wrong. A reset link also activates them.
- **Password reset links** go to `/auth/confirm` (`token_hash`), which works in any browser and waits for a button press so mail scanners can't use the link up. `/auth/callback` handles Supabase's stock PKCE email.
- **Logs**: failures are one JSON line each. Search the Vercel logs for `auth_failure`; `stage` and `code` say what went wrong. Don't add emails, tokens or messages to them.

Hosted Supabase settings (Authentication):

1. URL Configuration → **Site URL**: the production origin. **Redirect URLs**: `<origin>/**`, plus `http://localhost:3000/**` for development.
2. Sign In / Providers → Email: **Confirm email** off.
3. Emails → Templates → Reset password: paste `supabase/templates/recovery.html`.
4. Emails → SMTP: use your own provider. The built-in one sends about 2 emails an hour, and only to members of the Supabase organization.

## Tests

`npm run test:e2e` (once: `npx playwright install chromium`) runs two Playwright projects:

- **auth** (`tests/e2e/auth.spec.ts`): sign-in, sessions, email links and update notices. It builds the app twice in temp folders against an in-memory Supabase stand-in (`tests/e2e/supabase-stub.mjs`), so it never touches the real project.
- **app** (`tests/e2e/tabs.spec.ts`, `design.spec.ts`, `avatars.spec.ts`, `everyday.spec.ts`, `messaging.spec.ts`, `garden.spec.ts`, `smooth.spec.ts`, `bank.spec.ts`; a `warmup` step loads each page once first so parallel workers don't race a cold dev compile): a two-friend journey through every tab (thumbs, viewing and hiding hexagons, sign-out from Profile, handing over and deleting a league), accessibility (axe) and overflow at 320/390/768/1440px, keyboard and reduced motion, login/dashboard accessibility and the Monday preview. `avatars.spec.ts` covers profile pictures: Alex and Sam seeing each other's everywhere, crop and rotation matching the saved file, refused files, failed and offline saves, camera, privacy and accessibility; it puts back whatever pictures Alex and Sam had. `everyday.spec.ts` covers first-run tips, host edits, captions, emoji reactions, the activity inbox, rest days, the calendar, the reminders sheet, leaving and removing (old invite refused), with axe checks on each new sheet. `messaging.spec.ts` has two people use the league chat and a direct message: unread badges, live arrival, deleting, reporting and blocking. `garden.spec.ts` covers the garden: dragging and buttons, eggs and evolving, refusals, lost touches, offline, time away, separate gardens and accessibility; it resets Alex's and Sam's gardens. `smooth.spec.ts` covers the Stats dots and their tooltips, sliding bars and tabs, and screens that must keep working while a request hangs. `bank.spec.ts` picks habits from the task bank when creating a league and as host, and checks a Heart habit grows Heart. It starts local mode on port 3000 when the port is free and uses temporary accounts in the local database.

Run one with `npx playwright test --project=app`. Neither is part of `npm run check`. Screenshots and traces go to ignored `artifacts/` and `test-results/`.


`npm test` runs `tests/db/*.test.ts` (league, verification in strict mode, weekly, social, tabs: relaxed proof, `my_stats`, `my_friends`; profile: hexagon privacy, saved pillars, thumbs, host transfer and delete; everyday: host edits and retired habits, captions, emojis, inbox, rest days and streaks, calendar, recap, leaving and removing; reminders: who is due when, once per day, last call; task bank: contents, pillars for matching habits through create, add and rename; messaging: who can open, read and send, unread counts, paging, deleting, the rate limit, blocking, leaving, reports and push targets) against an in-process Postgres (PGlite) that applies every migration from `supabase/migrations` over a tiny stand-in for Supabase's `auth` schema, roles and storage tables, with a pinnable clock (`tests/db/harness.ts`). It covers: league creation validation, join idempotency, invite revocation, check-in repeat/undo, time-zone day computation, Monday boundary, tie ranking and zero members, third-account isolation, direct-write denial, and grants on internal functions. The verification suite covers photo dates across zones and offsets, the 02:00 grace window, reused and foreign photos, challenge eligibility and windows, blind votes, majority/tie/quorum outcomes, appeals, trust scoring, two-person leagues and storage policies. Plain unit tests cover redirect sanitising, week formatting, EXIF parsing, pillars and weekly quests, auth messages and PWA platform detection.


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
3. Apply the hosted Supabase settings under "Sign-in and sessions".
4. Point the `habits` subdomain at the Vercel project, then add a portfolio card linking to it (in the portfolio repo).

## Not in this version

Automatic verification (Strava, health data), notifications for new challenges, global rankings, streak bonuses, notifications, integrations, push/realtime subscriptions (the league currently polls every 20 seconds), editing a league's habits.
