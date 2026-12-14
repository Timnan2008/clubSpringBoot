const PRODUCTION = "https://qpwflhsclub.com";
const LOCAL = "http://127.0.0.1:8088";
// 桌面端只允许在系统浏览器打开这些固定的校园网页（例如网页版的优秀社长评选）
const campusPages = new Set(["/page/club-exhibition"]);
const campusPage = (route) => {
  if (typeof route !== "string" || !campusPages.has(route)) throw Error("无效的校园页面");
  return route;
};
// 作品播放小窗只播放当前校园服务内的视频；标题只当文本，不进入 HTML。
function videoSource(src, base) {
  let url, origin;
  try {
    url = new URL(String(src));
    origin = new URL(String(base)).origin;
  } catch {
    throw Error("无效的视频地址");
  }
  if (!/^https?:$/.test(url.protocol) || url.username || url.password || url.origin !== origin)
    throw Error("视频地址不在校园服务内");
  if (url.href.length > 2048) throw Error("视频地址过长");
  return url.href;
}
function videoTitle(value) {
  const title = String(value || "")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim()
    .slice(0, 80);
  return title || "社团作品";
}
// 小窗内容区跟随画面比例；超出屏幕时先收高度，再收宽度。
function playerRatio(value) {
  const ratio = Number(value);
  if (!Number.isFinite(ratio) || ratio < 0.2 || ratio > 5) throw Error("无效的画面比例");
  return ratio;
}
function playerSize(ratio, area = {}) {
  const r = playerRatio(ratio);
  const areaWidth = Math.max(360, Number(area.width) || 1440);
  const areaHeight = Math.max(260, Number(area.height) || 900);
  const maxWidth = Math.min(720, areaWidth - 80);
  const maxHeight = Math.min(560, areaHeight - 120);
  let width = r >= 1 ? Math.min(480, maxWidth) : Math.round(480 * r);
  width = Math.max(220, Math.min(width, maxWidth));
  let height = Math.round(width / r);
  if (height > maxHeight) {
    height = maxHeight;
    width = Math.max(220, Math.round(height * r));
  }
  if (height < 124) height = 124;
  return { width: Math.round(width), height: Math.round(height) };
}
function playerPosition(parent, size, workArea) {
  const margin = 24;
  const x0 = Number(workArea?.x ?? 0),
    y0 = Number(workArea?.y ?? 0),
    width = Number(workArea?.width) || 1440,
    height = Number(workArea?.height) || 900;
  const left = x0 + margin,
    top = y0 + margin;
  const right = x0 + width - size.width - margin,
    bottom = y0 + height - size.height - margin;
  let x = Number(parent?.x ?? 0) + Number(parent?.width ?? 0) - size.width - margin,
    y = Number(parent?.y ?? 0) + Number(parent?.height ?? 0) - size.height - margin;
  x = Math.min(Math.max(x, left), Math.max(left, right));
  y = Math.min(Math.max(y, top), Math.max(top, bottom));
  return { x: Math.round(x), y: Math.round(y) };
}
// 视频比例变化后窗口可能变大，把左上角拉回屏幕内。
function clampPlayerPosition(position, size, workArea) {
  const margin = 24;
  const x0 = Number(workArea?.x ?? 0),
    y0 = Number(workArea?.y ?? 0),
    width = Number(workArea?.width) || 1440,
    height = Number(workArea?.height) || 900;
  const left = x0 + margin,
    top = y0 + margin;
  const x = Math.min(
    Math.max(Number(position?.x ?? 0), left),
    Math.max(left, x0 + width - size.width - margin),
  );
  const y = Math.min(
    Math.max(Number(position?.y ?? 0), top),
    Math.max(top, y0 + height - size.height - margin),
  );
  return { x: Math.round(x), y: Math.round(y) };
}
const fixed = {
  clubs: "/api/club/all",
  me: "/api/campus-social/me",
  mine: "/api/campus-social/me/clubs",
  notifications: "/api/campus-social/notifications",
  inbox: "/api/campus-social/inbox",
  announcements: "/page/index",
  social: "/api/campus-social",
  workspace: "/api/club-workspace",
  booking: "/api/booking",
  bookings: "/api/booking/mine",
  bookingRoster: "/api/booking/all",
  recovery: "/api/campus-social/keys/recovery",
  staffAccounts: "/api/user/all",
  staffClubs: "/api/user/my-clubs",
  suggestions: "/api/suggestion/all",
  moderationWords: "/api/campus-social/moderation/words",
  moderationStrikes: "/api/campus-social/moderation/strikes",
};
const positive = (value) => {
  if (!/^[1-9]\d{0,8}$/.test(String(value))) throw Error("无效社团或预约编号");
  return String(value);
};
const uuid = (value) => {
  if (typeof value !== "string" || !/^[a-zA-Z0-9_-]{1,80}$/.test(value))
    throw Error("无效记录编号");
  return String(value);
};
const account = (value) => {
  if (!/^[a-f0-9]{64}$/.test(String(value))) throw Error("无效账号编号");
  return value;
};
function resourcePath(key, a = {}) {
  if (Object.hasOwn(fixed, key)) return fixed[key];
  const clubKeys = {
    club: "/api/club/id/",
    join: "/api/campus-social/clubs/",
    members: "/api/club-workspace/",
    requests: "/api/club-workspace/",
    clubWorkspace: "/api/club-workspace/",
  };
  if (Object.hasOwn(clubKeys, key))
    return (
      clubKeys[key] +
      positive(a.id) +
      ({ join: "/join", members: "/members", requests: "/join-requests" }[key] || "")
    );
  if (key === "conversation") return "/api/campus-social/conversations/" + account(a.peer);
  if (key === "attachment")
    return (
      "/api/campus-social/conversations/" +
      account(a.peer) +
      "/messages/" +
      uuid(a.message) +
      "/files/" +
      uuid(a.file)
    );
  if (key === "key") return "/api/campus-social/keys/" + account(a.id);
  if (key === "replies") return "/api/campus-social/posts/" + uuid(a.id) + "/replies";
  if (key === "users")
    return (
      "/api/campus-social/users?keyword=" +
      encodeURIComponent(String(a.keyword || "").slice(0, 100))
    );
  if (key === "posts")
    return (
      "/api/campus-social/posts?" +
      new URLSearchParams({
        keyword: String(a.keyword || "").slice(0, 100),
        category: String(a.category || ""),
        club: a.club ? positive(a.club) : "0",
        page: String(Math.max(1, Math.min(999, parseInt(a.page) || 1))),
      })
    );
  if (key === "calendar") {
    const valid = (s) =>
      typeof s === "string" &&
      /^\d{4}-\d{2}-\d{2}$/.test(s) &&
      Number.isFinite(Date.parse(s)) &&
      new Date(s).toISOString().slice(0, 10) === s;
    if (!valid(a.from) || !valid(a.to)) throw Error("无效日期");
    const days = (Date.parse(a.to) - Date.parse(a.from)) / 86400000;
    if (days <= 0 || days > 93) throw Error("日期范围过大");
    return "/api/campus-social/calendar?" + new URLSearchParams({ from: a.from, to: a.to });
  }
  throw Error("不支持的数据请求");
}
function mutation(key, a = {}) {
  const p = "/api/campus-social";
  let method = "POST",
    route,
    body = a.body || {};
  let csrf = true;
  switch (key) {
    case "login":
      route = "/api/user/login";
      csrf = false;
      body = {
        email: String(body.email || "").trim(),
        password: String(body.password || ""),
        rememberMe: !!body.rememberMe,
      };
      break;
    case "resetCode":
      route = "/api/user/password-reset/code";
      csrf = false;
      break;
    case "resetVerify":
      route = "/api/user/password-reset/verify";
      csrf = false;
      break;
    case "resetComplete":
      route = "/api/user/password-reset/complete";
      csrf = false;
      break;
    case "profile":
      route = p + "/me";
      method = "PUT";
      body = { name: body.name, nameEn: body.nameEn };
      break;
    case "clubAdd":
      route = "/api/club";
      break;
    case "accountRole":
      route = "/api/user/change-role";
      if (![0, 2, 3].includes(body.newRole)) throw Error("无效账号身份");
      body = { usernameEn: String(body.usernameEn || "").slice(0, 100), newRole: body.newRole };
      break;
    case "appointPresident":
      route = "/api/user/appoint-president";
      body = {
        usernameEn: String(body.usernameEn || "").slice(0, 100),
        clubId: Number(positive(body.clubId)),
        isVicePresident: !!body.isVicePresident,
      };
      break;
    case "revokePresident":
      route = "/api/user/revoke-president";
      body = { userId: Number(positive(body.userId)) };
      break;
    case "suggestionPass":
      route = "/api/suggestion/pass?id=" + positive(a.id);
      method = "PUT";
      break;
    case "suggestionDelete":
      route = "/api/suggestion/" + positive(a.id);
      method = "DELETE";
      break;
    case "moderationAdd":
      route = p + "/moderation/words";
      body = {
        word: String(body.word || "")
          .trim()
          .slice(0, 100),
      };
      break;
    case "moderationDelete":
      if (typeof a.word !== "string" || !a.word.trim() || a.word.length > 100)
        throw Error("无效词条");
      route = p + "/moderation/words/" + encodeURIComponent(a.word);
      method = "DELETE";
      break;
    case "moderationForgive":
      route = p + "/moderation/forgive";
      body = { account: account(body.account) };
      break;
    case "join":
      route = p + "/clubs/" + positive(a.id) + "/join";
      body = { note: body.note || "" };
      break;
    case "leave":
      route = p + "/me/clubs/" + positive(a.id);
      method = "DELETE";
      break;
    case "notificationRead":
      route = p + "/notifications/read";
      break;
    case "calendarAdd":
      route = p + "/calendar";
      break;
    case "calendarEdit":
      route = p + "/calendar/" + uuid(a.id);
      method = "PUT";
      break;
    case "calendarDelete":
      route = p + "/calendar/" + uuid(a.id);
      method = "DELETE";
      break;
    case "postDelete":
      route = p + "/posts/" + uuid(a.id);
      method = "DELETE";
      break;
    case "postPin":
      route = p + "/posts/" + uuid(a.id) + "/pin";
      method = "PUT";
      body = { scope: "wall", pinned: !!body.pinned };
      break;
    case "post":
      route = p + "/posts";
      break;
    case "like":
      route = p + "/posts/" + uuid(a.id) + "/like";
      method = "PUT";
      body = { liked: !!body.liked };
      break;
    case "reply":
      route = p + "/posts/" + uuid(a.id) + "/replies";
      break;
    case "message":
      route = p + "/conversations/" + account(a.peer);
      break;
    case "messageRead":
      route = p + "/conversations/" + account(a.peer) + "/read";
      break;
    case "keyProvision":
      route = p + "/keys/provision";
      break;
    case "keyRecovery":
      route = p + "/keys/recovery";
      method = "PUT";
      break;
    case "joinReview":
      route = "/api/club-workspace/" + positive(a.club) + "/join-requests/" + uuid(a.id);
      break;
    case "clubEvent":
      route = "/api/club-workspace/" + positive(a.club) + "/events";
      break;
    case "booking":
      route = "/api/booking/reservations";
      break;
    case "bookingCancel":
      route = "/api/booking/reservations/" + positive(a.id);
      method = "DELETE";
      break;
    default:
      throw Error("不支持的操作");
  }
  if (JSON.stringify(body).length > 150000) throw Error("内容太长");
  return { route, method, body, csrf };
}
module.exports = {
  PRODUCTION,
  LOCAL,
  resourcePath,
  mutation,
  campusPage,
  videoSource,
  videoTitle,
  playerRatio,
  playerSize,
  playerPosition,
  clampPlayerPosition,
};
