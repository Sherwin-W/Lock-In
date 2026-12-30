import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { addUser, as, createDb, rpc } from "./harness";

type Msg = { id: string; sender_id: string; sender_name: string; body: string | null; deleted: boolean; mine: boolean; hidden: boolean };
type Page = { messages: Msg[]; has_more: boolean };
type Chat = { kind: "league" | "dm"; conversation_id: string | null; league_id: string | null; title: string; other_id: string | null;
  can_send: boolean; blocked: boolean; last: Msg | null; unread: number };

let db: PGlite;
let alice: string, bob: string, carol: string, dave: string, league: string, other: string;
const call = async <T>(uid: string, sql: string, params: unknown[] = []) =>
  Object.values(await rpc<Record<string, T>>(db, uid, sql, params))[0] as T;
const token = async (lg: string) =>
  (await db.query<{ token: string }>("select token from league_invites where league_id=$1 and revoked_at is null", [lg])).rows[0].token;
const send = (uid: string, conv: string, body: string) => call<Msg>(uid, "select public.send_message($1,$2)", [conv, body]);
const page = (uid: string, conv: string) => call<Page>(uid, "select public.get_messages($1)", [conv]);
const chats = (uid: string) => call<Chat[]>(uid, "select public.my_chats()");

beforeAll(async () => {
  db = await createDb();
  alice = await addUser(db, "a@example.com", "Alice");
  bob = await addUser(db, "b@example.com", "Bob");
  carol = await addUser(db, "c@example.com", "Carol");
  dave = await addUser(db, "d@example.com", "Dave");
  league = await call<string>(alice, "select public.create_league('Crew','UTC',$1)", [["Gym"]]);
  await rpc(db, bob, "select public.join_league($1)", [await token(league)]);
  await rpc(db, carol, "select public.join_league($1)", [await token(league)]);
  other = await call<string>(dave, "select public.create_league('Elsewhere','UTC',$1)", [["Run"]]);
});
afterAll(async () => { await db?.close(); });

describe("league chat", () => {
  let chat: string;
  it("members share one group chat; outsiders can't open or read it", async () => {
    chat = await call<string>(alice, "select public.league_chat($1)", [league]);
    expect(await call(bob, "select public.league_chat($1)", [league])).toBe(chat);
    await expect(call(dave, "select public.league_chat($1)", [league])).rejects.toThrow("not_a_member");
    await expect(page(dave, chat)).rejects.toThrow("invalid_conversation");
    await expect(send(dave, chat, "hi")).rejects.toThrow("invalid_conversation");
  });

  it("sends, lists and counts unread", async () => {
    const m = await send(alice, chat, "  Gym at 6?  ");
    expect(m).toMatchObject({ body: "Gym at 6?", sender_name: "Alice", mine: true, deleted: false });
    await send(bob, chat, "I'm in");
    const p = await page(carol, chat);
    expect(p.messages.map((x) => [x.sender_name, x.body, x.mine])).toEqual([["Alice", "Gym at 6?", false], ["Bob", "I'm in", false]]);
    const c = (await chats(carol)).find((x) => x.kind === "league")!;
    expect(c).toMatchObject({ conversation_id: chat, title: "Crew", unread: 2, can_send: true });
    expect(c.last?.body).toBe("I'm in");
    // Your own messages never count as unread; reading clears the rest.
    expect((await chats(alice)).find((x) => x.kind === "league")!.unread).toBe(1);
    await call(carol, "select public.mark_chat_read($1)", [chat]);
    expect((await chats(carol)).find((x) => x.kind === "league")!.unread).toBe(0);
    await expect(send(alice, chat, "   ")).rejects.toThrow("invalid_message");
    await expect(send(alice, chat, "x".repeat(1001))).rejects.toThrow("invalid_message");
  });

  it("deletes only your own messages, leaving a placeholder", async () => {
    const m = await send(bob, chat, "oops wrong chat");
    await expect(call(alice, "select public.delete_message($1)", [m.id])).rejects.toThrow("invalid_message");
    await call(bob, "select public.delete_message($1)", [m.id]);
    const last = (await page(alice, chat)).messages.at(-1)!;
    expect(last).toMatchObject({ id: m.id, body: null, deleted: true });
  });

  it("pages older messages", async () => {
    const p = await call<Page>(alice, "select public.get_messages($1,null,2)", [chat]);
    expect(p.messages).toHaveLength(2);
    expect(p.has_more).toBe(true);
    const older = await call<Page>(alice, "select public.get_messages($1,$2,2)", [chat, (p.messages[0] as unknown as { created_at: string }).created_at]);
    expect(older.messages.map((x) => x.body)).toEqual(["Gym at 6?"]);
    expect(older.has_more).toBe(false);
  });

  it("limits sending to 20 a minute", async () => {
    const solo = await call<string>(alice, "select public.create_league('Spam test','UTC',$1)", [["Gym"]]);
    const c = await call<string>(alice, "select public.league_chat($1)", [solo]);
    await db.query("delete from messages where sender_id=$1", [alice]);
    for (let i = 0; i < 20; i++) await send(alice, c, `m${i}`);
    await expect(send(alice, c, "one too many")).rejects.toThrow("slow_down");
    await db.query("delete from leagues where id=$1", [solo]);
  });

  it("is closed to direct table access", async () => {
    await expect(as(db, alice, () => db.query("select * from messages"))).rejects.toThrow(/permission denied/);
    await expect(as(db, alice, () => db.query("insert into messages(conversation_id,sender_id,body) values ($1,$2,'x')", [chat, alice]))).rejects.toThrow(/permission denied/);
  });
});

