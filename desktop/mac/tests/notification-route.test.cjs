const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const test = require("node:test");

const moduleURL = pathToFileURL(path.resolve(__dirname, "../src/notification-route.mjs")).href;

test("notifications point at the content they belong to", async () => {
  const { notificationRoute } = await import(moduleURL);
  const peer = { id: "a".repeat(64), name: "校园伙伴" };

  assert.deepEqual(notificationRoute({ type: "message", actor: peer }), {
    page: "messages",
    peer,
  });
  // 没有 actor 的私信通知仍然去私信页，只是不指定会话
  assert.deepEqual(notificationRoute({ type: "message" }), { page: "messages" });
  assert.deepEqual(notificationRoute({ type: "mention" }), { page: "wall" });
  assert.deepEqual(notificationRoute({ type: "reply" }), { page: "wall" });
  assert.deepEqual(notificationRoute({ type: "join_request" }), { page: "workspace" });
  assert.deepEqual(notificationRoute({ type: "join_approved" }), { page: "mine" });
  assert.deepEqual(notificationRoute({ type: "join_declined" }), { page: "mine" });

  // 旧通知只有 url 时按路径兜底
  assert.deepEqual(notificationRoute({ url: "/page/my-clubs" }), { page: "mine" });
  assert.deepEqual(notificationRoute({ url: "/page/club/workspace?tab=recruitment" }), {
    page: "workspace",
  });
  assert.deepEqual(notificationRoute({ url: "/page/wall?post=abc" }), { page: "wall" });
  assert.deepEqual(notificationRoute({ url: "/page/messages?with=" + peer.id, actor: peer }), {
    page: "messages",
    peer,
  });

  // 没有对应内容的通知不可点
  for (const item of [{ type: "warden", title: "系统提醒" }, { url: "https://attacker.test" }, null])
    assert.equal(notificationRoute(item), null);
});
