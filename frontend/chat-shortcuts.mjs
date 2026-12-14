/**
 * 私信输入框里回车键该做什么。抽成纯函数是为了能直接用 node --test 覆盖三个验收场景，
 * 不用起浏览器：
 * - Enter 发送；
 * - Shift+Enter 换行（交给 textarea 默认行为）；
 * - 输入法正在选字时，回车只确认候选词，绝不发送。
 *
 * 选字判断有两条来源：
 * 1. 事件本身带 isComposing / keyCode 229（Chrome、Edge、Firefox、新版 Safari）；
 * 2. compositionend 刚结束的一小段时间内也不发送（旧 Safari 会把确认选字的那次
 *    keydown 延后到 compositionend 之后，且 isComposing 已经变回 false）。
 */
export const IME_ENTER_GUARD_MS = 80;

/**
 * @param {{key?: string, shiftKey?: boolean, isComposing?: boolean, keyCode?: number}} event
 * @param {{composedAt?: number, now?: number}} context composedAt = 最近一次选字结束的时间戳
 * @returns {"send" | "newline" | "ignore"}
 */
export function enterAction(event = {}, context = {}) {
  if (event.key !== "Enter") return "ignore";
  if (event.isComposing || event.keyCode === 229) return "ignore";
  const composedAt = context.composedAt || 0,
    now = context.now || 0;
  if (composedAt && now && now - composedAt < IME_ENTER_GUARD_MS) return "ignore";
  return event.shiftKey ? "newline" : "send";
}
