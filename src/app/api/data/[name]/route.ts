import { NextResponse } from "next/server";
import { getActivity, getCalendar, getMemberStats, getMyFriends, getMyStats, getWeekRecap, markActivitySeen } from "@/features/app/actions";
import { fetchMessages, getChats, markChatRead } from "@/features/messages/actions";
import { getMedia, getWins } from "@/features/media/wins-actions";
import { getLeagueSnapshot } from "@/features/progression/actions";
import { friendlyError, type ActionResult } from "@/lib/result";
import { getUser } from "@/lib/supabase/server";

// Background reads. Next runs server actions strictly one at a time, so a single
// slow one used to hold up every screen behind it; these run side by side. They
// call the same functions, as the signed-in user, and are never cached.
export const dynamic = "force-dynamic";

type Handler = (q: (name: string) => string) => Promise<ActionResult<unknown>>;
const READS: Record<string, Handler> = {
  snapshot: (q) => getLeagueSnapshot(q("league")),
  stats: (q) => getMyStats(q("league")),
  friends: () => getMyFriends(),
  member: (q) => getMemberStats(q("league"), q("user")),
  activity: () => getActivity(),
  calendar: (q) => getCalendar(q("league"), q("month")),
  recap: (q) => getWeekRecap(q("league")),
  chats: () => getChats(),
  wins: (q) => getWins(q("league"), q("member"), q("before"), q("id")),
  media: (q) => getMedia(q("paths")),
  messages: (q) => fetchMessages(q("chat"), q("before") || undefined),
};
/** "I've seen this" markers. JSON only, which other sites can't send with your session. */
const MARKS: Record<string, Handler> = {
  "activity-seen": () => markActivitySeen(),
  "chat-read": (q) => markChatRead(q("chat"), q("message")),
};

const reply = (body: ActionResult<unknown>, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

async function run(handlers: Record<string, Handler>, name: string, q: (name: string) => string) {
  if (!Object.hasOwn(handlers, name)) return reply({ ok: false, error: "Not found." }, 404);
  const result = await handlers[name](q);
  if (!result.ok && !(await getUser())) return reply({ ok: false, error: friendlyError("not_authenticated") }, 401);
  return reply(result);
}
type Context = { params: Promise<{ name: string }> };

export async function GET(request: Request, { params }: Context) {
  const query = new URL(request.url).searchParams;
  return run(READS, (await params).name, (k) => query.get(k) ?? "");
}

export async function POST(request: Request, { params }: Context) {
  if (!request.headers.get("content-type")?.startsWith("application/json")) return reply({ ok: false, error: "Not found." }, 415);
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  return run(MARKS, (await params).name, (k) => typeof body?.[k] === "string" ? body[k] : "");
}
