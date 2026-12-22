const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..");
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");

test("⌘K / Ctrl K opens the search and every key is handled in one place", () => {
  const main = read("src/main.jsx");
  assert.match(main, /\(e\.metaKey \|\| e\.ctrlKey\) && e\.key\.toLowerCase\(\) === "k"/);
  const search = read("src/SearchDialog.jsx");
  assert.match(search, /className="search-shell" onKeyDown=\{handleKeys\}/);
  assert.match(search, /if \(event\.key === "Escape"\) \{[\s\S]{0,120}onClose\(\)/);
  assert.match(search, /event\.key === "ArrowDown" \|\| event\.key === "ArrowUp"/);
  assert.match(search, /event\.key === "Enter"/);
  // 按钮上的 Enter 留给按钮自己，避免切换范围时顺手打开结果
  assert.match(search, /event\.target\.tagName === "BUTTON"\) return;/);
  assert.match(search, /aria-keyshortcuts="ArrowUp ArrowDown Enter Escape"/);
});

test("Esc returns: closes dialogs first, then the club detail, then secondary pages", () => {
  const main = read("src/main.jsx");
  assert.match(main, /if \(e\.key !== "Escape" \|\| e\.defaultPrevented\) return;/);
  // 弹窗自己处理 Esc，避免一次按键关两层
  assert.match(main, /if \(document\.querySelector\("dialog\[open\]"\)\) return;/);
  assert.match(main, /page === "club" && club[\s\S]{0,80}backFromClub\(\)/);
  assert.match(main, /SECONDARY_PAGES\.includes\(page\)/);
  // 正在写字时 Esc 只退出输入，草稿不丢
  assert.match(main, /target\.closest\("input, textarea, select, \[contenteditable='true'\]"\)/);
  assert.match(main, /target\.blur\(\);/);
});

test("focus lands on the page heading and dialogs give focus back", () => {
  const main = read("src/main.jsx");
  assert.match(main, /const target = host\?\.querySelector\("h1"\) \|\| host;/);
  assert.match(main, /target\.focus\(\{ preventScroll: true \}\)/);
  const components = read("src/components.jsx");
  assert.match(components, /opener\.current = document\.activeElement/);
  assert.match(components, /\(initialFocusRef\?\.current \|\| first\)\?\.focus\(\)/);
  assert.match(components, /back\.focus\(\)/);
  assert.match(components, /data-search-trigger/);
  const css = read("src/styles.css");
  assert.match(css, /\.content h1:focus-visible \{[\s\S]{0,120}outline: 2px solid/);
});

test("menu and in-app hints tell people which keys work", () => {
  const menu = read("electron/main.cjs");
  assert.match(menu, /label: "搜索校园…"/);
  assert.match(menu, /accelerator: "CmdOrCtrl\+K"/);
  assert.match(menu, /club:search-requested/);
  const search = read("src/SearchDialog.jsx");
  assert.match(search, /className="search-hints"/);
  assert.match(search, /<kbd>Esc<\/kbd> 返回/);
  const pages = read("src/PersonalPages.jsx");
  assert.match(pages, /title="键盘快捷键"/);
  assert.match(pages, /<kbd>Enter<\/kbd>/);
  assert.match(read("src/styles.css"), /\.shortcut-keys kbd/);
});
