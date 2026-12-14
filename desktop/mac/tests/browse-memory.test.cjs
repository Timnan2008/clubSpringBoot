const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const test = require("node:test");

const moduleURL = pathToFileURL(path.resolve(__dirname, "../src/browse-memory.mjs")).href;

test("list memory keeps the filter and keyword, and restores scroll only once", async () => {
  const { rememberList, recallList, takeListScroll, forgetList } = await import(moduleURL);
  forgetList("discover");
  assert.equal(recallList("discover"), null);
  assert.equal(takeListScroll("discover"), 0);

  rememberList("discover", { query: "编程", filter: "study", scroll: 820 });
  assert.deepEqual(recallList("discover"), { query: "编程", filter: "study", scroll: 820 });

  // 打开详情只更新滚动位置，不能把筛选和关键词冲掉
  rememberList("discover", { scroll: 640 });
  assert.equal(recallList("discover").query, "编程");
  assert.equal(recallList("discover").filter, "study");
  assert.equal(takeListScroll("discover"), 640);
  // 只恢复一次，下一次从别处进来重新从顶部开始
  assert.equal(takeListScroll("discover"), 0);
  assert.equal(recallList("discover").query, "编程");

  forgetList("discover");
  assert.equal(recallList("discover"), null);

  rememberList("", { query: "x" });
  assert.equal(recallList(""), null);
});
