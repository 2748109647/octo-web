import { describe, expect, it, vi } from "vitest";

vi.mock("wukongimjssdk", () => ({
  ChannelTypePerson: 1,
}));

import {
  matchLocalContacts,
  mergeLocalContactMatches,
} from "../localContactMatches";

const contact = (uid: string, name: string, remark = "") =>
  ({ uid, name, remark } as any);

describe("matchLocalContacts", () => {
  const contacts = [
    contact("u1", "王海龙"),
    contact("u2", "李雷", "老李"),
    contact("u3", "Alice"),
    contact("self", "我自己"),
  ];

  it("matches a Chinese name substring", () => {
    expect(matchLocalContacts("海龙", contacts, "self")).toEqual([
      expect.objectContaining({ channel_id: "u1", channel_name: "王海龙" }),
    ]);
  });

  it("matches the full pinyin of a Chinese name", () => {
    expect(matchLocalContacts("wanghailong", contacts, "self")).toEqual([
      expect.objectContaining({ channel_id: "u1" }),
    ]);
  });

  it("matches pinyin initials", () => {
    expect(matchLocalContacts("whl", contacts, "self")).toEqual([
      expect.objectContaining({ channel_id: "u1" }),
    ]);
  });

  it("matches a partial full-pinyin query that starts mid-name", () => {
    expect(matchLocalContacts("hailong", contacts, "self")).toEqual([
      expect.objectContaining({ channel_id: "u1" }),
    ]);
  });

  it("matches a remark by text and by pinyin", () => {
    expect(matchLocalContacts("老李", contacts, "self")).toEqual([
      expect.objectContaining({ channel_id: "u2", channel_name: "老李" }),
    ]);
    expect(matchLocalContacts("laoli", contacts, "self")).toEqual([
      expect.objectContaining({ channel_id: "u2" }),
    ]);
  });

  it("keeps latin-name matching case-insensitive", () => {
    expect(matchLocalContacts("ali", contacts, "self")).toEqual([
      expect.objectContaining({ channel_id: "u3" }),
    ]);
  });

  it("never returns the current user", () => {
    expect(matchLocalContacts("我自己", contacts, "self")).toEqual([]);
  });

  it("returns nothing for a blank keyword or an empty contacts list", () => {
    expect(matchLocalContacts("   ", contacts, "self")).toEqual([]);
    expect(matchLocalContacts("whl", undefined, "self")).toEqual([]);
    expect(matchLocalContacts("whl", [], "self")).toEqual([]);
  });

  it("de-duplicates the same uid inside the contacts list", () => {
    const duplicated = [contact("u1", "王海龙"), contact("u1", "王海龙")];
    expect(matchLocalContacts("whl", duplicated, "self")).toHaveLength(1);
  });
});

describe("mergeLocalContactMatches", () => {
  it("appends local matches to the server result", () => {
    const serverFriends = [{ channel_id: "server-1", channel_name: "Bob" }];
    const merged = mergeLocalContactMatches(
      serverFriends,
      "whl",
      [contact("u1", "王海龙")],
      "self"
    );

    expect(merged).toEqual([
      serverFriends[0],
      expect.objectContaining({ channel_id: "u1" }),
    ]);
  });

  it("keeps the server entry when the same uid is also local", () => {
    const serverFriends = [{ channel_id: "u1", channel_name: "王海龙" }];
    const merged = mergeLocalContactMatches(
      serverFriends,
      "whl",
      [contact("u1", "王海龙")],
      "self"
    );

    expect(merged).toBe(serverFriends);
    expect(merged).toHaveLength(1);
  });

  it("returns the original reference when nothing local matches", () => {
    const serverFriends = [{ channel_id: "server-1" }];
    expect(
      mergeLocalContactMatches(serverFriends, "zzz", [contact("u1", "王海龙")], "self")
    ).toBe(serverFriends);
  });
});
