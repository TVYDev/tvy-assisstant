import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockSelectRows } = vi.hoisted(() => ({
  mockSelectRows: vi.fn<() => unknown[]>(() => []),
}));

const { mockInsert, mockValues, mockOnConflict, mockDelete, mockWhere } =
  vi.hoisted(() => {
    const mockOnConflict = vi.fn().mockResolvedValue(undefined);
    const mockValues = vi.fn(() => ({ onConflictDoUpdate: mockOnConflict }));
    const mockInsert = vi.fn(() => ({ values: mockValues }));
    const mockWhere = vi.fn().mockResolvedValue(undefined);
    const mockDelete = vi.fn(() => ({ where: mockWhere }));
    return { mockInsert, mockValues, mockOnConflict, mockDelete, mockWhere };
  });

vi.mock("../db", () => ({
  getDb: () => ({
    insert: mockInsert,
    delete: mockDelete,
    select: () => ({
      from: () => ({
        where: () => ({ limit: async () => mockSelectRows() }),
      }),
    }),
  }),
}));

import {
  MENTIONS_PER_MESSAGE,
  GroupCodeTakenError,
  addKnownUsersInGroup,
  findKnownTelegramUser,
  formatGroupList,
  normalizeGroupCode,
  parseSetGroupCodeArgs,
  setGroupCode,
  formatMemberList,
  isInChat,
  buildMentionAllMessages,
  forgetGroupMember,
  formatMention,
  isGroupChatType,
  rememberGroupMembers,
  toGroupMember,
  type GroupMember,
} from "../group-members";

beforeEach(() => {
  vi.clearAllMocks();
});

function member(id: number, firstName = `User${id}`): GroupMember {
  return { telegramUserId: id, firstName };
}

describe("isGroupChatType", () => {
  it("accepts groups and supergroups only", () => {
    expect(isGroupChatType("group")).toBe(true);
    expect(isGroupChatType("supergroup")).toBe(true);
    expect(isGroupChatType("private")).toBe(false);
    expect(isGroupChatType("channel")).toBe(false);
    expect(isGroupChatType(undefined)).toBe(false);
  });
});

describe("toGroupMember", () => {
  it("skips bots", () => {
    expect(toGroupMember({ id: 1, is_bot: true, first_name: "Bot" })).toBeNull();
  });

  it("maps a user", () => {
    expect(
      toGroupMember({ id: 2, first_name: "Ann", last_name: "Lee", username: "ann" }),
    ).toEqual({
      telegramUserId: 2,
      telegramUsername: "ann",
      firstName: "Ann",
      lastName: "Lee",
    });
  });
});

describe("formatMention", () => {
  it("links by user id and escapes the name", () => {
    expect(formatMention({ telegramUserId: 7, firstName: "A<b>", lastName: "&C" })).toBe(
      '<a href="tg://user?id=7">A&lt;b&gt; &amp;C</a>',
    );
  });
});

