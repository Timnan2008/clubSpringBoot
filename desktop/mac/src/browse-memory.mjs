/**
 * 列表页的浏览现场：筛选、关键词和滚动位置。
 * 只存在当前会话内存里，用来支持「列表 → 详情 → 返回」恢复原来看到的位置。
 */
const memory = new Map();

export function rememberList(key, value) {
  if (!key) return;
  memory.set(key, { ...(memory.get(key) || {}), ...value });
}

export function recallList(key) {
  return (key && memory.get(key)) || null;
}

/** 取一次滚动位置并清掉，避免下次从别的入口进来又跳回旧位置。 */
export function takeListScroll(key) {
  const saved = recallList(key);
  if (!saved || !saved.scroll) return 0;
  memory.set(key, { ...saved, scroll: 0 });
  return saved.scroll;
}

export function forgetList(key) {
  if (key) memory.delete(key);
}
