import { test } from "node:test";
import assert from "node:assert/strict";
import { enterAction, IME_ENTER_GUARD_MS } from "../chat-shortcuts.mjs";

test("场景一：直接回车发送", () => {
  assert.equal(enterAction({ key: "Enter" }), "send");
  assert.equal(enterAction({ key: "Enter", shiftKey: false, keyCode: 13 }), "send");
  // 选字结束很久以后的回车照常发送
  assert.equal(
    enterAction({ key: "Enter" }, { composedAt: 1000, now: 1000 + IME_ENTER_GUARD_MS + 1 }),
    "send",
  );
});

test("场景二：Shift+Enter 换行，不发送", () => {
  assert.equal(enterAction({ key: "Enter", shiftKey: true }), "newline");
  assert.equal(enterAction({ key: "Enter", shiftKey: true, keyCode: 13 }), "newline");
});

test("场景三：输入法选字时的回车只确认候选词", () => {
  // Chrome / Edge / Firefox：组合期间 keydown 带 isComposing 或 keyCode 229
  assert.equal(enterAction({ key: "Enter", isComposing: true }), "ignore");
  assert.equal(enterAction({ key: "Enter", keyCode: 229 }), "ignore");
  assert.equal(enterAction({ key: "Enter", shiftKey: true, isComposing: true }), "ignore");
  // 旧 Safari：确认选字后才补发 keydown，靠 compositionend 的时间窗兜住
  assert.equal(
    enterAction({ key: "Enter", keyCode: 13 }, { composedAt: 5000, now: 5000 + 10 }),
    "ignore",
  );
});

test("其它按键交给输入框自己处理", () => {
  for (const key of ["a", "Backspace", "ArrowUp", "Tab", "Process", "Unidentified"])
    assert.equal(enterAction({ key }), "ignore");
});
