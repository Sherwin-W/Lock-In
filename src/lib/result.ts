export type ActionResult<T = undefined> =
  | { ok: true; data: T }
  | { ok: false; error: string };

const MESSAGES: Record<string, string> = {
  invalid_recipient: "Choose a friend in this league to cheer on.",
  invalid_plan_time: "Choose a time in the next 7 days, using your league’s time zone.",
  plan_exists: "Your league already has a plan. Join it, or ask its creator to cancel it first.",
  plan_unavailable: "This plan has ended or been cancelled. Refresh to see what’s next.",
  not_plan_creator: "Only the person who made this plan can cancel it.",
  not_authenticated: "Please sign in again.",
  not_a_member: "You're not a member of this league.",
  not_league_owner: "Only the league host can do that.",
  invalid_member: "Pick someone who's in this league.",
  confirm_mismatch: "Type the league's name exactly to confirm.",
  cannot_react_own: "You can't rate your own photo.",
  invalid_vote: "That reaction isn't available.",
  stats_private: "They keep their hexagon private.",
  invalid_pillar: "Habits can go in Body, Mind, Rest or Craft.",
  invalid_setting: "That setting isn't available.",
  invalid_invite: "This invite link is invalid or has been revoked.",
  invalid_name: "League names need 1–60 characters.",
  invalid_time_zone: "Pick a valid time zone.",
  invalid_habit_count: "Choose between 1 and 5 habits.",
  invalid_habit_label: "Habit names can be at most 40 characters.",
  duplicate_habit: "Each habit must be different.",
  invalid_habit: "That habit isn't part of this league.",
  host_cannot_leave: "Hosts can't leave. Hand the league to someone else first, or delete it.",
  last_habit: "A league needs at least one habit. Add another before removing this one.",
  invalid_caption: "Captions can be at most 80 characters.",
  invalid_rest_day: "Rest days can be today or a day in the next two weeks.",
  rest_days_used: "You've used both rest days for that week.",
  invalid_emoji: "That reaction isn’t available.",
  not_friends: "You can only message people who share a league with you.",
  blocked: "You can't message this person.",
  slow_down: "You're sending messages too fast. Wait a moment and try again.",
  invalid_message: "That message can't be sent or changed.",
  invalid_conversation: "That chat isn't available to you.",
  invalid_subscription: "This device couldn't be set up for reminders. Please try again.",
  // photo proof
  photo_missing_date:
    "This photo has no capture date (screenshots and saved images usually don't). Use a photo from your camera.",
  photo_not_today:
    "That photo wasn't taken today. Photos count for the day they were taken, and each day stays open until 2:00 am.",
  photo_in_future: "This photo is dated in the future. Check your phone's clock.",
  photo_reused: "You've already used this photo.",
  photo_wrong_day: "Appeal photos must be from the same day as the check-in.",
  invalid_photo: "Couldn't use that photo. Please try again.",
  unreadable_photo: "Couldn't read that image. Try a photo straight from your camera.",
  invalid_video: "Couldn't use that video. It may be damaged. Try recording a new one.",
  video_too_long: "Check-in videos can be up to 15 seconds.",
  video_too_big: "That video is still over 5 MB after shrinking. Try a shorter one.",
  video_source_too_big: "That video file is too large to open here. Pick one under 400 MB.",
  video_unsupported: "This browser can't prepare that video. Try a photo, a different video, or the latest Safari or Chrome.",
  upload_failed: "Upload failed. Please try again.",
  already_checked_in: "You've already checked in this habit for that day.",
  day_closed: "That day is closed.",
  // profile pictures
  photo_unsupported: "That file isn't a photo we can use. Choose a JPEG, PNG, WebP or iPhone photo.",
  photo_heic: "This browser can't open iPhone HEIC photos. Try Safari, or save it as a JPEG first.",
  photo_too_big: "That photo is too large. Try one under 30 MB.",
  photo_too_small: "That picture is too small. Choose one at least 64 pixels wide and tall.",
  invalid_avatar: "Couldn't use that picture. Please choose another.",
  avatar_failed: "Couldn't save your picture. Your current one hasn't changed. Please try again.",
  avatar_remove_failed: "Couldn't remove your picture. Please try again.",
  offline: "You're offline. Reconnect, then try again.",
  connection_lost: "The connection dropped. Check your internet and try again.",
  // garden
  pet_not_hatched: "This one is still an egg. It hatches as you check in.",
  invalid_garden_action: "That isn't something your pets can do.",
  // challenges
  invalid_checkin: "That check-in isn't available.",
  invalid_challenge: "That vote isn't available.",
  cannot_challenge_own: "You can't challenge your own check-in.",
  already_challenged: "Someone already challenged this check-in.",
  challenge_window_closed: "Check-ins can only be challenged within 48 hours.",
  checkin_challenged: "This check-in is under review, so it can't be removed.",
  cannot_vote_own: "You can't vote on your own check-in.",
  not_eligible: "You joined after this vote started.",
  voting_closed: "Voting has closed.",
  cannot_appeal: "This check-in can't be appealed.",
  invalid_note: "Notes can be at most 280 characters.",
};

/** Map a Postgres error message (our stable codes) to user-facing text. */
export function friendlyError(message: string | undefined): string {
  if (message && MESSAGES[message]) return MESSAGES[message];
  // A database function the app expects hasn't been deployed yet.
  if (message && /could not find the function|function .* does not exist/i.test(message))
    return "This needs a server update that hasn't been applied yet. Please try again later.";
  return "Something went wrong. Please try again.";
}
