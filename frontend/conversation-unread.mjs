/**
 * 私信未读 / 已读的口径，前后端必须一致：
 * - 只有「对方发给我」的消息算我的未读，自己发出的消息永远不算；
 * - 打开会话只清「我已经看到的那一段」，用最后一条收到的消息 id 作为游标，
 *   打开之后才到达的新消息不会被误清（否则未读角标会提前归零）。
 * 这里放纯函数，方便 node --test 直接覆盖，不用起浏览器。
 */

/** 会话里最后一条「对方发来」的消息 id；没有收到过消息时返回空字符串。 */
export function readCursor(messages = [], me = "") {
  let id = "";
  for (const m of messages) if (m?.recipient === me) id = m.id || id;
  return id;
}

/** 把游标之前（含游标）对方发来的消息在本地标成已读，用于立刻更新角标和「已读/未读」。 */
export function applyReadCursor(messages = [], me = "", cursor = "") {
  if (!cursor) return messages;
  const index = messages.findIndex((m) => m?.id === cursor);
  if (index < 0) return messages;
  return messages.map((m, i) =>
    i <= index && m?.recipient === me && !m.read ? { ...m, read: true } : m,
  );
}

/** 未读条数：与服务器 /inbox 的统计口径一致，只数对方发来且未读的消息。 */
export function unreadFrom(messages = [], me = "") {
  return messages.filter((m) => m?.recipient === me && !m.read).length;
}
