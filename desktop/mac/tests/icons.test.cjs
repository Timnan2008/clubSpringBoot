const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const src = path.resolve(__dirname, "../src");
const read = (name) => fs.readFileSync(path.join(src, name), "utf8");
const cssRule = (css, selector) => {
  const pattern = new RegExp(
    selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*\\{([^}]*)\\}",
  );
  const match = css.match(pattern);
  return match ? match[1].replace(/\s+/g, " ") : "";
};

test("the sidebar shows the transparent school crest instead of a light logo tile", () => {
  const components = read("components.jsx");
  assert.match(components, /className="sidebar-school-crest"/);
  assert.match(components, /src="\.\.\/assets\/crest\.svg"/);
  assert.doesNotMatch(components, /sidebar-app-logo/);
  assert.doesNotMatch(components, /import BrandLogo/);
  const crest = cssRule(read("workbench.css"), ".sidebar-school-crest");
  assert.match(crest, /width: 34px/);
  assert.match(crest, /height: 40px/);
  assert.match(crest, /object-fit: contain/);
});

test("toolbar and nav icons share one size and one 32px hit box", () => {
  const components = read("components.jsx");
  assert.match(components, /<Bell size=\{18\}/);
  assert.match(components, /<MagnifyingGlass size=\{18\}/);
  const button = cssRule(read("styles.css"), ".icon-button");
  assert.match(button, /width: 32px/);
  assert.match(button, /height: 32px/);
  assert.match(button, /padding: 0/);
  const main = read("main.jsx");
  assert.match(main, /<Minus size=\{14\}/);
  assert.match(main, /<Square size=\{14\}/);
  assert.match(main, /<X size=\{16\}/);
});

test("image bases sit on the tinted plate, contain-fit, with one inset", () => {
  const styles = read("styles.css"),
    workbench = read("workbench.css");
  // 底座用强调色 7% 叠加表面色，浅深主题都不会是纯白
  assert.match(cssRule(styles, ".club-cover"), /color-mix\(in srgb, var\(--accent\) 7%, var\(--surface\)\)/);
  assert.match(
    workbench,
    /\.club-cover,[\s\S]{0,400}background: color-mix\(in srgb, var\(--accent\) 7%, var\(--surface\)\)/,
  );
  // 统一内边距和 contain，不拉伸不裁切
  assert.match(cssRule(styles, ".club-cover img"), /padding: 18px/);
  assert.match(cssRule(styles, ".club-cover img"), /object-fit: contain/);
  assert.match(
    workbench,
    /\.club-cover img,[\s\S]{0,160}padding: 18px;[\s\S]{0,120}object-fit: contain/,
  );
  // 详情页徽标也不再 cover 裁切
  assert.match(cssRule(styles, ".club-emblem img"), /object-fit: contain/);
  // 旧的 20px 内边距和单独的 WFL 特例已经去掉
  assert.doesNotMatch(workbench, /padding: 20px;\s*\n\s*object-fit: contain/);
  assert.doesNotMatch(styles, /club-cover img\[src\*="WFL-logo"\]/);
});
