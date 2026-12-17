import { and, asc, eq, ilike, ne, sql } from "drizzle-orm";
import { getDb } from "./db";
import { groupChats, groupMembers, telegramUsers } from "./db/schema";

/**
 * The Bot API cannot list everyone in a group, so /all mentions the members
 * the bot has seen: people who sent a message, joined, or are admins.
 */

export interface GroupMember {
  telegramUserId: number;
  telegramUsername?: string | null;
  firstName: string;
  lastName?: string | null;
}

export interface TelegramUserLike {
  id: number;
  is_bot?: boolean;
  username?: string;
  first_name: string;
  last_name?: string;
}

/** Mentions per message, to keep each message short and readable. */
export const MENTIONS_PER_MESSAGE = 25;

export function isGroupChatType(type: string | undefined): boolean {
  return type === "group" || type === "supergroup";
}

export function toGroupMember(user: TelegramUserLike): GroupMember | null {
  if (user.is_bot) return null;
  return {
    telegramUserId: user.id,
    telegramUsername: user.username ?? null,
    firstName: user.first_name,
    lastName: user.last_name ?? null,
  };
}

export async function rememberGroupMembers(
  chatId: number,
  users: TelegramUserLike[],
): Promise<void> {
  const rows = users
    .map(toGroupMember)
    .filter((m): m is GroupMember => m !== null)
    .map((m) => ({
      chatId,
      telegramUserId: m.telegramUserId,
      telegramUsername: m.telegramUsername ?? null,
      firstName: m.firstName,
      lastName: m.lastName ?? null,
    }));
  if (rows.length === 0) return;

  await getDb()
    .insert(groupMembers)
    .values(rows)
    .onConflictDoUpdate({
      target: [groupMembers.chatId, groupMembers.telegramUserId],
      set: {
        telegramUsername: sql`excluded.telegram_username`,
        firstName: sql`excluded.first_name`,
        lastName: sql`excluded.last_name`,
        updatedAt: sql`now()`,
      },
    });
}

export async function forgetGroupMember(
  chatId: number,
  telegramUserId: number,
): Promise<void> {
  await getDb()
    .delete(groupMembers)
    .where(
      and(
        eq(groupMembers.chatId, chatId),
        eq(groupMembers.telegramUserId, telegramUserId),
      ),
    );
}

export async function getGroupMembers(chatId: number): Promise<GroupMember[]> {
  return getDb()
    .select({
      telegramUserId: groupMembers.telegramUserId,
      telegramUsername: groupMembers.telegramUsername,
      firstName: groupMembers.firstName,
      lastName: groupMembers.lastName,
    })
    .from(groupMembers)
    .where(eq(groupMembers.chatId, chatId))
    .orderBy(asc(groupMembers.firstName));
}

/** The parts of a Bot API ChatMember that say whether someone is in the chat. */
export interface ChatMemberLike {
  status: string;
  is_member?: boolean;
  user: TelegramUserLike;
}

export function isInChat(member: ChatMemberLike): boolean {
  if (member.status === "restricted") return member.is_member === true;
  return (
    member.status === "creator" ||
    member.status === "administrator" ||
    member.status === "member"
  );
}

/** How many getChatMember calls run at once. */
const CHAT_MEMBER_LOOKUP_BATCH = 10;

/**
 * Checks users the bot already knows (from telegram_users) against the group
 * and saves the ones who are in it. Users already on the group's list are
 * skipped, so each person costs one Telegram call only until they are found.
 * Returns how many were added.
 */
