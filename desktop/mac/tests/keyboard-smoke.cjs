const { _electron: electron } = require("playwright-core");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const qa = path.join(root, "qa", "keyboard");
const profile = path.join(root, ".local", "keyboard-qa-profile");
fs.mkdirSync(qa, { recursive: true });
fs.mkdirSync(profile, { recursive: true });

const CLUBS = [1, 2, 3].map((id) => ({
  id,
  clubName: `示例社团 ${id}`,
  clubClass: "service",
  sortDescription: "键盘也能走完整个流程",
}));

const focused = () =>
  page.evaluate(() => {
    const node = document.activeElement;
    return {
      tag: node?.tagName || "",
      label: node?.getAttribute("aria-label") || "",
      text: (node?.textContent || "").trim().slice(0, 40),
      inDialog: Boolean(node?.closest("dialog[open]")),
      searchTrigger: Boolean(node?.hasAttribute("data-search-trigger")),
    };
  });

let page;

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
    page = await app.firstWindow();
    page.on("pageerror", (error) => errors.push(error.message));
    await app.evaluate(({ ipcMain }, clubs) => {
      const ok = (data) => ({ ok: true, data });
      ipcMain.removeHandler("club:read");
      ipcMain.removeHandler("club:write");
      ipcMain.handle("club:read", (_e, key) => {
        switch (key) {
          case "me":
            return { ok: false, auth: true, message: "请登录" };
          case "clubs":
            return ok(clubs);
          case "announcements":
            return ok([{ id: 1, title: "键盘测试公告" }]);
          case "calendar":
            return ok({ events: [] });
          case "notifications":
            return ok({ items: [], unread: 0 });
          default:
            return ok([]);
        }
      });
      ipcMain.handle("club:write", () => ok({}));
    }, CLUBS);
    await page.reload();
    await page.locator(".club-card").first().waitFor({ timeout: 60000 });
    // 先用键盘进「发现社团」，后面的 Esc 才有列表可回
    await page.locator('.nav-item[aria-label="发现社团"]').focus();
    await page.keyboard.press("Enter");
    await page.locator(".catalog-grid .club-card").first().waitFor();

    // 1. 只用键盘打开搜索：⌘K 的 Windows 版本是 Ctrl K
    await page.keyboard.press("Control+K");
    await page.locator("dialog[open]").waitFor();
    assert.equal((await focused()).label, "搜索社团、日程和公告");
    assert.match(await page.locator(".search-hints").innerText(), /Esc/);
    await page.screenshot({ path: path.join(qa, "search-open.png"), scale: "css" });

    // 2. 输入、上下选择
    await page.keyboard.type("示例");
    await page.locator(".search-result").first().waitFor();
    const options = page.locator(".search-result");
    const optionCount = await options.count();
    assert.ok(optionCount >= 2, "至少有两个结果可以上下移动");
    assert.equal(await options.nth(0).getAttribute("aria-selected"), "true");
    await page.keyboard.press("ArrowDown");
    await page.waitForFunction(
      () => document.querySelectorAll(".search-result")[1]?.getAttribute("aria-selected") === "true",
    );
    await page.keyboard.press("ArrowUp");
    await page.waitForFunction(
      () => document.querySelectorAll(".search-result")[0]?.getAttribute("aria-selected") === "true",
    );
    const target = await options.nth(0).locator("strong").innerText();

    // 3. Enter 打开结果，焦点落到详情标题
    await page.keyboard.press("Enter");
    await page.locator("dialog[open]").waitFor({ state: "detached" });
    await page.locator(".content h1").first().waitFor();
    await page.waitForFunction(() => document.activeElement?.tagName === "H1");
    const detailFocus = await focused();
    assert.equal(detailFocus.tag, "H1");
    assert.equal(detailFocus.text, target);
    await page.screenshot({ path: path.join(qa, "club-focus.png"), scale: "css" });

    // 4. Esc 返回列表，焦点落到列表标题
    await page.keyboard.press("Escape");
    await page.locator(".catalog-grid .club-card").first().waitFor();
    await page.waitForFunction(
      () => document.activeElement?.tagName === "H1" && document.activeElement.textContent.includes("发现社团"),
    );

    // 5. Esc 关闭搜索并回到打开它的按钮
    await page.keyboard.press("Control+K");
    await page.locator("dialog[open]").waitFor();
    await page.keyboard.press("Escape");
    await page.locator("dialog[open]").waitFor({ state: "detached" });
    await page.waitForFunction(() => document.activeElement?.hasAttribute("data-search-trigger"));

    // 6. 弹窗内的 Tab 焦点不会跑出弹窗
    await page.keyboard.press("Control+K");
    await page.locator("dialog[open]").waitFor();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    assert.equal((await focused()).inDialog, true, "Tab 焦点被弹窗接住");
    await page.keyboard.press("Escape");
    await page.locator("dialog[open]").waitFor({ state: "detached" });

    // 7. 用键盘进设置看快捷键提示，再 Esc 回首页
    await page.locator('.nav-item[aria-label="设置"]').focus();
    await page.keyboard.press("Enter");
    await page.locator(".page-settings").waitFor();
    await page.getByText("键盘快捷键").waitFor();
    await page.screenshot({ path: path.join(qa, "shortcut-hints.png"), scale: "css" });
    await page.keyboard.press("Escape");
    await page.locator(".page-home").waitFor();
    await page.waitForFunction(
      () => document.activeElement?.tagName === "H1" && document.activeElement.textContent.includes("校园社团"),
    );

    assert.deepEqual(errors, []);
    console.log("PASS: 不用鼠标就能打开搜索、上下选择、Enter 打开、Esc 逐级返回，焦点落点明确。");
  } finally {
    await app.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
