const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const source = path.resolve(__dirname, "..", "src");
const read = (name) => fs.readFileSync(path.join(source, name), "utf8");

test("opening a club remembers the list page and scroll position", () => {
  const main = read("main.jsx");
  const showClub = main.slice(main.indexOf("const showClub"), main.indexOf("const backFromClub"));
  assert.match(showClub, /rememberList\(listKey, \{/);
  assert.match(showClub, /scroll: document\.querySelector\("\.content"\)\?\.scrollTop \|\| 0/);
  assert.match(showClub, /setClubOrigin\(page\)/);
  assert.match(showClub, /setPage\("club"\)/);
});

test("returning restores the origin page and the saved scroll", () => {
  const main = read("main.jsx");
  const back = main.slice(main.indexOf("const backFromClub"), main.indexOf("const login ="));
  assert.match(back, /takeListScroll\(target\)/);
  assert.match(back, /setPage\(target\)/);
  assert.match(back, /scrollTo\(0, offset\)/);
  assert.match(main, /backFromClub,/);
  assert.match(main, /toast: setToast/);
  // 主动从侧栏进入列表时重新开始
  assert.match(main, /if \(p === "discover" \|\| p === "mine"\) forgetList\(p\)/);
  // 详情页的返回按钮走恢复逻辑，而不是直接跳到发现页
  const clubs = read("ClubPages.jsx");
  assert.match(clubs, /onClick=\{\(\) => ui\.backFromClub\(\)\}/);
  assert.doesNotMatch(clubs, /back-button" onClick=\{\(\) => ui\.navigate\("discover"\)\}/);
});

test("the club list restores its filter and keyword from the same memory", () => {
  const clubs = read("ClubPages.jsx");
  assert.match(clubs, /import \{ recallList, rememberList \} from "\.\/browse-memory\.mjs"/);
  assert.match(clubs, /const saved = recallList\(listKey\)/);
  assert.match(clubs, /useState\(saved\?\.query \|\| ""\)/);
  assert.match(clubs, /saved\?\.filter \|\| "all"/);
  assert.match(clubs, /rememberList\(listKey, \{ query, filter: effective \}\)/);
});
