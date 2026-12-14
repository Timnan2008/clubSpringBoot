const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const source = path.resolve(__dirname, "..", "src");
const read = (name) => fs.readFileSync(path.join(source, name), "utf8");

test("the global toolbar keeps search and drops the page refresh", () => {
  const components = read("components.jsx");
  const header = components.slice(
    components.indexOf("export function WorkspaceHeader"),
    components.indexOf("export function Panel"),
  );
  assert.match(header, /className="search-trigger"/);
  assert.match(header, /搜索社团、日程或公告/);
  assert.match(header, /Ctrl K/);
  assert.doesNotMatch(header, /刷新数据/);
  assert.match(header, /notification-trigger/);
  assert.match(header, /account-trigger/);
});

test("the discover page owns a filter tool named 筛选社团 with its own refresh", () => {
  const clubs = read("ClubPages.jsx");
  const tools = clubs.slice(
    clubs.indexOf('className="catalog-tools"'),
    clubs.indexOf("catalog-grid"),
  );
  assert.match(tools, /<h2>筛选社团<\/h2>/);
  assert.match(tools, /aria-label="按社团名称筛选"/);
  assert.match(tools, /className="catalog-filters"/);
  assert.match(tools, /aria-label="刷新数据"/);
  assert.match(tools, /个社团/);
  // 页面内不再有与全局搜索重名的输入框
  assert.doesNotMatch(clubs, /aria-label="搜索社团"/);
});

test("refresh moves next to the content it reloads", () => {
  for (const [file, marker] of [
    ["Home.jsx", "site-home-actions"],
    ["PersonalPages.jsx", "查看社团活动，添加个人日程"],
    ["AdminPages.jsx", "查看并处理校园管理事项"],
  ]) {
    const text = read(file),
      at = text.indexOf(marker);
    assert.ok(at > 0, `${file} keeps ${marker}`);
    assert.match(text.slice(at, at + 900), /aria-label="刷新数据"/, file);
  }
  // 校园墙本来就有自己的搜索和刷新，保持在页面内
  const social = read("SocialPages.jsx");
  assert.match(social, /aria-label="刷新校园墙"/);
  assert.match(social, /aria-label="搜索校园墙"/);
});
