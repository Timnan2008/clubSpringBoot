const { _electron: electron } = require("playwright-core");
const assert = require("node:assert/strict");
const path = require("node:path");

// 作品视频小窗检查：独立窗口、保持画面比例、主窗口可继续操作、关闭后播放器销毁。
(async () => {
  const app = await electron.launch({
    args: [process.env.CLUB_APP_ROOT || path.join(__dirname, "..")],
    env: { ...process.env, CLUB_QA: "1" },
  });
  let player;
  const playerErrors = [];
  app.on("window", (window) => {
    window.on("pageerror", (error) => playerErrors.push(error.message));
    window.on("console", (message) => {
      if (message.type() === "error") playerErrors.push(message.text());
    });
  });
  try {
    const page = await app.firstWindow();
    await page.waitForFunction(() => Boolean(window.clubDesktop?.openVideo), null, {
      timeout: 60000,
    });
    const origin = await page.evaluate(async () => {
      const info = await window.clubDesktop.info();
      return info.baseURL || "https://qpwflhsclub.com";
    });

    // 用真实社团作品验证播放与比例；没有带视频的社团时退回固定示例地址。
    const video = await page.evaluate(async (base) => {
      for (let id = 1; id <= 20; id += 1) {
        const detail = await window.clubDesktop.read("club", { id });
        if (!detail.ok || !detail.data?.video) continue;
        try {
          return {
            src: new URL(detail.data.video, base).href,
            name: detail.data.clubName || "社团作品",
          };
        } catch {}
      }
      return null;
    }, origin);

    const blocked = await page.evaluate(() =>
      window.clubDesktop.openVideo({ src: "https://attacker.test/video.mp4", title: "站外视频" }),
    );
    assert.equal(blocked.ok, false);

    const source = video?.src || origin + "/media/notice/video-01.mp4";
    const opened = await page.evaluate(
      ({ src, title }) => window.clubDesktop.openVideo({ src, title }),
      { src: source, title: `${video?.name || "社团"} · 作品视频` },
    );
    assert.equal(opened.ok, true);

    for (let i = 0; i < 80 && !player; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 200));
      player = app.windows().find((window) => window.url().endsWith("/player.html"));
    }
    assert.ok(player, "作品播放小窗没有打开");
    await player.locator(".player").waitFor({ timeout: 15000 });
    // 真实作品会开始播放；元数据到达后窗口锁到画面比例。
    await player.waitForFunction(
      () => {
        const el = document.querySelector("video");
        return Boolean(el && el.readyState >= 2 && !el.paused);
      },
      null,
      { timeout: 30000 },
    );
    await player.waitForTimeout(600);

    const windowInfo = await app.evaluate(({ BrowserWindow }) => {
      const windows = BrowserWindow.getAllWindows();
      const win = windows.find((item) => item.webContents.getURL().endsWith("/player.html"));
      return win ? { size: win.getContentSize(), title: win.getTitle(), count: windows.length } : null;
    });
    assert.ok(windowInfo);
    assert.equal(windowInfo.count, 2);
    assert.match(windowInfo.title, /作品播放/);
    const ratio = windowInfo.size[0] / windowInfo.size[1];
    const media = await player.evaluate(() => {
      const el = document.querySelector("video");
      return {
        width: el.videoWidth,
        height: el.videoHeight,
        paused: el.paused,
        muted: el.muted,
        time: el.currentTime,
      };
    });
    assert.ok(media.width > 0 && media.height > 0, "小窗没有加载视频画面");
    assert.ok(
      Math.abs(ratio - media.width / media.height) < 0.03,
      `窗口比例 ${ratio} 与画面 ${media.width}x${media.height} 不一致`,
    );
    assert.equal(media.paused, false, "小窗没有开始播放");
    assert.equal(media.muted, false, "小窗声音被静音");
    assert.ok(media.time > 0, "播放时间没有前进");
    assert.equal(await player.evaluate(() => typeof window.require), "undefined");
    assert.deepEqual(await player.evaluate(() => Object.keys(window.clubPlayer).sort()), [
      "close",
      "minimize",
      "onSource",
      "ready",
      "setRatio",
    ]);

    // 小窗播放时主窗口仍能切换页面。
    await page.getByRole("button", { name: "设置", exact: true }).click();
    await page.locator(".page-settings").waitFor();
    assert.deepEqual(
      playerErrors.filter((text) => !/Failed to load resource|net::ERR|MediaError/i.test(text)),
      [],
    );

    // 再点另一个作品时复用同一个窗口，不叠加播放器。
    await page.evaluate(
      (src) => window.clubDesktop.openVideo({ src, title: "第二个作品" }),
      source,
    );
    await player.waitForFunction(() => document.title.includes("第二个作品"), null, {
      timeout: 10000,
    });
    assert.equal(
      await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length),
      2,
    );

    // 关闭小窗即销毁播放器，声音随之停止；主窗口保留。
    // 点击后面板立即销毁，Playwright 的点击回执可能因目标关闭而报错。
    await player
      .getByRole("button", { name: "关闭小窗并停止播放" })
      .click()
      .catch(() => {});
    await page.waitForTimeout(800);
    assert.equal(
      await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length),
      1,
    );
    assert.equal(player.isClosed(), true);
    await page.locator(".page-settings").waitFor();
    console.log("作品播放小窗检查通过");
  } finally {
    await app.close().catch(() => {});
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
