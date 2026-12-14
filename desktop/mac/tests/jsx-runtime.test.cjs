const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const src = path.resolve(__dirname, "../src");

test("every JSX file keeps React in scope for the classic build", () => {
  const missing = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== "threeui") walk(full);
        continue;
      }
      if (!entry.name.endsWith(".jsx")) continue;
      const text = fs.readFileSync(full, "utf8");
      // 桌面端主包没有开 automatic JSX，文件里有 JSX 就必须导入 React
      if (!/<[A-Za-z][\w.-]*[\s/>]/.test(text)) continue;
      if (!/^import React\b/m.test(text)) missing.push(path.relative(src, full));
    }
  };
  walk(src);
  assert.deepEqual(missing, [], `JSX 文件缺少 React 导入: ${missing.join(", ")}`);
});
