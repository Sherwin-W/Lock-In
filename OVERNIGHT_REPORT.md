# Habit League — overnight work log

## Resume here

Current milestone: **photo integration complete and verified (December 11)**. The user's latest direction was to combine their visual changes with main's photo functionality and keep a zero-setup test database. Local integration branch: `integration/photo-proof-design`. Main's source is `983f418`; the visual source and backup are `sherwin-dev` / `backup/overnight-2026-12-11` at `cbab5b4`. No pushes or deployment. See the final integration checkpoint at the bottom for validation and exact next steps; earlier “next” sections are historical.

Run `npm run dev:local` and open http://localhost:3000. `.env.local` already opts plain `npm run dev` into local mode too. Local data lives in `.local-data/`. Only one app server should open that database at a time. Use `npm test`, `npm run lint`, `npm run typecheck`; stop the dev server before a production build, then restart it. Production builds can use dummy Supabase env values.

## Milestone 1 — baseline + evidence (2026-12-08)

### What I played

- Ran the existing app and Chrome through Alice/Bob signup, league creation, invite → signup → join, check/undo, refresh, repeat join, invite rotation, Carol nonmember 404, sign-out/sign-in. Mobile Alice (390×844), desktop Bob. Passed without browser JS errors.
- Baseline database/unit suite: **31 passed**. Existing deterministic tests cover Monday–Sunday boundaries, LA/Auckland timezone transitions, zeroing the new week while retaining historical rows.
- There is no LP system, rank crest/progression, duo-specific goal, weekly recap, or reset interaction in the current implementation. Only weekly point standings exist. Do not claim to have tested missing features.
- Main problems: identical dark cards; little hierarchy; desktop constrained to a phone-width column; no clear reason to return after checking boxes; invite tools buried below standings; no shared accomplishment; profile save gives no visible success; standings require manual reload. Weekly reset is only a small sentence.
- Installed frontend-design/browser-testing skills were not found in the available skill catalog or local skill directories. Used Playwright + installed Chrome directly. No blocker to continuing. Original crests will be native SVG (no raster generation needed).

### Research and decision trail

Sources read December 8, 2026. Product claims below are feature descriptions, not independent evidence of retention. Public discussions are anecdotes, not representative studies.

