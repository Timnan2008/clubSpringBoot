import { useCallback, useEffect, useRef, useState } from "react";
export const bridge = window.clubDesktop;
export const categories = {
  creativity: "创造类社团",
  activity: "活动类社团",
  service: "服务类社团",
  study: "学术类社团",
};

const notificationTarget = (item) => {
  switch (item?.type) {
    case "join_approved":
    case "join_declined":
      return "mine";
    case "join_request":
      return "workspace";
    case "message":
      return "messages";
    case "mention":
    case "reply":
      return "wall";
    default:
      if (item?.url?.includes("/page/my-clubs")) return "mine";
      if (item?.url?.includes("/page/club/workspace")) return "workspace";
      if (item?.url?.includes("/page/messages")) return "messages";
      if (item?.url?.includes("/page/wall")) return "wall";
      return "messages";
  }
};

function pendingCounts(items) {
  return items.reduce(
    (counts, item) => {
      if (!item?.unread) return counts;
      const target = notificationTarget(item);
      counts[target] = (counts[target] || 0) + 1;
      return counts;
    },
    { mine: 0, workspace: 0, messages: 0, wall: 0, calendar: 0 },
  );
}
export function calendarRange() {
  const now = new Date();
  const shanghai = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  const from = shanghai.slice(0, 7) + "-01";
  const end = new Date(from + "T12:00:00Z");
  end.setUTCMonth(end.getUTCMonth() + 1);
  return { from, to: end.toISOString().slice(0, 10) };
}
export function useCampus() {
  const [state, setState] = useState({
    loading: true,
    clubs: [],
    notices: [],
    mine: [],
    events: [],
    inbox: [],
    notifications: [],
    unread: 0,
    counts: { mine: 0, workspace: 0, messages: 0, wall: 0, calendar: 0 },
    user: null,
    connected: false,
    info: {},
  });
  const seq = useRef(0);
  const refresh = useCallback(async () => {
    const id = ++seq.current;
    setState((s) => ({ ...s, loading: true }));
    try {
      if (!bridge) throw Error("请通过 Electron 打开客户端");
      const [info, clubs, notices, me] = await Promise.all([
        bridge.info(),
        bridge.read("clubs"),
        bridge.read("announcements"),
        bridge.read("me"),
      ]);
      let mine, events, inbox, notifications;
      if (me.ok)
        [mine, events, inbox, notifications] = await Promise.all([
          bridge.read("mine"),
          bridge.read("calendar", calendarRange()),
          bridge.read("inbox"),
          bridge.read("notifications"),
        ]);
      if (id !== seq.current) return;
      const notificationItems =
        notifications?.ok && Array.isArray(notifications.data?.items)
          ? notifications.data.items
          : [];
      setState({
        loading: false,
        info,
        clubs: clubs.ok && Array.isArray(clubs.data) ? clubs.data : [],
        notices: notices.ok ? notices.data : [],
        user: me.ok ? me.data.account : null,
        mine: mine?.ok ? mine.data : [],
        events: events?.ok ? events.data.events : [],
        inbox: inbox?.ok ? inbox.data : [],
        notifications: notificationItems,
        unread: notifications?.ok ? Number(notifications.data.unread || 0) : 0,
        counts: notifications?.ok ? pendingCounts(notificationItems) : {
          mine: 0,
          workspace: 0,
          messages: 0,
          wall: 0,
          calendar: 0,
        },
        connected: clubs.ok,
        error: clubs.ok ? "" : clubs.message,
        privateError: me.ok
          ? [mine, events, inbox, notifications].find((r) => r && !r.ok)?.message
          : !me.auth
            ? me.message
            : "",
        lastSync: new Date(),
      });
    } catch (e) {
      if (id === seq.current)
        setState((s) => ({ ...s, loading: false, connected: false, error: e.message }));
    }
  }, []);
  useEffect(() => {
    refresh();
    let timer;
    const unsubscribe = bridge?.onSessionChanged(() => {
      ++seq.current;
      setState((s) => ({
        ...s,
        user: null,
        mine: [],
        events: [],
        inbox: [],
        notifications: [],
        unread: 0,
        counts: { mine: 0, workspace: 0, messages: 0, wall: 0, calendar: 0 },
        loading: true,
        privateError: "",
      }));
      clearTimeout(timer);
      timer = setTimeout(refresh, 800);
    });
    const interval = setInterval(refresh, 60000);
    return () => {
      ++seq.current;
      unsubscribe?.();
      clearInterval(interval);
      clearTimeout(timer);
    };
  }, [refresh]);
  const acknowledge = useCallback(
    async (target) => {
      if (!bridge || state.info.readOnly) return;
      const pending = state.notifications.filter(
        (item) => item?.unread && notificationTarget(item) === target,
      );
      if (!pending.length) return;
      await Promise.all(
        pending.map((item) =>
          bridge.write("notificationRead", { body: { id: item.id, all: false } }),
        ),
      );
      await refresh();
    },
    [refresh, state.info.readOnly, state.notifications],
  );
  return { ...state, refresh, acknowledge };
}
export function imageURL(path, base) {
  if (typeof path !== "string" || !path.trim()) return "";
  // Same crest substitution as frontend/catalog.jsx, using the bundled school asset.
  if (path.includes("WFL-logo.png")) return "../assets/crest.svg";
  try {
    const u = new URL(path, base);
    return u.origin === base && !/\.svg$/i.test(u.pathname) ? u.href : "";
  } catch {
    return "";
  }
}
export const eventStatus = (e) => {
  const start = Date.parse(e.start + (/[Z+]/.test(e.start) ? "" : "+08:00"));
  const end = Date.parse(e.end + (/[Z+]/.test(e.end) ? "" : "+08:00"));
  return end < Date.now()
    ? "已结束"
    : start < Date.now()
      ? "进行中"
      : start - Date.now() < 86400000
        ? "即将开始"
        : "未开始";
};