describe("buildMentionAllMessages", () => {
  it("returns nothing when only the caller is known", () => {
    expect(buildMentionAllMessages([member(1)], { excludeUserId: 1 })).toEqual([]);
  });

  it("leaves out the caller and duplicates, and puts the note first", () => {
    const [text, ...rest] = buildMentionAllMessages(
      [member(1), member(2), member(2), member(3)],
      { excludeUserId: 1, note: "  dinner <now>  " },
    );
    expect(rest).toEqual([]);
    expect(text.startsWith("📢 dinner &lt;now&gt;\n\n")).toBe(true);
    expect(text).not.toContain("id=1\"");
    expect(text.match(/tg:\/\/user\?id=2"/g)).toHaveLength(1);
    expect(text).toContain("tg://user?id=3");
  });

  it("splits long member lists across messages", () => {
    const members = Array.from({ length: MENTIONS_PER_MESSAGE + 3 }, (_, i) => member(i + 1));
    const messages = buildMentionAllMessages(members);
    expect(messages).toHaveLength(2);
    expect(messages[0].startsWith("📢 Hey everyone!")).toBe(true);
    expect(messages[1].match(/tg:\/\/user/g)).toHaveLength(3);
  });
});

describe("rememberGroupMembers / forgetGroupMember", () => {
  it("upserts non-bot users for the chat", async () => {
    await rememberGroupMembers(-100, [
      { id: 1, first_name: "Ann", username: "ann" },
      { id: 2, is_bot: true, first_name: "Bot" },
    ]);
    expect(mockValues).toHaveBeenCalledWith([
      {
        chatId: -100,
        telegramUserId: 1,
        telegramUsername: "ann",
        firstName: "Ann",
        lastName: null,
      },
    ]);
    expect(mockOnConflict).toHaveBeenCalledOnce();
  });

  it("skips the write when only bots were seen", async () => {
    await rememberGroupMembers(-100, [{ id: 2, is_bot: true, first_name: "Bot" }]);
    expect(mockInsert).not.toHaveBeenCalled();
  });

  it("deletes a member who left", async () => {
    await forgetGroupMember(-100, 5);
    expect(mockDelete).toHaveBeenCalledOnce();
    expect(mockWhere).toHaveBeenCalledOnce();
  });
});

describe("isInChat", () => {
  const user = { id: 1, first_name: "Ann" };
  it("counts members, admins, the creator and restricted members still in the chat", () => {
    expect(isInChat({ status: "member", user })).toBe(true);
    expect(isInChat({ status: "administrator", user })).toBe(true);
    expect(isInChat({ status: "creator", user })).toBe(true);
    expect(isInChat({ status: "restricted", is_member: true, user })).toBe(true);
  });

  it("does not count people who left, were kicked, or are restricted outside", () => {
    expect(isInChat({ status: "left", user })).toBe(false);
    expect(isInChat({ status: "kicked", user })).toBe(false);
    expect(isInChat({ status: "restricted", is_member: false, user })).toBe(false);
  });
});

describe("addKnownUsersInGroup", () => {
  it("checks only unlisted known users and saves those in the group", async () => {
    const getChatMember = vi.fn(async (userId: number) => {
      if (userId === 3) throw new Error("Bad Request: user not found");
      return {
        status: userId === 2 ? "member" : "left",
        user: { id: userId, first_name: `U${userId}` },
      };
    });

    const added = await addKnownUsersInGroup(
      -100,
      [1, 2, 2, 3, 4, null, undefined],
      new Set([1]),
      getChatMember,
    );

    expect(added).toBe(1);
    expect(getChatMember.mock.calls.map((c) => c[0])).toEqual([2, 3, 4]);
    expect(mockValues).toHaveBeenCalledWith([
      {
        chatId: -100,
        telegramUserId: 2,
        telegramUsername: null,
        firstName: "U2",
        lastName: null,
      },
    ]);
  });

  it("makes no calls when everyone is already listed", async () => {
    const getChatMember = vi.fn();
    await expect(
      addKnownUsersInGroup(-100, [1], new Set([1]), getChatMember),
    ).resolves.toBe(0);
    expect(getChatMember).not.toHaveBeenCalled();
    expect(mockInsert).not.toHaveBeenCalled();
  });
});

describe("findKnownTelegramUser", () => {
  it("returns the matching user", async () => {
    mockSelectRows.mockReturnValueOnce([
      { telegramUserId: 9, telegramUsername: "ann", firstName: "Ann", lastName: null },
    ]);
    await expect(findKnownTelegramUser("@ann")).resolves.toEqual({
      telegramUserId: 9,
      telegramUsername: "ann",
      firstName: "Ann",
      lastName: null,
    });
  });

  it("returns null when the match has no Telegram user id", async () => {
    mockSelectRows.mockReturnValueOnce([
      { telegramUserId: null, telegramUsername: null, firstName: "Old", lastName: null },
    ]);
    await expect(findKnownTelegramUser("OLD")).resolves.toBeNull();
  });

  it("returns null for no match or an empty query", async () => {
    mockSelectRows.mockReturnValueOnce([]);
    await expect(findKnownTelegramUser("123")).resolves.toBeNull();
    await expect(findKnownTelegramUser("  ")).resolves.toBeNull();
  });
});

describe("formatMemberList", () => {
  it("says when the list is empty", () => {
    expect(formatMemberList([])).toContain("Nobody");
  });

  it("numbers members with name, username and id", () => {
    const text = formatMemberList([
      { telegramUserId: 1, firstName: "Ann", lastName: "Lee", telegramUsername: "ann" },
      { telegramUserId: 2, firstName: "<Bo>" },
    ]);
    expect(text).toContain("(2)");
    expect(text).toContain("1. Ann Lee @ann <code>1</code>");
    expect(text).toContain("2. &lt;Bo&gt; <code>2</code>");
  });
});

describe("normalizeGroupCode", () => {
  it("lowercases valid codes", () => {
    expect(normalizeGroupCode(" Family ")).toBe("family");
    expect(normalizeGroupCode("yt_group-2")).toBe("yt_group-2");
  });

  it("rejects empty, spaced, symbol-led or too-long codes", () => {
    expect(normalizeGroupCode("")).toBeNull();
    expect(normalizeGroupCode("my group")).toBeNull();
    expect(normalizeGroupCode("-x")).toBeNull();
    expect(normalizeGroupCode("a".repeat(33))).toBeNull();
  });
});

describe("setGroupCode", () => {
  it("saves the code for the group", async () => {
    mockSelectRows.mockReturnValueOnce([]);
    await setGroupCode("family", -100, "Family");
    expect(mockValues).toHaveBeenCalledWith({ code: "family", chatId: -100, title: "Family" });
    expect(mockOnConflict).toHaveBeenCalledOnce();
  });

  it("refuses a code another group already has", async () => {
    mockSelectRows.mockReturnValueOnce([{ chatId: -200 }]);
    await expect(setGroupCode("family", -100, "Family")).rejects.toBeInstanceOf(
      GroupCodeTakenError,
    );
    expect(mockInsert).not.toHaveBeenCalled();
  });
});

describe("formatGroupList", () => {
  it("explains how to add a code when there are none", () => {
    expect(formatGroupList([])).toContain("/setgroupcode");
  });

  it("lists codes with titles, falling back to the chat id", () => {
    const text = formatGroupList([
      { code: "family", chatId: -100, title: "Family <3" },
      { code: "yt", chatId: -200, title: null },
    ]);
    expect(text).toContain("<code>family</code> — Family &lt;3");
    expect(text).toContain("<code>yt</code> — -200");
  });
});

describe("parseSetGroupCodeArgs", () => {
  it("reads chat id and code in either order", () => {
    expect(parseSetGroupCodeArgs(["-1001234567890", "Family"])).toEqual({
      ok: true,
      chatId: -1001234567890,
      code: "family",
    });
    expect(parseSetGroupCodeArgs(["family", "-4567"])).toEqual({
      ok: true,
      chatId: -4567,
      code: "family",
    });
  });

  it("needs exactly a chat id and a code", () => {
    expect(parseSetGroupCodeArgs([])).toEqual({ ok: false, error: "usage" });
    expect(parseSetGroupCodeArgs(["family"])).toEqual({ ok: false, error: "usage" });
    expect(parseSetGroupCodeArgs(["family", "friends"])).toEqual({ ok: false, error: "usage" });
  });

  it("rejects a positive id, which can't be a group", () => {
    expect(parseSetGroupCodeArgs(["1234567890", "family"])).toEqual({
      ok: false,
      error: "chat_id",
    });
  });

  it("rejects a bad code", () => {
    expect(parseSetGroupCodeArgs(["-100", "my*group"])).toEqual({ ok: false, error: "code" });
  });
});