describe("direct messages", () => {
  let dm: string;
  it("opens only with someone you share a league with", async () => {
    dm = await call<string>(alice, "select public.open_dm($1)", [bob]);
    expect(await call(bob, "select public.open_dm($1)", [alice])).toBe(dm);
    await expect(call(alice, "select public.open_dm($1)", [dave])).rejects.toThrow("not_friends");
    await expect(call(alice, "select public.open_dm($1)", [alice])).rejects.toThrow("invalid_member");
    await send(alice, dm, "hey Bob");
    await expect(page(carol, dm)).rejects.toThrow("invalid_conversation");
    const bobs = (await chats(bob)).find((x) => x.kind === "dm")!;
    expect(bobs).toMatchObject({ conversation_id: dm, title: "Alice", other_id: alice, unread: 1, can_send: true, blocked: false, shares_league: true });
  });

  it("blocking stops sending both ways and hides their messages for you", async () => {
    await send(bob, dm, "hi Alice");
    expect(await call(alice, "select public.block_user($1,true)", [bob])).toBe(true);
    await expect(send(bob, dm, "hello?")).rejects.toThrow("blocked");
    await expect(send(alice, dm, "bye")).rejects.toThrow("blocked");
    expect((await page(alice, dm)).messages.find((m) => m.sender_id === bob)?.hidden).toBe(true);
    expect((await chats(alice)).find((x) => x.kind === "dm")).toMatchObject({ blocked: true, can_send: false, unread: 0 });
    // Bob can't send either, but isn't told he was blocked.
    expect((await chats(bob)).find((x) => x.kind === "dm")).toMatchObject({ blocked: false, can_send: false, shares_league: true });
    // In the league chat too, Bob's messages are hidden for Alice only.
    const chat = await call<string>(alice, "select public.league_chat($1)", [league]);
    expect((await page(alice, chat)).messages.find((m) => m.sender_id === bob)?.hidden).toBe(true);
    expect((await page(carol, chat)).messages.find((m) => m.sender_id === bob)?.hidden).toBe(false);
    await call(alice, "select public.block_user($1,false)", [bob]);
    await send(bob, dm, "we good?");
  });

  it("history stays readable after leaving the league, but nobody can send", async () => {
    await rpc(db, bob, "select public.leave_league($1)", [league]);
    expect((await page(alice, dm)).messages.length).toBeGreaterThan(0);
    await expect(send(alice, dm, "still there?")).rejects.toThrow("not_friends");
    expect((await chats(alice)).find((x) => x.kind === "dm")).toMatchObject({ can_send: false, shares_league: false });
    // And Bob lost the league chat with it.
    const chat = await call<string>(alice, "select public.league_chat($1)", [league]);
    await expect(page(bob, chat)).rejects.toThrow("invalid_conversation");
    expect((await chats(bob)).some((x) => x.kind === "league")).toBe(false);
  });
});

describe("reports and pushes", () => {
  it("reports a message you can see, not your own", async () => {
    const chat = await call<string>(alice, "select public.league_chat($1)", [league]);
    const m = await send(carol, chat, "something rude");
    await call(alice, "select public.report_message($1,$2)", [m.id, "rude"]);
    await call(alice, "select public.report_message($1,$2)", [m.id, "rude again"]); // once per person
    await expect(call(carol, "select public.report_message($1,null)", [m.id])).rejects.toThrow("invalid_message");
    await expect(call(dave, "select public.report_message($1,null)", [m.id])).rejects.toThrow("invalid_message");
    expect((await db.query("select reason from message_reports")).rows).toEqual([{ reason: "rude" }]);
  });

  it("targets other readers who turned message pushes on", async () => {
    await call(alice, "select public.set_message_push('https://push.example.com/a','k','a','UTC',true)");
    await call(carol, "select public.set_message_push('https://push.example.com/c','k','a','UTC',true)");
    await call(dave, "select public.set_message_push('https://push.example.com/d','k','a','UTC',true)");
    const chat = await call<string>(alice, "select public.league_chat($1)", [league]);
    const m = await send(carol, chat, "Gym in 10");
    await db.exec("set role service_role");
    const rows = (await db.query<{ endpoint: string; title: string; body: string }>("select endpoint, title, body from public.message_push_targets($1)", [m.id])).rows;
    await db.exec("reset role");
    expect(rows).toEqual([{ endpoint: "https://push.example.com/a", title: "Crew", body: "Carol: Gym in 10" }]);
    // Turning it off with no reminders forgets the device; reminders keep it.
    await call(alice, "select public.save_reminders('https://push.example.com/a','k','a','UTC','19:00',false)");
    await call(alice, "select public.set_message_push('https://push.example.com/a','k','a','UTC',false)");
    expect(await call(alice, "select public.my_reminders('https://push.example.com/a')")).toEqual({ remind_at: "19:00", last_call: false, messages: false });
    await call(carol, "select public.set_message_push('https://push.example.com/c','k','a','UTC',false)");
    expect((await db.query("select 1 from push_subscriptions where endpoint like '%/c'")).rows).toHaveLength(0);
  });

  it("finds a league to land on from a notification", async () => {
    const chat = await call<string>(alice, "select public.league_chat($1)", [league]);
    expect(await call(carol, "select public.chat_landing($1)", [chat])).toBe(league);
    await expect(call(dave, "select public.chat_landing($1)", [chat])).rejects.toThrow("invalid_conversation");
    expect(other).toBeTruthy();
  });
});
