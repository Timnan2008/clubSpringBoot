const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const source = path.resolve(__dirname, "..", "src");
const read = (name) => fs.readFileSync(path.join(source, name), "utf8");
const cssRule = (css, selector) => {
  const pattern = new RegExp(
    selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*\\{([^}]*)\\}",
  );
  const match = css.match(pattern);
  return match ? match[1].replace(/\s+/g, " ") : "";
};

test("six primary entries stay, categories move to the discover filters", () => {
  const components = read("components.jsx");
  assert.match(
    components,
    /const PRIMARY_NAV = \["home", "discover", "mine", "calendar", "messages", "wall"\]/,
  );
  for (const key of ['"creativity"', '"activity"', '"service"', '"study"'])
    assert.ok(!components.includes(key), `sidebar still renders category ${key}`);
  // 类别筛选仍然在发现社团页
  const clubs = read("ClubPages.jsx");
  assert.match(clubs, /className="catalog-filters"/);
  assert.match(clubs, /Object\.entries\(categories\)/);
});

test("low-frequency entries only show in the expanded sidebar", () => {
  const components = read("components.jsx");
  assert.match(components, /const SERVICE_NAV = \["workspace", "booking", "settings"\]/);
  assert.match(
    components,
    /const ADMIN_NAV = \["accounts", "moderation", "suggestions", "addClub"\]/,
  );
  const collapsedBranch = components.slice(
      components.indexOf("collapsed ? ("),
      components.indexOf(") : ("),
    ),
    expandedBranch = components.slice(components.indexOf(") : ("), components.indexOf("</nav>"));
  assert.ok(collapsedBranch.includes("展开侧栏查看全部工具"), "icon mode explains where the rest went");
  assert.ok(!collapsedBranch.includes("SERVICE_NAV"), "icon mode hides low-frequency entries");
  assert.ok(!collapsedBranch.includes("ADMIN_NAV"), "icon mode hides admin entries");
  assert.ok(expandedBranch.includes("services.map(item)"), "expanded sidebar renders the service group");
  assert.ok(expandedBranch.includes("admin.map(item)"), "expanded sidebar renders the admin group");
});

test("icon mode keeps tooltips, the selected state and the unread dot", () => {
  const components = read("components.jsx"),
    styles = read("styles.css"),
    workbench = read("workbench.css");
  // 图标模式下文字被隐藏，可访问名称和悬停提示都得自己带上
  assert.match(components, /aria-label=\{label\}/);
  assert.match(components, /title=\{label\}/);
  assert.match(components, /aria-label=\{collapsed \? "展开侧栏" : "折叠侧栏"\}/);
  assert.match(components, /aria-expanded=\{!collapsed\}/);
  // 宽度收到图标栏，文字隐藏
  assert.match(cssRule(styles, ".sidebar.collapsed"), /width: 64px/);
  assert.match(styles, /\.sidebar\.collapsed \.nav-item > span,[\s\S]{0,200}display: none/);
  // 选中项仍有底色（主题里定义）
  assert.match(cssRule(workbench, ".nav-item.selected"), /background/);
  // 未读角标变成圆点，仍然可见
  const dot = cssRule(styles, ".sidebar.collapsed .nav-item .badge");
  assert.match(dot, /width: 8px/);
  assert.match(dot, /border-radius: 50%/);
  assert.match(dot, /background: var\(--danger\)/);
});

test("the collapse state is remembered and wired to the shell", () => {
  const main = read("main.jsx");
  assert.match(main, /localStorage\.getItem\("club-sidebar-collapsed"\)/);
  assert.match(main, /localStorage\.setItem\("club-sidebar-collapsed", sidebarCollapsed\)/);
  assert.match(main, /sidebarCollapsed \? "sidebar-collapsed" : ""/);
  assert.match(main, /collapsed=\{sidebarCollapsed\}/);
  assert.match(main, /onToggle=\{\(\) => setSidebarCollapsed\(\(value\) => !value\)\}/);
});
