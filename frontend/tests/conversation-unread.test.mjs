import { test } from "node:test";
import assert from "node:assert/strict";
import { readCursor, applyReadCursor, unreadFrom } from "../conversation-unread.mjs";

const me = "me";
const conversation = [
  { id: "m1", sender: "peer", recipient: "me", read: true },
  { id: "m2", sender: "me", recipient: "peer", read: true },
  { id: "m3", sender: "peer", recipient: "me", read: false },
  // 打开会话之后才到达：不在这次已读游标里
  { id: "m4", sender: "peer", recipient: "me", read: false },
];

test("only incoming messages count as my unread", () => {
  assert.equal(unreadFrom(conversation, me), 2);
  assert.equal(unreadFrom([{ id: "own", sender: "me", recipient: "peer", read: false }], me), 0);
  assert.equal(unreadFrom([], me), 0);
});

test("read cursor points at the newest incoming message and ignores my own", () => {
  assert.equal(readCursor(conversation, me), "m4");
  assert.equal(readCursor([{ id: "own", sender: "me", recipient: "peer" }], me), "");
  assert.equal(readCursor([], me), "");
});

test("opening a conversation clears only what was on screen, not later arrivals", () => {
  const cleared = applyReadCursor(conversation, me, "m3");
  assert.deepEqual(
    cleared.map((m) => m.read),
    [true, true, true, false],
  );
  assert.equal(unreadFrom(cleared, me), 1);
  // 游标到最新一条时清零，且不改动自己发出的消息
  const all = applyReadCursor(conversation, me, "m4");
  assert.equal(unreadFrom(all, me), 0);
  assert.equal(all[1].read, true);
  // 未知游标不会被当成「全部已读」
  assert.equal(unreadFrom(applyReadCursor(conversation, me, "missing"), me), 2);
  assert.equal(unreadFrom(applyReadCursor(conversation, me, ""), me), 2);
});
