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
const SOURCES = {
  clubs: () => bridge.read("clubs"),
  notices: () => bridge.read("announcements"),
  me: () => bridge.read("me"),
  mine: () => bridge.read("mine"),
  events: () => bridge.read("calendar", calendarRange()),
  inbox: () => bridge.read("inbox"),
  notifications: () => bridge.read("notifications"),
};
const ALL_SOURCES = Object.keys(SOURCES);
const PRIVATE_SOURCES = ["mine", "events", "inbox", "notifications"];
const emptyCounts = () => ({ mine: 0, workspace: 0, messages: 0, wall: 0, calendar: 0 });
const idleSource = () => ({ loading: false, error: "" });
const initialSources = () =>
  ALL_SOURCES.reduce((all, key) => ({ ...all, [key]: idleSource() }), {});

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
    counts: emptyCounts(),
    user: null,
    connected: false,
    info: {},
    sources: initialSources(),
  });
  const seq = useRef(0);
  /**
   * 只刷新指定的数据源；失败时保留上次成功的数据，把错误记在 sources[key].error 上。
   * 不传 keys 表示整页刷新（登录、写入后的同步仍然用这个）。
   */
  const refresh = useCallback(async (keys) => {
    if (!bridge) {
      setState((s) => ({ ...s, loading: false, error: "请通过 Electron 打开客户端" }));
      return;
    }
    const id = ++seq.current;
    // 只接受数据源名或数组；直接当 onClick 用时也不会把事件对象当数据源
    const only = Array.isArray(keys) ? keys : typeof keys === "string" ? [keys] : null;
    const wanted = new Set(only || ALL_SOURCES);
    // 私信、日历等需要先知道当前账号；但重试某个区块时不要顺手刷新别的区块
    if (PRIVATE_SOURCES.some((key) => wanted.has(key))) wanted.add("me");
    setState((s) => {
      const sources = { ...s.sources };
      for (const key of wanted) sources[key] = { loading: true, error: "" };
      return { ...s, loading: true, sources };
    });
    let info = null;
    try {
      info = await bridge.info();
    } catch {}
    const results = {};
    await Promise.all(
      [...wanted].map(async (key) => {
        try {
          results[key] = await SOURCES[key]();
        } catch (e) {
          results[key] = { ok: false, message: e.message || "网络异常，请稍后重试" };
        }
      }),
    );
    if (id !== seq.current) return;
    setState((s) => {
      const next = {
        ...s,
        info: info || s.info,
        sources: { ...s.sources },
        loading: false,
        lastSync: new Date(),
      };
      for (const key of wanted) {
        const result = results[key];
        const ok = Boolean(result?.ok);
        // 未登录（auth）不是网络失败，别把它当成需要重试的错误
        next.sources[key] = {
          loading: false,
          error: ok || result?.auth ? "" : result?.message || "网络异常，请稍后重试",
        };
        // 失败时保留上一次成功的数据，只有成功才覆盖
        if (!ok) continue;
        switch (key) {
          case "clubs":
            next.clubs = Array.isArray(result.data) ? result.data : [];
            next.connected = true;
            break;
          case "notices":
            next.notices = Array.isArray(result.data) ? result.data : [];
            break;
          case "me":
            next.user = result.data?.account || s.user;
            break;
          case "mine":
            next.mine = Array.isArray(result.data) ? result.data : [];
            break;
          case "events":
            next.events = Array.isArray(result.data?.events) ? result.data.events : [];
            break;
          case "inbox":
            next.inbox = Array.isArray(result.data) ? result.data : [];
            break;
          case "notifications": {
            const items = Array.isArray(result.data?.items) ? result.data.items : [];
            next.notifications = items;
            next.unread = Number(result.data?.unread || 0);
            next.counts = pendingCounts(items);
            break;
          }
        }
      }
      next.error = next.sources.clubs.error;
      next.privateError =
        ["me", ...PRIVATE_SOURCES].map((key) => next.sources[key]?.error).find(Boolean) || "";
      return next;
    });
  }, []);
  const refreshSource = useCallback((key) => refresh([key]), [refresh]);
  const retryFailed = useCallback(() => {
    const failed = ALL_SOURCES.filter((key) => state.sources[key]?.error);
    if (!failed.length) return Promise.resolve();
    return refresh(failed);
  }, [refresh, state.sources]);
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
        counts: emptyCounts(),
        loading: true,
        privateError: "",
        sources: initialSources(),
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
  return { ...state, refresh, refreshSource, retryFailed, acknowledge };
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
