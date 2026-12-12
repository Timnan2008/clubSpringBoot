const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const source = path.resolve(__dirname, "..", "src");
const read = (name) => fs.readFileSync(path.join(source, name), "utf8");
const readDesktop = (name) => fs.readFileSync(path.resolve(__dirname, "..", name), "utf8");
const cssRule = (css, selector) => {
  const pattern = new RegExp(
    selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*\\{([^}]*)\\}",
  );
  const match = css.match(pattern);
  return match ? match[1].replace(/\s+/g, " ") : "";
};

test("the banner is a short title, not a landing hero", () => {
  const home = read("Home.jsx"),
    workbench = read("workbench.css");
  assert.match(home, /<h1>校园社团<\/h1>/);
  assert.doesNotMatch(home, /让热爱，成为校园日常/);
  assert.doesNotMatch(home, /浏览全部社团/);
  const hero = cssRule(workbench, ".site-home-hero");
  assert.match(hero, /min-height: 0/);
  assert.match(hero, /padding: 20px 24px/);
  assert.match(cssRule(workbench, ".site-home-title h1"), /font-size: 24px/);
  // 网站原有的 DarkVeil 背景保留，只是收进短标题条
  assert.match(home, /site-home-backdrop/);
  assert.match(home, /<DarkVeil/);
});

test("the first screen leads with the award, activities and shortcuts", () => {
  const home = read("Home.jsx");
  const order = ["home-focus", "site-home-events", "site-home-clubs", "site-home-notices"].map(
    (name) => home.indexOf(name),
  );
  assert.ok(order.every((index) => index > 0), "all home sections render");
  assert.deepEqual([...order].sort((a, b) => a - b), order);
  const focus = home.slice(home.indexOf("home-focus"), home.indexOf("site-home-events"));
  assert.match(focus, /优秀社长评选/);
  assert.match(focus, /打开评选页/);
  assert.match(focus, /aria-label="常用入口"/);
  for (const key of ["discover", "mine", "calendar", "messages"])
    assert.match(home, new RegExp(`const SHORTCUTS = \\[[^\\]]*"${key}"`));
  assert.match(home, /<h2>近期活动<\/h2>/);
});

test("the award card opens the whitelisted web page through the bridge", () => {
  const home = read("Home.jsx"),
    main = readDesktop("electron/main.cjs"),
    preload = readDesktop("electron/preload.cjs");
  assert.match(home, /openCampusPage\("\/page\/club-exhibition"\)/);
  assert.match(main, /ipcMain\.handle\("club:open-campus-page", async \(e, route\) => \{/);
  assert.match(main, /trusted\(e\);/);
  assert.match(main, /campusPage\(route\)/);
  assert.match(preload, /openCampusPage: \(route\) => ipcRenderer\.invoke\("club:open-campus-page", route\)/);
});
