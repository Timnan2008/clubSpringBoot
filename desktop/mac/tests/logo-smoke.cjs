const { _electron: electron } = require("playwright-core");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const qa = path.join(root, "qa", "unslop");
const profile = path.join(root, ".local", "logo-qa-profile");
fs.mkdirSync(qa, { recursive: true });
fs.mkdirSync(profile, { recursive: true });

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
    // 不依赖本地后端：只给品牌检查需要的固定数据
    await app.evaluate(({ ipcMain }) => {
      const ok = (data) => ({ ok: true, data });
      ipcMain.removeHandler("club:read");
      ipcMain.removeHandler("club:write");
      ipcMain.handle("club:read", (_e, key) => {
        if (key === "me") return { ok: false, auth: true };
        if (key === "clubs")
          return ok([
            {
              id: 1,
              clubName: "示例社团",
              clubClass: "service",
              clubItem: "/media/images/WFL-logo.png",
            },
          ]);
        if (key === "calendar") return ok({ events: [] });
        if (key === "notifications") return ok({ items: [], unread: 0 });
        return ok([]);
      });
      ipcMain.handle("club:write", () => ok({}));
    });
    await page.reload();
    await page.locator(".club-card").first().waitFor({ timeout: 60000 });

    const setTheme = async (mode) => {
      await page.evaluate((value) => window.clubDesktop.saveAppearance({ mode: value, accent: "#796094" }), mode);
      await page.reload();
      await page.locator(".club-card").first().waitFor({ timeout: 60000 });
      await page.waitForFunction((value) => document.documentElement.dataset.theme === value, mode);
    };

    const checkTheme = async (theme) => {
      const selected = theme === "dark" ? ".brand-logo-dark" : ".brand-logo-light";
      const hidden = theme === "dark" ? ".brand-logo-light" : ".brand-logo-dark";
      await page.getByRole("button", { name: "登录", exact: true }).first().click();
      await page.getByRole("dialog").waitFor();
      await page.locator(".auth-app-logo").waitFor();
      assert.equal(
        await page.locator(".auth-app-logo " + selected).evaluate((node) => getComputedStyle(node).opacity),
        "1",
      );
      assert.equal(
        await page.locator(".auth-app-logo " + hidden).evaluate((node) => getComputedStyle(node).opacity),
        "0",
      );
      assert.equal(await page.locator(".auth-school-crest").count(), 1);
      await page.getByRole("button", { name: "关闭", exact: true }).first().click();
      await page.getByRole("dialog").waitFor({ state: "hidden" });
      assert.ok(
        (await page.locator("#app-favicon").getAttribute("href")).startsWith("data:image/svg+xml"),
      );
      // 侧栏固定显示透明校徽，不再有浅色主题的白底方章
      assert.equal(await page.locator(".sidebar-school-crest").count(), 1);
      assert.equal(await page.locator(".sidebar-app-logo").count(), 0);
    };

    await setTheme("light");
    await checkTheme("light");
    await page.screenshot({ path: path.join(qa, "logo-light-home.png"), scale: "css" });
    await page.getByRole("button", { name: "登录", exact: true }).first().click();
    await page.getByRole("dialog").waitFor();
    await page.screenshot({ path: path.join(qa, "logo-light-login.png"), scale: "css" });
    await page.getByRole("button", { name: "关闭", exact: true }).first().click();

    await setTheme("dark");
    await checkTheme("dark");
    await page.screenshot({ path: path.join(qa, "logo-dark-home.png"), scale: "css" });
    await page.getByRole("button", { name: "登录", exact: true }).first().click();
    await page.getByRole("dialog").waitFor();
    await page.screenshot({ path: path.join(qa, "logo-dark-login.png"), scale: "css" });

    assert.deepEqual(errors, []);
    console.log("PASS: 浅深主题下品牌 logo 切换、侧栏校徽、登录页校徽与 favicon。");
  } finally {
    await app.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
