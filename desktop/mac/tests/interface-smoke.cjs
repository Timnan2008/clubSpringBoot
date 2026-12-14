const { _electron: electron } = require("playwright-core");
const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path");
const qa = path.resolve(__dirname, "../qa/site-alignment");
fs.mkdirSync(qa, { recursive: true });
const clubs = [
  { id: 1, clubName: "编程社", clubNameEn: "Programming Club", clubClass: "study", greatClub: true },
  { id: 2, clubName: "校园志愿服务社", clubClass: "service" },
  { id: 3, clubName: "社区服务社", clubClass: "service" },
  { id: 4, clubName: "合唱社", clubNameEn: "Phonology Choir", clubClass: "creativity" },
  { id: 5, clubName: "足球社", clubNameEn: "Football Club", clubClass: "activity" },
  // 列表要长到可以滚动，才能检查「从列表中部进详情再返回」
  ...Array.from({ length: 8 }, (_, index) => ({
    id: 6 + index,
    clubName: `校园服务社 ${index + 1}`,
    clubClass: "service",
  })),
].map((club) => ({ ...club, clubItem: "/media/images/WFL-logo.png" }));
(async () => {
  const app = await electron.launch({
    executablePath: require("electron"),
    args: [path.resolve(__dirname, "..")],
    env: {
      ...process.env,
      CLUB_QA: "1",
      CLUB_DESKTOP_USER_DATA: path.resolve(__dirname, "../.local/interface-qa-profile"),
    },
  });
  const page = await app.firstWindow(),
    errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const nav = (name) => page.locator(".sidebar nav").getByRole("button", { name, exact: true }),
    button = (name) => page.getByRole("button", { name, exact: true });
  const shot = async (name) => {
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(qa, name + ".png"), scale: "css" });
  };
  const heroThemes = [];
  let renderedWebGL = false;
  const checkHero = async (theme, name, staticOnly = false) => {
    await page.waitForFunction((theme) => document.documentElement.dataset.theme === theme, theme);
    await page.waitForTimeout(850);
    const hero = page.locator(".site-home-hero");
    const renderer = await page.locator(".site-home-backdrop").getAttribute("data-renderer");
    if (renderedWebGL && !staticOnly) assert.equal(renderer, "webgl", `${name}: animation survives theme change`);
    renderedWebGL ||= renderer === "webgl";
    const colors = await hero.evaluate((e) => {
      const style = (selector, property) => getComputedStyle(e.querySelector(selector))[property];
      return { title: style("h1", "color"), copy: style("p", "color"), button: style(".button", "color"), buttonBackground: style(".button", "backgroundColor") };
    });
    const png = await hero.screenshot();
    // Sample the image, including the WebGL layer. CSS-only checks missed the black panel.
    const pixels = await app.evaluate(({ nativeImage }, base64) => {
      const image = nativeImage.createFromBuffer(Buffer.from(base64, "base64"));
      const { width, height } = image.getSize(), bitmap = image.toBitmap();
      const values = [];
      for (let y = 0.12; y < 0.9; y += 0.12) for (let x = 0.8; x < 0.97; x += 0.04) {
        const i = (Math.floor(y * height) * width + Math.floor(x * width)) * 4;
        values.push([bitmap[i + 2], bitmap[i + 1], bitmap[i]]);
      }
      return values;
    }, png.toString("base64"));
    const luminance = (rgb) => rgb.map((v) => {
      const c = v / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    }).reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
    const rgb = (value) => value.match(/[\d.]+/g).slice(0, 3).map((n) => Number(n) * (value.startsWith("color(srgb") ? 255 : 1));
    const contrast = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    const levels = pixels.map(luminance);
    assert.ok(theme === "light" ? Math.min(...levels) > 0.65 : Math.max(...levels) < 0.2, `${name}: background ${JSON.stringify(levels)}`);
    for (const key of ["title", "copy"]) {
      assert.ok(Math.min(...levels.map((l) => contrast(luminance(rgb(colors[key])), l))) >= 4.5, `${name}: ${key} contrast`);
    }
    assert.ok(contrast(luminance(rgb(colors.button)), luminance(rgb(colors.buttonBackground))) >= 4.5, `${name}: button contrast`);
    fs.writeFileSync(path.join(qa, name + ".png"), await page.screenshot({ scale: "css" }));
    heroThemes.push({ name, theme, renderer: renderer || "static", minLuminance: Math.min(...levels), maxLuminance: Math.max(...levels) });
  };
  try {
    // Keep layout and search checks independent of the live catalog and CDN.
    await app.evaluate(({ ipcMain }, clubs) => {
      ipcMain.removeHandler("club:read");
      ipcMain.handle("club:read", (_event, key, input) => {
        if (key === "clubs") return { ok: true, data: clubs };
        if (key === "club") {
          return { ok: true, data: clubs.find((club) => club.id === Number(input.id)) };
        }
        if (key === "me") return { ok: false, auth: true };
        if (key === "announcements") return { ok: true, data: [{ id: "notice-1", title: "校园艺术节报名" }] };
        return { ok: true, data: [] };
      });
    }, clubs);
    await page.evaluate(() => window.clubDesktop.resetAppearance());
    await page.reload();
    await page.locator(".club-card").first().waitFor();
    await app.evaluate(({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows()[0];
      w.setSize(1440, 940);
      w.show();
      w.focus();
    });
    await page.emulateMedia({ reducedMotion: "no-preference" });
    if (await page.locator(".app.reduced").count()) {
      await nav("设置").click();
      await page.getByRole("switch", { name: "减少动态效果" }).click();
      await nav("首页").click();
    }
    await checkHero("light", "home-light");
    assert.equal(await page.locator(".overview-strip,.status-footer,.wall-aside").count(), 0);
    // 最小窗口 920×680：首屏必须能看到评选入口和至少一个常用入口
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(920, 680));
    await nav("首页").click();
    await page.locator(".home-award").waitFor();
    const firstScreen = await page.evaluate(() => {
      const content = document.querySelector(".content").getBoundingClientRect();
      const box = (selector) => document.querySelector(selector)?.getBoundingClientRect();
      const inside = (rect) =>
        !!rect && rect.top >= content.top - 1 && rect.bottom <= content.bottom + 1;
      return {
        award: inside(box(".home-award .button")),
        shortcut: inside(box(".home-shortcuts button")),
        hero: Math.round(box(".site-home-hero").height),
      };
    });
    assert.ok(firstScreen.award && firstScreen.shortcut, JSON.stringify(firstScreen));
    assert.ok(firstScreen.hero <= 170, JSON.stringify(firstScreen));
    await shot("home-min-window");
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1440, 940));
    await nav("发现社团").click();
    await page.locator(".catalog-filters").getByRole("button", { name: "服务", exact: true }).click();
    // Layout checks don't need the lazy-loaded covers outside the viewport.
    const card = page.locator(".club-card").first();
    await card.waitFor({ state: "visible" });
    assert.equal(
      await page.locator(".club-card").count(),
      clubs.filter((c) => c.clubClass === "service").length,
    );
    await page.mouse.move(1100, 90);
    await page.waitForTimeout(250);
    const before = await card.boundingBox();
    await card.hover();
    await page.waitForTimeout(250);
    assert.ok(
      (await card.boundingBox()).y < before.y - 2,
      JSON.stringify({
        before,
        after: await card.boundingBox(),
        style: await card.evaluate((e) => ({
          hover: e.matches(":hover"),
          transform: getComputedStyle(e).transform,
          reduced: e.closest(".app").className,
          media: matchMedia("(prefers-reduced-motion:reduce)").matches,
        })),
      }),
    );
    const geometry = await card.evaluate((e) => {
      const a = e.querySelector(".club-cover").getBoundingClientRect(),
        b = e.querySelector(".club-card-body").getBoundingClientRect();
      return {
        ratio: a.width / a.height,
        below: b.top >= a.bottom - 1,
        fallback: e.querySelector(".club-logo-fallback")?.getAttribute("data-logo-theme"),
      };
    });
    await shot("service-light");
    assert.ok(geometry.below && Math.abs(geometry.ratio - 1.6) < 0.02, JSON.stringify(geometry));
    assert.equal(geometry.fallback, "service");
    await page
      .locator(".catalog-filters")
      .getByRole("button", { name: "全部社团", exact: true })
      .click();
    await page.getByRole("textbox", { name: "按社团名称筛选", exact: true }).fill("编程");
    await page.locator(".club-card").focus();
    await page.keyboard.press("Enter");
    await page.locator(".club-hero").waitFor();
    await page.locator(".loading-state").waitFor({ state: "hidden" });
    const pixels = page.getByRole("button", { name: "切换社团卡片" });
    await pixels.hover();
    await page.waitForTimeout(600);
    assert.equal(await pixels.getAttribute("aria-pressed"), "true");
    assert.equal(await page.locator(".ascii-cursor-canvas").count(), 0);
    assert.equal(await page.locator(".club-hero").getAttribute("data-club-theme"), "programming");
    await shot("club-pixels");
    await page.mouse.move(210, 90);
    await page.waitForTimeout(650);
    assert.equal(await pixels.getAttribute("aria-pressed"), "false");
    await shot("club-detail");
    // 从列表中部进详情再返回：筛选、关键词和滚动位置都要回到原处
    await page.locator(".back-button").click();
    await page.locator(".club-card").first().waitFor();
    assert.equal(
      await page.getByRole("textbox", { name: "按社团名称筛选", exact: true }).inputValue(),
      "编程",
    );
    await page.getByRole("button", { name: "清除筛选", exact: true }).click();
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1000, 720));
    const middle = await page.locator(".content").evaluate((e) => {
      e.scrollTop = Math.round((e.scrollHeight - e.clientHeight) / 2);
      return e.scrollTop;
    });
    const middleIndex = await page.evaluate(() => {
      const box = document.querySelector(".content").getBoundingClientRect();
      return [...document.querySelectorAll(".club-card")].findIndex((card) => {
        const rect = card.getBoundingClientRect();
        return rect.top >= box.top + 8 && rect.bottom <= box.bottom - 8;
      });
    });
    assert.ok(middle > 100 && middleIndex > 0, JSON.stringify({ middle, middleIndex }));
    await page.locator(".club-card").nth(middleIndex).click();
    await page.locator(".back-button").click();
    await page.locator(".club-card").first().waitFor();
    await page.waitForTimeout(250);
    const restoredScroll = await page.locator(".content").evaluate((e) => e.scrollTop);
    assert.ok(
      Math.abs(restoredScroll - middle) <= 40,
      JSON.stringify({ middle, restoredScroll, middleIndex }),
    );
    await shot("browse-restore");
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1440, 940));
    await page.keyboard.press(process.platform === "darwin" ? "Meta+k" : "Control+k");
    const search = page.getByRole("dialog", { name: "搜索校园" });
    const searchInput = search.getByRole("combobox");
    const showcase = search.getByRole("region", { name: "推荐社团", exact: true });
    const showcaseCards = showcase.getByRole("button");
    await search.waitFor();
    assert.equal(await searchInput.evaluate((e) => document.activeElement === e), true);
    await showcase.waitFor();
    assert.equal(await showcaseCards.count(), 3);
    assert.equal(await showcase.locator(".club-showcase-featured").count(), 1);
    assert.deepEqual(
      await showcaseCards.evaluateAll((cards) => cards.map((card) => card.dataset.motif).sort()),
      ["football", "music", "programming"],
    );
    assert.equal(await search.getByRole("listbox").count(), 0);
    assert.equal(await search.locator(".search-preview").count(), 0);
    await shot("search-showcase-light");
    await searchInput.press("ArrowDown");
    assert.ok(await showcaseCards.first().evaluate((element) => element === document.activeElement));
    await page.keyboard.press("Tab");
    assert.ok(await showcaseCards.nth(1).evaluate((element) => element === document.activeElement));
    await searchInput.fill("没有匹配的社团名称 5821");
    await search.getByRole("status").getByText("没有找到结果，试试其他关键词").waitFor();
    await searchInput.fill("编程");
    assert.equal(await search.locator("mark").first().textContent(), "编程");
    assert.equal(await showcase.count(), 0);
    assert.equal(await search.getByText("搜索已同步的内容 · Esc 关闭").count(), 0);
    await shot("search-keyword");
    await search.getByRole("button", { name: "清空搜索" }).click();
    await showcase.waitFor();
    await search.getByRole("button", { name: "公告", exact: true }).click();
    await search.getByRole("option", { name: /校园艺术节报名/ }).waitFor();
    assert.equal(await search.getByRole("option").count(), 1);
    assert.equal(await search.locator(".search-preview").getAttribute("data-topic"), "notice");
    await search.getByRole("button", { name: "社团", exact: true }).click();
    await showcase.waitFor();
    assert.equal(await showcaseCards.count(), 3);
    await searchInput.fill("合唱");
    assert.equal(await search.locator(".search-preview").getAttribute("data-topic"), "music");
    await searchInput.press("Enter");
    await page.locator(".club-hero[data-club-theme='music'] .club-melody").waitFor();
    const confetti = page.locator(".club-confetti");
    assert.equal(await confetti.locator("i").count(), 28);
    assert.equal(await confetti.evaluate((e) => getComputedStyle(e).pointerEvents), "none");
    assert.equal(
      await confetti.locator("i").first().evaluate((e) => getComputedStyle(e).animationName),
      "club-ribbon-burst",
    );
    await confetti.waitFor({ state: "detached" });
    await shot("club-choir");
    await page.keyboard.press(process.platform === "darwin" ? "Meta+k" : "Control+k");
    await search.waitFor();
    await page.keyboard.press("Escape");
    await nav("设置").click();
    await button("深色外观").click();
    await button("微光背景").click();
    await nav("首页").click();
    await checkHero("dark", "home-dark");
    await page.keyboard.press(process.platform === "darwin" ? "Meta+k" : "Control+k");
    await showcase.waitFor();
    await shot("search-showcase-dark");
    const recommendedName = await showcaseCards.first().getAttribute("aria-label");
    await showcaseCards.first().click();
    await search.waitFor({ state: "detached" });
    await page.locator(".club-hero").getByRole("heading", { name: recommendedName, exact: true }).waitFor();
    await page.keyboard.press(process.platform === "darwin" ? "Meta+k" : "Control+k");
    await searchInput.fill("合唱");
    await shot("search-choir-dark");
    await searchInput.press("Enter");
    await page.locator(".club-hero[data-club-theme='music']").waitFor();
    await confetti.waitFor({ state: "detached" });
    await shot("club-choir-dark");
    await nav("设置").click();
    await button("松石绿").click();
    await button("山林背景").click();
    await nav("首页").click();
    await checkHero("dark", "home-dark-green");
    await nav("设置").click();
    await button("跟随系统外观").click();
    await nav("首页").click();
    await page.emulateMedia({ colorScheme: "light" });
    await checkHero("light", "home-system-light");
    await page.emulateMedia({ colorScheme: "dark" });
    await checkHero("dark", "home-system-dark");
    await nav("设置").click();
    await button("深色外观").click();
    await nav("发现社团").click();
    await page.locator(".catalog-filters").getByRole("button", { name: "服务", exact: true }).click();
    await shot("service-dark");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.locator(".club-card").first().hover();
    assert.equal(
      await page
        .locator(".club-card")
        .first()
        .evaluate((e) => getComputedStyle(e).transform),
      "none",
    );
    assert.equal(
      await page.locator(".content").evaluate((e) => getComputedStyle(e).animationName),
      "none",
    );
    await page.keyboard.press(process.platform === "darwin" ? "Meta+k" : "Control+k");
    await searchInput.fill("合唱");
    assert.equal(await search.locator(".search-preview").evaluate((e) => getComputedStyle(e).animationName), "none");
    await searchInput.press("Enter");
    await page.locator(".club-hero[data-club-theme='music']").waitFor();
    assert.equal(await confetti.isVisible(), false);
    await nav("设置").click();
    await button("恢复默认外观").click();
    await nav("首页").click();
    // Missing GPU and reduced-motion fallbacks must use the same theme too.
    await page.locator(".darkveil-canvas").evaluate((e) => {
      const gl = e.getContext("webgl2") || e.getContext("webgl");
      gl?.getExtension("WEBGL_lose_context")?.loseContext();
    });
    await checkHero("light", "home-light-fallback", true);
    await nav("设置").click();
    await page.getByRole("switch", { name: "减少动态效果" }).click();
    await nav("首页").click();
    assert.equal(await page.locator(".darkveil-canvas").count(), 0);
    await checkHero("light", "home-light-reduced", true);
    await nav("发现社团").click();
    await page.locator(".catalog-filters").getByRole("button", { name: "服务", exact: true }).click();
    for (const width of [1280, 1000]) {
      await app.evaluate(
        ({ BrowserWindow }, width) => BrowserWindow.getAllWindows()[0].setSize(width, 820),
        width,
      );
      await page.waitForTimeout(200);
      assert.ok(await page.locator(".content").evaluate((e) => e.scrollWidth <= e.clientWidth));
      assert.ok(await nav("发现社团").isVisible());
      await shot("service-" + width);
    }
    await page.keyboard.press(process.platform === "darwin" ? "Meta+k" : "Control+k");
    await showcase.waitFor();
    assert.ok(await showcase.evaluate((element) => element.scrollWidth <= element.clientWidth + 1));
    await shot("search-showcase-1000-reduced");
    await page.keyboard.press("Escape");
    await search.waitFor({ state: "detached" });
    await button("登录").click();
    await page.getByRole("dialog").waitFor();
    await shot("login");
    await button("注册").click();
    assert.equal(await page.getByRole("dialog").locator("input").count(), 0);
    assert.equal(await page.locator("iframe,webview").count(), 0);
    // Anonymous request: provenance passes to auth; no user, keys or messages are written.
    const { createCampusTransport } = require("../electron/transport.cjs");
    const fetchInElectron = (url, options) =>
      app.evaluate(
        async ({ session }, { url, options }) => {
          const response = await session.fromPartition("origin-smoke").fetch(url, options);
          const body = await response.json();
          return { status: response.status, code: body.code };
        },
        { url, options: { ...options, headers: Object.fromEntries(new Headers(options.headers)) } },
      );
    const base = "https://qpwflhsclub.com",
      route = "/api/campus-social/keys/provision";
    const options = { method: "POST", body: "{}", headers: { "Content-Type": "application/json" } };
    const invalid = await fetchInElectron(base + route, options);
    const valid = await createCampusTransport(
      () => ({ fetch: fetchInElectron }),
      () => base,
    )(route, options);
    const provenance = {
      invalid: invalid.status,
      invalidCode: invalid.code,
      valid: valid.status,
      validCode: valid.code,
    };
    assert.ok(
      provenance.invalid === 403 || provenance.invalidCode === 403,
      JSON.stringify(provenance),
    );
    assert.ok(provenance.valid === 401 || provenance.validCode === 401, JSON.stringify(provenance));
    assert.deepEqual(errors, []);
    fs.writeFileSync(
      path.join(qa, "result.json"),
      JSON.stringify(
        {
          passed: true,
          websiteStyle: true,
          heroThemes,
          pixelTransition: true,
          cursorTrailRemoved: true,
          clubShowcase: true,
          keyboard: true,
          reducedMotion: true,
          widths: [1440, 1280, 1000],
          anonymousProvenance: provenance,
          rendererErrors: errors,
        },
        null,
        2,
      ),
    );
    console.log(
      "PASS: site cards, pixel transition, search, keyboard, themes, three sizes; live provenance and auth enforced.",
    );
  } finally {
    await app.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