| Source | Finding | Design decision |
| --- | --- | --- |
| [Duolingo social features](https://blog.duolingo.com/friends-social-features/) | Weekly friend quests and milestone celebrations connect personal work to a shared goal. | Add a visible weekly shared objective and clear contribution state. |
| [Duolingo leagues](https://blog.duolingo.com/duolingo-leagues-leaderboards/) | Explicit weekly leagues and promotion thresholds give effort a near-term destination. | Show LP, the next crest threshold, and reset date together; explain all tiers. |
| [Finch Goal Buddies](https://help.finchcare.com/hc/en-us/articles/37936388919693-Goal-Buddies) | Two friends see each other's daily progress after accepting an invitation. | Show whether each friend has checked in today and make the invite journey obvious. |
| [Finch Good Vibes](https://help.finchcare.com/hc/en-us/articles/37780369483533-Sending-Good-Vibes) | Lightweight in-app encouragement supports connection. | Follow-up: a bounded, optional cheer rather than nagging notifications. |
| [Strava Group Challenges](https://support.strava.com/en-us/articles/15401736-how-do-group-challenges-work-on-strava) | Private challenges can use a common group goal and show individual contributions. | Preserve private leagues; add cooperative progress beside standings. |
| [Habitica features](https://habitica.com/static/features) | Real-life tasks advance characters and party quests. Misses can affect the party. | Adopt visual progression; avoid damage or penalties for missed days. |
| [Duolingo user confusion](https://www.reddit.com/r/duolingo/comments/1rte73s/someone_please_explain_friends_quests_and_streaks/) | A user could not tell whether an invite worked or what the friend mechanic meant. | Plain invite states and one-sentence rules; no ambiguous streak/quest jargon. |
| [Duolingo leaderboard discussion](https://www.reddit.com/r/duolingo/comments/1d1u1ol/) | Some users describe delaying practice or grinding XP because of rank pressure. | Rank rewards actual once-daily check-ins, never repeat taps; cooperative goals and no demotion warnings. |
| [Habitica optional dailies discussion](https://www.reddit.com/r/habitica/comments/1pcrhyg/optional_dailies/) | Users want flexibility without being punished for different daily priorities. | Weekly goal allows rest days; no fragile streak or guilt copy. |
| [Duolingo frontend prediction](https://blog.duolingo.com/frontend-prediction/) | Optimistic progress has tradeoffs when the backend can disagree. | Confirm LP and promotion from server results; show pending feedback and retry on failure. |

### Implementation direction / backlog

1. Warm, light illustrated identity: plum ink, violet actions, mint progress, original creature crests, self-hosted type, intentional desktop/mobile grid.
2. Weekly LP = 20 per actual check-in. Crest thresholds scale with the league's habit count so one-habit leagues can reach every tier. Promote after the equivalent of 1/3/5/6 complete days. Weekly LP restarts Monday; historical results survive. No extra LP for undo/recheck.
3. Daily checklist first, clear completion response, reduced-motion-safe promotion feedback. Next threshold and rules visible.
4. Shared quest: on 3 days this week, at least 2 friends each complete at least 1 task. Contribution can't be carried by one person. Rest days allowed. Support existing leagues with >2 people as a crew.
5. Weekly recap/history, exact timezone/reset, refreshing friend state, approachable invite/share UI.
6. Bounded in-app cheers, accessibility, loading/error handling, durable browser regression suite, fresh playthrough to discover follow-ups.

### Validation / limitations

Baseline 31 tests and manual automated Chrome flow passed. Supabase is not configured; its Auth/email HTTP behavior cannot be validated here. Embedded Postgres uses real migrations/RLS. Browser artifacts belong in `artifacts/` (ignored); report and reproducible tests belong in the repo.

## Milestone 2 — visual identity + real LP progression

### Changed

- Replaced the flat dark stack with warm ivory surfaces, plum ink, violet actions, sage completion states, a responsive desktop grid, and self-hosted Outfit/DM Sans fonts.
- Drew five original SVG creature crests: Seedling, Scout, Trailblazer, Stargazer, Legend. LP is 20 per check-in; all tiers scale with the league's habit count (0/1/3/5/6 full days' worth). No extra reward for repeat requests; undo removes the original score.
- Added a rank panel, clear threshold/rule disclosure, animated progress and a confirmed promotion celebration, with reduced-motion overrides.
- Redesigned dashboard, auth, invite landing, daily tasks, standings, profile feedback and share/copy/reset-invite controls. Reset has an inline cancelable confirmation. Existing invite→signup→join round-trip remains intact.
- Added `league_week` aggregate RPC in a new migration. Members can see count summaries, but not others' task-level check-in records. The date-injection helper is private. Historical aggregates are preserved.
- Added repeatable Chrome browser tests via `npm run test:e2e` (Playwright). Browser artifacts are saved under ignored `artifacts/`.

### Verified

- ESLint, TypeScript passed. **40 unit/database tests passed**, including rank scaling, undo, shared-day participation, week reset, retained history, correct LA daylight-saving reset instant, and access restrictions.
- Browser journey passed on 390px mobile / 1440px desktop / 360px reduced motion context: signup, create, invite, check-in, Scout promotion, undo, persistence, invite cancel/reset, revoked link, outsider 404, rename, logout/login, no overflow, no browser JS errors.
- Inspected rendered mobile/desktop league screens and empty dashboard. Corrected wrapping invite buttons and the offscreen skip-link appearing in full-page screenshots. Compact mobile rank panel puts daily tasks higher.

### Next

Milestone 3 is in progress: shared quest + weekly rhythm/recap components are now wired into the page but need the next verification pass. Add real in-app encouragement, seeded zero-friction demo access for easy inspection, and coverage of live refresh/failure states. Refresh screenshots after these changes. Source decisions remain in milestone 1.

## Milestone 3 — a reason to show up together

### New research and choice

- [Focusmate getting started](https://support.focusmate.com/en/articles/9110188-getting-started) and [friend invite sessions](https://support.focusmate.com/en/articles/5567939-invite-link): a scheduled time and an explicit partner commitment turn abstract accountability into a concrete next action. Built an optional shared habit plan; no video, matching service, or automatic notifications.
- [stickK supporter FAQ](https://new.stickk.com/faq/supporters/Commitment%2BContracts): selected friends can provide encouragement and see progress. Adopted small in-app encouragement without financial stakes, pressure, or unsolicited external messaging.

### Changed

- Shared quest counts 3 distinct days when at least two members each do a habit. One person cannot carry it. A progress bar, member status, and day rhythm show what's happening.
- Past four active-week recaps, personal-best crest, and a timezone-specific next Monday reset date. Historical LP survives the reset. No fragile streak.
- One high-five per friend per league-local day, enforced by the database. Recipients see who is cheering; repeats are idempotent.
- Friends can choose an existing habit and a time in the next seven days, explicitly join/leave, and the creator can cancel. One active plan per league; expired plans disappear. Plans never award check-in points. The timezone is shown at creation and in the resulting plan.
- Atomic `league_snapshot` / `set_checkin_snapshot` RPCs keep checklist, weekly score and social state on one transaction clock. Polling/focus/online refresh discards stale responses after a mutation; a manual refresh and an offline state are visible. No optimistic LP.
- One-click **Try as Alex / Try as Sam** in local mode creates an isolated sample league with three habits and three past weeks. A switch-friend control helps test both sides. Existing demo and regular user data are never reset. This action is gated to explicit development-only local mode.

### Verified

- **44 unit/database tests**, TypeScript and ESLint passed before the latest demo addition; TypeScript + 44 tests passed again with that addition.
- Full real Chrome journey passed, including shared-day count, high-five delivery, creating/joining/leaving/cancelling a plan, offline mutation failure with no phantom score, refresh, invites, privacy and auth.
- Inspected updated desktop and mobile rendered pages in `artifacts/shared-plan-*.png`. Fixed invitation CTA wrapping and mobile crest density.
- Keyboard skip link, manual refresh and reduced motion browser checks passed.

### Next / current work

Milestone 4: accessibility audit at 320/390/768/1440px, seeded demo render inspection, responsive polish, loading/error pages and a production build. The first design test run hit an ambiguous test locator (the phrase “Your past weeks” appears in explanatory copy too); it is now scoped to the disclosure summary and ready to rerun. Do not report the axe checks as passed yet.

## Integration milestone — December 11: main photo verification + Sherwin's design

User changed the active task to merging main's photo functionality into their visual changes, with a usable test database. Work is on local branch `integration/photo-proof-design`, based on `sherwin-dev` (`cbab5b4`), merging main (`983f418`). Original changes also remain on `backup/overnight-2026-12-11`. No remote writes or deployment.

### Implemented

- Kept the cream/plum/sage design, rank crests, LP/promotion animations, weekly history, shared quests, high-fives, plans and invites.
- Added main's EXIF-based photo upload, grace-period check-ins, protected undo, photo feed, challenges, blind voting, appeals and separate trust score. Photo review uses the same visual system.
- Added an integration migration: rejected/appealing proof no longer earns LP, active days, shared days, historical points or best-week scores; restored proof restores all of them. Snapshot reads include checklist, weekly state and feed from one transaction; submit/undo return that snapshot.
- Removed the legacy photo-free mutation endpoint. Existing pre-photo check-ins are preserved and labeled as legacy in the feed.
- Local PGlite now supports the same Storage policies and stores JPEG bytes privately beside object metadata. Image URLs require a valid session and league membership on every request, including after logout. Development-only endpoints return 404 in production.
- Added a clearly labeled JPEG sample download with fresh EXIF capture time, so testing needs neither a camera nor Supabase. The fixture still travels through the normal browser preparation, photo upload, SQL date/duplicate checks and peer review.
- Preserved existing `.local-data` and demo history. The demo may have been seeded earlier; it does not fabricate new current-day wins when switching friends.

### Validation at this checkpoint

- 71 unit/database tests, ESLint and TypeScript passed before the last additional integration assertion.
- Browser photo upload, LP promotion, undo, high-fives, shared plans, offline failure and invite flows passed up to the new proof access assertion.
- Browser audit at 320/390/768/1440px passed axe checks; the run then failed because an old test incorrectly assumed persisted Sam data was from today. Fixed the assertion.
- A logged-out photo request originally redirected to login (200 HTML after redirect); changed local endpoint routing to return an actual 404 without serving bytes.
- Inspected mobile rendering; adjusted plus-icon contrast, feed length and responsive section order.
- Current pass is rerunning the 8 browser journeys and expanded database tests. Production build and final commit remain.

### Exact next steps

1. Collect current test results; fix any actual failures. Check rejected → appeal → upheld updates LP and duo quest in both browsers.
2. Inspect mobile and desktop photo-review screenshots; audit rendered review controls.
3. Verify local photo bytes persist and unauthorized/revoked sessions cannot read or upload them.
4. Update README with demo/sample-photo instructions and snapshot API. Run lint, types and production build; keep local database untouched.
5. Finish the local merge commit, restart `npm run dev:local`, and give the user the local URL and test steps. Do not push.


## Final integration checkpoint — complete

### What passed

- **73 unit/database tests**: main's photo date/offset/grace/reuse checks, challenges, blind ballots, quorum, appeals, trust and Storage policies; weekly integration now also verifies rejected/restored proof across LP, shared days, active days, history and best week.
- Local adapter tests verify photo bytes survive reopening the on-disk database, outsiders cannot read/sign/upload them, foreign paths are rejected, evidence cannot be deleted, and revoked sessions cannot access photos.
- **8 Chrome/Playwright tests passed in the final run** after restarting the app. The complete two-friend journey includes signup/invite, real EXIF sample upload, promotion, undo, high-fives, plans, offline failure without phantom LP, rejection, appeal, restoring LP/shared days, outsider photo 404, invite revocation, profile save and sign-out/sign-in.
- Axe WCAG A/AA checks passed at 320/390/768/1440px and on the open appeal/voting screens in both friend sessions. Fixed insufficient contrast in completed LP badges and received high-fives; review/undo controls have visible 44px buttons.
- Keyboard/reduced-motion checks, Monday preview with preserved live progress, and no horizontal overflow passed. Inspected rendered mobile/desktop photo feed and review screenshots.
- ESLint, TypeScript, `git diff --check`, and optimized production build passed. The build used temporary placeholder Supabase environment values, without modifying `.env.local`.
- Started the production build on port 3001: login returned 200; both `/api/local/proof` and `/api/local/sample-photo` returned 404 despite `LOCAL_DEMO=true` in the local environment. That verification server is stopped.

### Final state and how to test

- All eight merge conflicts are resolved. The result is saved as a local merge commit on `integration/photo-proof-design`; no remote writes. The old visual branch and backup are intact.
- Development server is running on **http://localhost:3000** using `npm run dev:local`. Existing `.local-data`, accounts, demo history and photo bytes were preserved throughout.
- Start at `/login` → **Try as Alex**. Download a sample JPEG from the checklist and attach it to a task. Use **Switch to Sam** to challenge it, then switch back to appeal with a newly downloaded sample, and back to Sam to vote. Use separate browser profiles if testing both friends simultaneously.
- To restart later: `npm ci` then `npm run dev:local`. No Supabase project, Docker or database credentials required.
- Source changes and the local backend are covered by tests; real hosted/local Supabase Auth and Storage HTTP behavior, signed-URL expiry, and physical-phone camera formats have not been exercised. Before any future deployment, apply migrations to a disposable Supabase project and repeat the documented two-account smoke test.
- Browser artifacts remain under ignored `artifacts/` (including `photo-review-mobile.png` and `photo-review-desktop.png`). README documents photo testing, review rules, persistence and the new atomic snapshot endpoints.

### Next session

The requested integration is complete. Begin by checking `git status` and the local merge commit, then let the user test this branch. If they ask for further improvements, inspect the current rendered app before changing it. Do not reset the demo database, overwrite the visual branch, push or deploy without a new instruction.