export async function addKnownUsersInGroup(
  chatId: number,
  knownUserIds: Iterable<number | null | undefined>,
  alreadyListed: Set<number>,
  getChatMember: (userId: number) => Promise<ChatMemberLike>,
): Promise<number> {
  const toCheck = [
    ...new Set(
      [...knownUserIds].filter(
        (id): id is number =>
          typeof id === "number" && id > 0 && !alreadyListed.has(id),
      ),
    ),
  ];

  const found: TelegramUserLike[] = [];
  for (let i = 0; i < toCheck.length; i += CHAT_MEMBER_LOOKUP_BATCH) {
    const results = await Promise.all(
      toCheck.slice(i, i + CHAT_MEMBER_LOOKUP_BATCH).map(async (userId) => {
        try {
          return await getChatMember(userId);
        } catch {
          // Never in this chat, or Telegram doesn't know them: skip.
          return null;
        }
      }),
    );
    for (const member of results) {
      if (member && isInChat(member)) found.push(member.user);
    }
  }

  await rememberGroupMembers(chatId, found);
  return found.filter((u) => !u.is_bot).length;
}

/**
 * Finds someone in telegram_users by shortcode, @username, or numeric
 * Telegram user id. Returns null when nobody matches or the match has no
 * Telegram user id (mentions need one).
 */
export async function findKnownTelegramUser(
  query: string,
): Promise<GroupMember | null> {
  const q = query.trim();
  if (!q) return null;

  const where = /^\d+$/.test(q)
    ? eq(telegramUsers.telegramUserId, Number(q))
    : q.startsWith("@")
      ? ilike(telegramUsers.telegramUsername, escapeLike(q.slice(1)))
      : ilike(telegramUsers.shortcode, escapeLike(q));

  const [row] = await getDb()
    .select({
      telegramUserId: telegramUsers.telegramUserId,
      telegramUsername: telegramUsers.telegramUsername,
      firstName: telegramUsers.firstName,
      lastName: telegramUsers.lastName,
    })
    .from(telegramUsers)
    .where(where)
    .limit(1);

  if (!row || row.telegramUserId === null) return null;
  return { ...row, telegramUserId: row.telegramUserId };
}

// ── Group codes ────────────────────────────────────────────────────────────
// The owner names a group once (inside it), then manages its /all list from a
// private chat with the bot by that code.

export interface GroupChat {
  code: string;
  chatId: number;
  title: string | null;
}

/** Lowercased code, or null when it isn't 1–32 of a-z, 0-9, "_" or "-". */
export function normalizeGroupCode(raw: string): string | null {
  const code = raw.trim().toLowerCase();
  return /^[a-z0-9][a-z0-9_-]{0,31}$/.test(code) ? code : null;
}

export type SetGroupCodeArgs =
  | { ok: true; chatId: number; code: string }
  | { ok: false; error: "usage" | "chat_id" | "code" };

/**
 * Reads "<chat_id> <code>" (either order) for /setgroupcode in DM.
 * Group chat ids are negative: -100… for supergroups, -… for basic groups.
 */
export function parseSetGroupCodeArgs(args: string[]): SetGroupCodeArgs {
  if (args.length !== 2) return { ok: false, error: "usage" };
  const idIndex = args.findIndex((a) => /^-?\d+$/.test(a));
  if (idIndex === -1) return { ok: false, error: "usage" };

  const rawId = args[idIndex];
  const chatId = Number(rawId);
  if (!rawId.startsWith("-") || !Number.isSafeInteger(chatId)) {
    return { ok: false, error: "chat_id" };
  }
  const code = normalizeGroupCode(args[1 - idIndex]);
  if (!code) return { ok: false, error: "code" };
  return { ok: true, chatId, code };
}

export class GroupCodeTakenError extends Error {
  constructor(code: string) {
    super(`Group code "${code}" is already used by another group`);
  }
}

/**
 * Gives a group its code. A group has one code: setting a new one replaces
 * the old. Throws GroupCodeTakenError when another group has the code.
 */
export async function setGroupCode(
  code: string,
  chatId: number,
  title: string | null,
): Promise<void> {
  const db = getDb();
  const [other] = await db
    .select({ chatId: groupChats.chatId })
    .from(groupChats)
    .where(and(eq(groupChats.code, code), ne(groupChats.chatId, chatId)))
    .limit(1);
  if (other) throw new GroupCodeTakenError(code);

  await db
    .insert(groupChats)
    .values({ code, chatId, title })
    .onConflictDoUpdate({
      target: groupChats.chatId,
      set: { code, title, updatedAt: sql`now()` },
    });
}

