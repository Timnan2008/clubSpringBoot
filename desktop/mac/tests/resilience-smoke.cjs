const { _electron: electron } = require("playwright-core");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const qa = path.join(root, "qa", "resilience");
const profile = path.join(root, ".local", "resilience-qa-profile");
fs.mkdirSync(qa, { recursive: true });
fs.mkdirSync(profile, { recursive: true });

const ME = { id: 7, name: "测试同学", nameEn: "Tester", role: "student" };
const CLUBS = [1, 2, 3].map((id) => ({
  id,
  clubName: `示例社团 ${id}`,
  clubClass: "service",
  sortDescription: "断网时也要留在原页",
}));

(async () => {
  const app = await electron.launch({
    executablePath: require("electron"),
    args: [root],
    env: {
      ...process.env,
      CLUB_QA: "1",
      CLUB_QA_PLATFORM: "win32",
      CLUB_DESKTOP_USER_DATA: profile,
    },
  });
  const errors = [];
  try {
    const page = await app.firstWindow();
    page.on("pageerror", (error) => errors.push(error.message));
    // 本地后端可关闭：用可控失败的 IPC 夹具模拟断网/恢复
    await app.evaluate(({ ipcMain }, fixtures) => {
      const ok = (data) => ({ ok: true, data });
      const { me, clubs } = fixtures;
      global.__qaReads = {};
      global.__qaFail = {};
      ipcMain.removeHandler("club:read");
      ipcMain.removeHandler("club:write");
      ipcMain.handle("club:read", (_e, key) => {
        global.__qaReads[key] = (global.__qaReads[key] || 0) + 1;
        if (global.__qaFail && global.__qaFail[key])
          return { ok: false, message: "网络异常，请稍后重试" };
        switch (key) {
          case "me":
            return ok({ account: me });
          case "clubs":
            return ok(clubs);
          case "announcements":
            return ok([{ id: 1, title: "断网测试公告" }]);
          case "calendar":
            return ok({ events: [] });
          case "inbox":
            return ok([
              {
                account: { id: 9, name: "林同学", nameEn: "Lin" },
                preview: "你好",
                unread: 0,
              },
            ]);
          case "notifications":
            return ok({ items: [], unread: 0 });
          case "conversation":
            return ok({
              messagingAllowed: true,
              messages: [
                {
                  id: 1,
                  sender: 9,
                  recipient: me.id,
                  text: "早上好，这条消息断网后也应该还在",
                  createdAt: "2026-03-05T09:00:00",
                  read: true,
                },
              ],
            });
          default:
            return ok([]);
        }
      });
      ipcMain.handle("club:write", () => ok({}));
    }, { me: ME, clubs: CLUBS });
    await page.reload();
    await page.locator(".club-card").first().waitFor({ timeout: 60000 });

    // 1. 断网：社团列表刷新失败，页面不跳转、已加载的卡片还在
    await page.locator('.nav-item[aria-label="发现社团"]').click();
    await page.locator(".catalog-grid .club-card").first().waitFor();
    const cardsBefore = await page.locator(".catalog-grid .club-card").count();
    assert.equal(cardsBefore, CLUBS.length);
    await page.getByLabel("按社团名称筛选").fill("示例");
    await app.evaluate(() => {
      global.__qaFail = { clubs: true };
    });
    await page.getByRole("button", { name: "刷新数据" }).first().click();
    const sectionError = page.locator(".section-error");
    await sectionError.waitFor();
    assert.match(await sectionError.innerText(), /社团列表更新失败/);
    assert.equal(await page.locator(".catalog-grid .club-card").count(), cardsBefore);
    assert.equal(await page.getByLabel("按社团名称筛选").inputValue(), "示例");
    await page.screenshot({ path: path.join(qa, "offline-discover.png"), scale: "css" });

    // 2. 联网后只重试失败的社团列表，公告/账号等区块不跟着重发
    const beforeRetry = await app.evaluate(() => ({ ...global.__qaReads }));
    await app.evaluate(() => {
      global.__qaFail = {};
    });
    await sectionError.getByRole("button", { name: "重试" }).click();
    await sectionError.waitFor({ state: "hidden" });
    const afterRetry = await app.evaluate(() => ({ ...global.__qaReads }));
    assert.equal(afterRetry.clubs - beforeRetry.clubs, 1, "只重试社团列表一次");
    assert.equal(afterRetry.announcements - beforeRetry.announcements, 0, "公告不重复请求");
    assert.equal(afterRetry.me - beforeRetry.me, 0, "账号状态不重复请求");
    await page.screenshot({ path: path.join(qa, "recovered-discover.png"), scale: "css" });

    // 3. 私信：刷新失败时历史消息和正在编辑的草稿都保留，重试成功草稿仍在
    await page.locator('.nav-item[aria-label="站内私信"]').click();
    await page.locator(".conversation").first().click();
    await page.locator(".chat-history .message-line").first().waitFor();
    const bubblesBefore = await page.locator(".chat-history .message-line").count();
    const draft = "这段文字断网也不能丢";
    await page.locator(".chat-compose textarea").fill(draft);
    await app.evaluate(() => {
      global.__qaFail = { conversation: true };
    });
    await page.getByRole("button", { name: "刷新会话" }).click();
    const chatError = page.locator(".chat-history .inline-error");
    await chatError.waitFor();
    assert.equal(await page.locator(".chat-history .message-line").count(), bubblesBefore);
    assert.equal(await page.locator(".chat-compose textarea").inputValue(), draft);
    await page.screenshot({ path: path.join(qa, "offline-messages.png"), scale: "css" });

    await app.evaluate(() => {
      global.__qaFail = {};
    });
    await chatError.getByRole("button", { name: "重试" }).click();
    await chatError.waitFor({ state: "hidden" });
    assert.equal(await page.locator(".chat-compose textarea").inputValue(), draft);
    assert.equal(await page.locator(".chat-history .message-line").count(), bubblesBefore);
    await page.screenshot({ path: path.join(qa, "recovered-messages.png"), scale: "css" });

    assert.deepEqual(errors, []);
    console.log("PASS: 断网时留在原页、按区重试，只重试失败区域，已加载内容与草稿保留。");
  } finally {
    await app.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
