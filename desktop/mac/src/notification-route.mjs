/**
 * 通知点开后去哪：返回 { page, peer? }；
 * 没有对应内容的通知返回 null，只展示和标已读，不可点。
 */
export function notificationRoute(item) {
  if (!item || typeof item !== "object") return null;
  const actor = item.actor?.id ? { id: item.actor.id, name: item.actor.name } : null;
  const message = actor ? { page: "messages", peer: actor } : { page: "messages" };
  switch (item.type) {
    case "message":
      return message;
    case "mention":
    case "reply":
      return { page: "wall" };
    case "join_request":
      return { page: "workspace" };
    case "join_approved":
    case "join_declined":
      return { page: "mine" };
    default: {
      const url = typeof item.url === "string" ? item.url : "";
      if (url.includes("/page/my-clubs")) return { page: "mine" };
      if (url.includes("/page/club/workspace")) return { page: "workspace" };
      if (url.includes("/page/messages")) return message;
      if (url.includes("/page/wall")) return { page: "wall" };
      return null;
    }
  }
}
