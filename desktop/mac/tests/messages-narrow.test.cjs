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

test("the narrow messages layout can collapse and restore the conversation list", () => {
  const social = read("SocialPages.jsx");
  assert.match(social, /\[listHidden, setListHidden\] = useState\(false\)/);
  assert.match(social, /"chat-layout" \+ \(listHidden \? " list-collapsed" : ""\)/);
  assert.match(social, /aria-label=\{listHidden \? "展开会话列表" : "收起会话列表"\}/);
  assert.match(social, /aria-expanded=\{!listHidden\}/);
  // 列表收起且还没选会话时，也要能把它展开回来
  assert.match(social, /aria-label="展开会话列表"/);
});

test("collapsing gives the chat the full width and hides only the list", () => {
  const css = read("workbench.css");
  assert.match(cssRule(css, ".chat-layout.list-collapsed"), /grid-template-columns: minmax\(0, 1fr\)/);
  assert.match(cssRule(css, ".chat-layout.list-collapsed .conversation-list"), /display: none/);
});

test("the composer sits outside the scrolling history and stays pinned", () => {
  const social = read("SocialPages.jsx");
  const start = social.indexOf('className="chat-main"'),
    main = social.slice(start, social.indexOf("</section>", start));
  assert.ok(main.indexOf('className="chat-history"') < main.indexOf('className="chat-compose"'));
  assert.match(cssRule(read("styles.css"), ".chat-compose"), /flex-shrink: 0/);
  assert.match(cssRule(read("styles.css"), ".chat-history"), /overflow-y: auto/);
});
