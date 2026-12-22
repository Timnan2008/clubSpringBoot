const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const src = path.resolve(__dirname, "../src");
const read = (name) => fs.readFileSync(path.join(src, name), "utf8");

test("a failed refresh keeps the last good data and records the error per source", () => {
  const data = read("data.js");
  // 每个数据源都有独立状态，刷新可以只传一个/一组数据源
  assert.match(data, /const refresh = useCallback\(async \(keys\)/);
  assert.match(data, /const wanted = new Set\(only \|\| ALL_SOURCES\)/);
  assert.match(data, /refreshSource = useCallback\(\(key\) => refresh\(\[key\]\)/);
  assert.match(data, /retryFailed = useCallback/);
  // 失败只记错误，不再把 clubs/mine/inbox 清成 []
  assert.match(data, /if \(!ok\) continue;/);
  assert.doesNotMatch(data, /clubs: clubs\.ok && Array\.isArray\(clubs\.data\) \? clubs\.data : \[\]/);
  assert.doesNotMatch(data, /inbox: inbox\?\.ok \? inbox\.data : \[\]/);
  // 未登录不算网络失败，不会弹“重试”
  assert.match(data, /ok \|\| result\?\.auth \? ""/);
});

test("a failed resource keeps its previous data and offers an inline retry", () => {
  const ui = read("ui.jsx");
  // 旧代码失败时会 set({ data: null }) 把内容清掉
  assert.doesNotMatch(ui, /data: null, error: e\.message/);
  assert.match(ui, /set\(\(s\) => \(\{ \.\.\.s, loading: false, error: e\.message \|\| "网络异常" \}\)\)/);
  const resource = ui.slice(ui.indexOf("export function ResourceState"));
  assert.match(resource, /const hasData = resource\.data != null;/);
  assert.match(resource, /if \(!hasData && error\) return error;/);
  assert.match(resource, /重试/);
});

test("each campus section shows its own loading, empty and retry state", () => {
  const components = read("components.jsx"),
    clubPages = read("ClubPages.jsx"),
    home = read("Home.jsx"),
    social = read("SocialPages.jsx");
  assert.match(components, /export function SectionStatus/);
  assert.match(components, /source\?\.loading && !hasData && !error/);
  // 社团列表、首页三块、私信会话列表分别接上自己的数据源和重试
  assert.match(clubPages, /data\.refreshSource\(listSource\)/);
  assert.match(home, /data\.refreshSource\("events"\)/);
  assert.match(home, /data\.refreshSource\("clubs"\)/);
  assert.match(home, /data\.refreshSource\("notices"\)/);
  assert.match(social, /ui\.data\.refreshSource\("inbox"\)/);
  // 顶栏横幅只重试失败的区块
  const main = read("main.jsx");
  assert.match(main, /data\.retryFailed/);
  assert.match(main, /已保留上次加载的内容/);
  assert.doesNotMatch(main, /<button onClick=\{data\.refresh\}>重新连接<\/button>/);
});

test("the message composer keeps the draft while a reload fails", () => {
  const social = read("SocialPages.jsx");
  // 加载中/失败不再禁用输入框，草稿可以继续编辑；只有缺少密钥或禁言时禁用
  assert.match(social, /disabled=\{!keys \|\| r\.data\?\.messagingAllowed === false\}/);
  assert.doesNotMatch(
    social,
    /disabled=\{!keys \|\| r\.data\?\.messagingAllowed === false \|\| r\.loading/,
  );
  // 只有发送成功后才清空输入框
  const submit = social.slice(social.indexOf('write("message"'));
  assert.match(submit, /document\.querySelector\("\.chat-compose textarea"\)\.value = ""/);
  assert.ok(
    submit.indexOf('write("message"') < submit.indexOf('value = ""'),
    "清空草稿必须发生在写入成功之后",
  );
});
