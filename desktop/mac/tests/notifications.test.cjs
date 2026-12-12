const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const source = path.resolve(__dirname, "..", "src");
const read = (name) => fs.readFileSync(path.join(source, name), "utf8");

test("the toolbar bell opens the notifications tab directly", () => {
  const components = read("components.jsx");
  assert.match(components, /aria-label="查看通知"/);
  assert.match(components, /onClick=\{\(\) => ui\.openNotifications\(\)\}/);
  assert.doesNotMatch(components, /navigate\("messages"\)/);

  const main = read("main.jsx");
  const openNotifications = main.slice(
    main.indexOf("const openNotifications"),
    main.indexOf("const openConversation"),
  );
  assert.match(openNotifications, /setMessagesTab\("notifications"\)/);
  assert.match(openNotifications, /setPage\("messages"\)/);
  // 侧栏进私信仍然回到聊天页签
  assert.match(main, /if \(p === "messages"\) setMessagesTab\("chat"\)/);
});

test("the messages page takes its tab and peer from the shell so links can target them", () => {
  const social = read("SocialPages.jsx");
  assert.match(social, /tab = ui\.messagesTab \|\| "chat"/);
  assert.match(social, /setTab = ui\.setMessagesTab/);
  assert.match(social, /peer = ui\.messagesPeer/);
  assert.match(social, /setPeer = ui\.setMessagesPeer/);

  const main = read("main.jsx");
  const openConversation = main.slice(
    main.indexOf("const openConversation"),
    main.indexOf("const openNotification = (item)"),
  );
  assert.match(openConversation, /setMessagesPeer\(account\)/);
  assert.match(openConversation, /setMessagesTab\("chat"\)/);
  assert.match(openConversation, /setPage\("messages"\)/);
  assert.match(main, /const route = notificationRoute\(item\)/);
  assert.match(main, /if \(route\.peer\) openConversation\(route\.peer\)/);
});

test("only notifications with a destination are clickable", () => {
  const social = read("SocialPages.jsx");
  assert.match(social, /const linked = Boolean\(notificationRoute\(n\)\)/);
  assert.match(social, /role=\{linked \? "button" : undefined\}/);
  assert.match(social, /onClick=\{linked \? \(\) => open\(n\) : undefined\}/);
  assert.match(social, /event\.stopPropagation\(\);\s*\n\s*markRead\(n\);/);
  assert.match(social, /ui\.openNotification\(n\)/);
});