export async function getGroupByCode(code: string): Promise<GroupChat | null> {
  const normalized = normalizeGroupCode(code);
  if (!normalized) return null;
  const [row] = await getDb()
    .select({ code: groupChats.code, chatId: groupChats.chatId, title: groupChats.title })
    .from(groupChats)
    .where(eq(groupChats.code, normalized))
    .limit(1);
  return row ?? null;
}

export async function getGroupByChatId(chatId: number): Promise<GroupChat | null> {
  const [row] = await getDb()
    .select({ code: groupChats.code, chatId: groupChats.chatId, title: groupChats.title })
    .from(groupChats)
    .where(eq(groupChats.chatId, chatId))
    .limit(1);
  return row ?? null;
}

export async function listGroups(): Promise<GroupChat[]> {
  return getDb()
    .select({ code: groupChats.code, chatId: groupChats.chatId, title: groupChats.title })
    .from(groupChats)
    .orderBy(asc(groupChats.code));
}

/** Removes a code. The group's /all list is kept. Returns false if unknown. */
export async function deleteGroupCode(code: string): Promise<boolean> {
  const normalized = normalizeGroupCode(code);
  if (!normalized) return false;
  const rows = await getDb()
    .delete(groupChats)
    .where(eq(groupChats.code, normalized))
    .returning({ code: groupChats.code });
  return rows.length > 0;
}

export function formatGroupList(groups: GroupChat[]): string {
  if (groups.length === 0) {
    return "No group codes yet. In a group, send /setgroupcode <code>.";
  }
  const lines = groups.map(
    (g) => `• <code>${escapeHtml(g.code)}</code> — ${escapeHtml(g.title ?? String(g.chatId))}`,
  );
  return `🏷 Group codes (${groups.length}):\n\n${lines.join("\n")}`;
}

/** Usernames often contain "_", which LIKE would treat as a wildcard. */
function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`);
}

export function formatMemberList(members: GroupMember[]): string {
  if (members.length === 0) return "Nobody on this group's /all list yet.";
  const lines = members.map((m, i) => {
    const name = [m.firstName, m.lastName].filter(Boolean).join(" ");
    const handle = m.telegramUsername ? ` @${m.telegramUsername}` : "";
    return `${i + 1}. ${escapeHtml(name)}${escapeHtml(handle)} <code>${m.telegramUserId}</code>`;
  });
  return `👥 On this group's /all list (${members.length}):\n\n${lines.join("\n")}`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** A mention that notifies the user even when they have no username. */
export function formatMention(member: GroupMember): string {
  const name =
    [member.firstName, member.lastName].filter(Boolean).join(" ").trim() ||
    member.telegramUsername ||
    "member";
  return `<a href="tg://user?id=${member.telegramUserId}">${escapeHtml(name)}</a>`;
}

/**
 * HTML messages that mention every member except `excludeUserId` (the caller).
 * The first message carries the caller's note, if any. Empty when nobody is
 * left to mention.
 */
export function buildMentionAllMessages(
  members: GroupMember[],
  options: { excludeUserId?: number; note?: string } = {},
): string[] {
  const seen = new Set<number>();
  const targets = members.filter((m) => {
    if (m.telegramUserId === options.excludeUserId) return false;
    if (seen.has(m.telegramUserId)) return false;
    seen.add(m.telegramUserId);
    return true;
  });
  if (targets.length === 0) return [];

  const note = options.note?.trim();
  const messages: string[] = [];
  for (let i = 0; i < targets.length; i += MENTIONS_PER_MESSAGE) {
    const mentions = targets
      .slice(i, i + MENTIONS_PER_MESSAGE)
      .map(formatMention)
      .join(" ");
    const header = i === 0 ? (note ? `📢 ${escapeHtml(note)}` : "📢 Hey everyone!") : null;
    messages.push(header ? `${header}\n\n${mentions}` : mentions);
  }
  return messages;
}
