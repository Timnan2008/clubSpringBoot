const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const source = path.resolve(__dirname, "..", "src");
const read = (name) => fs.readFileSync(path.join(source, name), "utf8");
const style = (css, selector) => {
  const match = css.match(new RegExp("\\" + selector + "\\s*\\{([^}]*)\\}"));
  return match ? match[1] : "";
};

test("title bar keeps a drag strip and the system window buttons", () => {
  const main = read("main.jsx"),
    styles = read("styles.css"),
    theme = read("theme.css");
  // 整条标题栏仍然可拖动
  assert.match(style(styles, ".titlebar"), /-webkit-app-region:\s*drag/);
  // 窗口按钮区不可拖动，否则按钮点不动
  assert.match(style(theme, ".window-controls"), /-webkit-app-region:\s*no-drag/);
  for (const label of ["最小化窗口", "最大化窗口", "还原窗口", "关闭窗口"])
    assert.ok(main.includes(label), `missing window button: ${label}`);
  assert.match(main, /onDoubleClick=\{\(\) => window\.clubDesktop\.windowAction\("maximize"\)\}/);
  // 校名不再出现在标题栏里（左下侧边栏已经有一份）
  assert.doesNotMatch(main, /社团管理平台/);
});

test("search stays outside the drag region so it remains clickable", () => {
  const main = read("main.jsx");
  const titlebar = main.indexOf('className="titlebar"'),
    header = main.indexOf("<WorkspaceHeader");
  assert.ok(titlebar > 0 && header > titlebar, "workspace header renders after the title bar");
  assert.ok(!main.slice(titlebar, header).includes("search-trigger"));
});

test("the page name lives in one place and the account entry is merged", () => {
  const components = read("components.jsx"),
    styles = read("styles.css"),
    workbench = read("workbench.css");
  // 页名只保留页面内的 Heading，顶部不再重复面包屑
  assert.doesNotMatch(components, /breadcrumb/);
  assert.doesNotMatch(styles, /\.breadcrumb/);
  assert.doesNotMatch(workbench, /\.breadcrumb/);
  assert.match(read("SocialPages.jsx"), /<Heading title="站内私信"/);
  assert.match(read("PersonalPages.jsx"), /<Heading title="设置"/);
  // 账号入口只留右上角一个，左下角重复入口及其样式一起移除
  assert.doesNotMatch(components, /sidebar-user|sidebar-bottom/);
  assert.doesNotMatch(styles, /\.sidebar-user|\.sidebar-bottom/);
  assert.doesNotMatch(workbench, /\.sidebar-user|\.sidebar-bottom/);
  assert.match(components, /className="account-trigger"/);
  assert.match(components, /aria-label=\{data\.user \? "打开个人资料" : "登录"\}/);
});
