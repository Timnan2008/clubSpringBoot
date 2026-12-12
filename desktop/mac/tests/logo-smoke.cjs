const { _electron: electron } = require("playwright-core");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const qa = path.join(root, "qa", "unslop");
const profile = path.join(root, ".local", "logo-qa-profile");
fs.mkdirSync(qa, { recursive: true });
fs.mkdirSync(profile, { recursive: true });
fs.writeFileSync(path.join(profile, "server.json"), JSON.stringify({ server: "local" }));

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
    await page.locator(".home-app-logo").waitFor({ timeout: 30000 });
    await page.evaluate(() => window.clubDesktop.resetAppearance());
    await page.reload();
    await page.locator(".home-app-logo").waitFor({ timeout: 30000 });
    await page.waitForFunction(() => document.documentElement.dataset.theme === "light");

    const checkTheme = async (theme) => {
      const selected = theme === "dark" ? ".brand-logo-dark" : ".brand-logo-light";
      const hidden = theme === "dark" ? ".brand-logo-light" : ".brand-logo-dark";
      assert.equal(
        await page.locator(".sidebar-app-logo " + selected).evaluate((node) => getComputedStyle(node).opacity),
        "1",
      );
      assert.equal(
        await page.locator(".sidebar-app-logo " + hidden).evaluate((node) => getComputedStyle(node).opacity),
        "0",
      );
      assert.ok((await page.locator("#app-favicon").getAttribute("href")).startsWith("data:image/svg+xml"));
      assert.equal(await page.locator(".school-crest").count(), 1);
    };

    await checkTheme("light");
    await page.screenshot({ path: path.join(qa, "logo-light-home.png"), scale: "css" });
    await page.getByRole("button", { name: "登录", exact: true }).click();
    await page.getByRole("dialog").waitFor();
    await page.locator(".auth-app-logo").waitFor();
    await page.screenshot({ path: path.join(qa, "logo-light-login.png"), scale: "css" });
    await page.getByRole("button", { name: "关闭", exact: true }).click();

    await page.locator("nav").getByRole("button", { name: "设置", exact: true }).click();
    await page.getByRole("button", { name: "深色外观", exact: true }).click();
    await page.waitForFunction(() => document.documentElement.dataset.theme === "dark");
    await page.locator("nav").getByRole("button", { name: "首页", exact: true }).click();
    await page.locator(".home-app-logo").waitFor();
    await checkTheme("dark");
    await page.screenshot({ path: path.join(qa, "logo-dark-home.png"), scale: "css" });
    await page.getByRole("button", { name: "登录", exact: true }).click();
    await page.getByRole("dialog").waitFor();
    await page.screenshot({ path: path.join(qa, "logo-dark-login.png"), scale: "css" });

    assert.deepEqual(errors, []);
    console.log("PASS: light/dark logo switching, title bar, sidebar, home, login and favicon.");
  } finally {
    await app.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
