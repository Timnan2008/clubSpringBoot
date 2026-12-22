import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Minus, Square, Copy, X } from "@phosphor-icons/react";
import { AppearanceProvider } from "./Appearance";
import { useCampus, categories } from "./data";
import { Action, Sidebar, WorkspaceHeader, AnnouncementList, Modal } from "./components";
import { UI } from "./ui";
import Auth from "./Auth";
import Home from "./Home";
import SearchDialog from "./SearchDialog";
import { setCryptoScope } from "./lib/message-crypto";
import { forgetList, rememberList, takeListScroll } from "./browse-memory.mjs";
import { notificationRoute } from "./notification-route.mjs";
import { ClubList, ClubDetail, Workspace } from "./ClubPages";
import { Wall, Messages } from "./SocialPages";
import { Calendar, Profile, Settings, Booking } from "./PersonalPages";
import { AdminPages } from "./AdminPages";
import { useThemeFavicon } from "./BrandLogo";
import "./styles.css";
import "./theme.css";
import "./workbench.css";
import "./campus-services.css";
import "./search-detail.css";
// Esc 从这些二级页面回到首页；发现/我的社团/日程/私信/校园墙是主入口，不跳走
const SECONDARY_PAGES = [
  "settings",
  "profile",
  "workspace",
  "booking",
  "accounts",
  "moderation",
  "suggestions",
  "addClub",
];
function App() {
  useThemeFavicon();
  const [maximized, setMaximized] = useState(false);
  useEffect(() => {
    window.clubDesktop.windowAction("state").then(setMaximized);
    return window.clubDesktop.onWindowState(setMaximized);
  }, []);
  const data = useCampus(),
    [page, setPage] = useState("home"),
    [club, setClub] = useState(null),
    [clubOrigin, setClubOrigin] = useState("discover"),
    [auth, setAuth] = useState(false),
    [modal, setModal] = useState(null),
    [searchOpen, setSearchOpen] = useState(false),
    [toast, setToast] = useState(""),
    // 私信页的页签和当前会话放到这里，铃铛和通知才能直达
    [messagesTab, setMessagesTab] = useState("chat"),
    [messagesPeer, setMessagesPeer] = useState(null);
  const [compact, setCompact] = useState(localStorage.getItem("club-compact") === "true"),
    [reduced, setReduced] = useState(localStorage.getItem("club-reduced") === "true"),
    [sidebarCollapsed, setSidebarCollapsed] = useState(
      localStorage.getItem("club-sidebar-collapsed") === "true",
    );
  useEffect(() => {
    if (data.info.readOnly) setPage("wall");
  }, [data.info.readOnly]);
  useEffect(() => setCryptoScope(data.info.server || "production"), [data.info.server]);
  const navigate = (p) => {
    // 从侧栏等入口主动进入列表时重新开始，不沿用上次的筛选和位置
    if (p === "discover" || p === "mine") forgetList(p);
    // 侧栏进私信默认回到聊天页签
    if (p === "messages") setMessagesTab("chat");
    setPage(p);
    setModal(null);
    document.querySelector(".content")?.scrollTo(0, 0);
    void Promise.resolve(data.acknowledge?.(p)).catch(() => {});
  };
  const showClub = (c) => {
    // 从列表打开详情时记住当前页和滚动位置，返回时恢复
    const listKey = page === "mine" ? "mine" : page === "discover" ? "discover" : "";
    if (listKey) {
      rememberList(listKey, {
        scroll: document.querySelector(".content")?.scrollTop || 0,
      });
      setClubOrigin(page);
    } else setClubOrigin("home");
    setClub(c);
    setPage("club");
    setModal(null);
    document.querySelector(".content")?.scrollTo(0, 0);
    void Promise.resolve(data.acknowledge?.("club")).catch(() => {});
  };
  const backFromClub = () => {
    const target = clubOrigin || "discover";
    const offset =
      target === "discover" || target === "mine" ? takeListScroll(target) : 0;
    setClub(null);
    setPage(target);
    document.querySelector(".content")?.scrollTo(0, 0);
    if (offset)
      requestAnimationFrame(() =>
        requestAnimationFrame(() => document.querySelector(".content")?.scrollTo(0, offset)),
      );
    void Promise.resolve(data.acknowledge?.(target)).catch(() => {});
  };
  const authReturnFocus = useRef(null);
  const login = (returnFocus) => {
    authReturnFocus.current = typeof returnFocus === "function" ? returnFocus : null;
    setAuth(true);
  };
  const closeAuth = () => {
    setAuth(false);
    const returnFocus = authReturnFocus.current;
    authReturnFocus.current = null;
    if (returnFocus) requestAnimationFrame(returnFocus);
  };
  const openNotifications = () => {
    setMessagesTab("notifications");
    setPage("messages");
    setModal(null);
    document.querySelector(".content")?.scrollTo(0, 0);
  };
  const openConversation = (account) => {
    if (!account?.id) return;
    setMessagesPeer(account);
    setMessagesTab("chat");
    setPage("messages");
    setModal(null);
    document.querySelector(".content")?.scrollTo(0, 0);
  };
  /** 通知直达对应内容；没有目标的通知返回 false（只展示，不跳转）。 */
  const openNotification = (item) => {
    const route = notificationRoute(item);
    if (!route) return false;
    if (route.peer) openConversation(route.peer);
    else navigate(route.page);
    return true;
  };
  const ui = {
    data,
    navigate,
    showClub,
    backFromClub,
    login,
    toast: setToast,
    messagesTab,
    setMessagesTab,
    messagesPeer,
    setMessagesPeer,
    openNotifications,
    openConversation,
    openNotification,
  };
  const contentRef = useRef(null);
  const skippedInitialFocus = useRef(true);
  useEffect(() => {
    const openSearch = () => {
      // 已经有弹窗（登录、详情、搜索）时不再叠一层
      if (!document.querySelector("dialog[open]")) setSearchOpen(true);
    };
    const f = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        openSearch();
        return;
      }
      if (e.key !== "Escape" || e.defaultPrevented) return;
      // 弹窗自己处理 Esc（关闭并把焦点还给打开它的按钮）
      if (document.querySelector("dialog[open]")) return;
      const target = e.target;
      if (
        target instanceof HTMLElement &&
        target.closest("input, textarea, select, [contenteditable='true']")
      ) {
        // 正在写东西：先退出输入，保留草稿，不跳走
        target.blur();
        return;
      }
      if (page === "club" && club) {
        e.preventDefault();
        backFromClub();
        return;
      }
      if (SECONDARY_PAGES.includes(page)) {
        e.preventDefault();
        navigate("home");
      }
    };
    window.addEventListener("keydown", f);
    const unsubscribe = window.clubDesktop.onSearchRequested(openSearch);
    return () => {
      window.removeEventListener("keydown", f);
      unsubscribe();
    };
  }, [page, club, clubOrigin]);
  useEffect(() => {
    // 换页后把焦点落到新页面的标题上，键盘用户知道自己在哪
    if (skippedInitialFocus.current) {
      skippedInitialFocus.current = false;
      return;
    }
    if (document.querySelector("dialog[open]")) return;
    const host = contentRef.current;
    const target = host?.querySelector("h1") || host;
    if (!target) return;
    if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (target.isConnected) target.focus({ preventScroll: true });
      }),
    );
  }, [page, club?.id]);
  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => setToast(""), 4500);
      return () => clearTimeout(timer);
    }
  }, [toast]);
  useEffect(() => {
    localStorage.setItem("club-compact", compact);
    localStorage.setItem("club-reduced", reduced);
    localStorage.setItem("club-sidebar-collapsed", sidebarCollapsed);
  }, [compact, reduced, sidebarCollapsed]);
  return (
    <UI.Provider value={ui}>
      <div
        className={`app platform-${data.info.platform || "darwin"} ${compact ? "compact" : ""} ${reduced ? "reduced" : ""} ${sidebarCollapsed ? "sidebar-collapsed" : ""}`}
      >
        <div className="app-background" aria-hidden="true" />
        <div
          className="titlebar"
          onDoubleClick={() => window.clubDesktop.windowAction("maximize")}
        >
          {data.info.platform === "win32" && (
            <div className="window-controls">
              <button
                aria-label="最小化窗口"
                onClick={() => window.clubDesktop.windowAction("minimize")}
              >
                <Minus size={14} />
              </button>
              <button
                aria-label={maximized ? "还原窗口" : "最大化窗口"}
                onClick={() => window.clubDesktop.windowAction("maximize")}
              >
                {maximized ? <Copy size={14} /> : <Square size={14} />}
              </button>
              <button
                aria-label="关闭窗口"
                className="window-close"
                onClick={() => window.clubDesktop.windowAction("close")}
              >
                <X size={16} />
              </button>
            </div>
          )}
        </div>
        <div className="app-layout">
          <Sidebar
            page={page}
            navigate={navigate}
            data={data}
            collapsed={sidebarCollapsed}
            onToggle={() => setSidebarCollapsed((value) => !value)}
          />
          <div className="workspace">
            <WorkspaceHeader
              data={data}
              onSearch={() => setSearchOpen(true)}
              navigate={navigate}
            />
            <main
              ref={contentRef}
              className={`content page-${page}`}
              key={`${data.info.server || "production"}:${page}`}
            >
              {data.info.readOnly && (
                <div className="preview-banner" role="status">
                  <strong>
                    只读预览 ·{" "}
                    {
                      { student: "学生", teacher: "教师", admin: "管理员" }[
                        data.info.previewRole
                      ]
                    }
                  </strong>
                  <span>本地示例数据 · 不连接校园服务 · 所有提交均被拦截</span>
                </div>
              )}
              {data.error && (
                <div className="error-banner" role="alert">
                  {data.error} · 已保留上次加载的内容
                  <button onClick={data.retryFailed}>重试未同步内容</button>
                </div>
              )}
              {data.privateError && (
                <div className="error-banner" role="status">
                  {data.privateError} · 已保留上次加载的内容
                  <button onClick={data.retryFailed}>重试未同步内容</button>
                </div>
              )}
              {page === "home" && (
                <Home
                  reduced={reduced}
                  onNotice={(value) => setModal({ type: "notice", value })}
                  onNotices={() => setModal({ type: "notices" })}
                  onEvent={(value) => setModal({ type: "event", value })}
                />
              )}
              {(page === "discover" || page === "mine" || categories[page]) && (
                <ClubList
                  key={page}
                  category={categories[page] ? page : "all"}
                  mine={page === "mine"}
                />
              )}
              {page === "club" && club && (
                <ClubDetail key={club.id} club={club} reducedMotion={reduced} />
              )}{" "}
              {page === "calendar" && <Calendar />}
              {page === "wall" && <Wall />}
              {page === "messages" && <Messages />}
              {page === "workspace" && <Workspace />}
              {page === "booking" && <Booking />}
              {page === "profile" && <Profile />}
              {["accounts", "moderation", "suggestions", "addClub"].includes(page) && (
                <AdminPages key={page} kind={page} />
              )}
              {page === "settings" && (
                <Settings
                  compact={compact}
                  setCompact={setCompact}
                  reduced={reduced}
                  setReduced={setReduced}
                />
              )}
            </main>
          </div>
        </div>
        {auth && <Auth onClose={closeAuth} />}{" "}
        {searchOpen && (
          <SearchDialog
            data={data}
            onClose={() => setSearchOpen(false)}
            onClub={showClub}
            onDetail={setModal}
          />
        )}
        {modal && (
          <Modal
            title={modal.type === "event" ? "日程详情" : "校园公告"}
            onClose={() => setModal(null)}
          >
            {modal.type === "notices" ? (
              <AnnouncementList
                items={data.notices}
                onOpen={(n) => setModal({ type: "notice", value: n })}
              />
            ) : (
              <>
                <h3 className="detail-title">{modal.value.title}</h3>
                {modal.type === "event" && (
                  <>
                    <p className="detail-text">
                      {modal.value.start?.replace("T", " ")} — {modal.value.end?.slice(11, 16)}
                    </p>
                    <p className="detail-text">{modal.value.description || "暂无补充说明"}</p>
                    <Action secondary onClick={() => navigate("calendar")}>
                      打开软件日历
                    </Action>
                  </>
                )}
              </>
            )}
          </Modal>
        )}
        {toast && (
          <div className="toast" role="status">
            {toast}
          </div>
        )}
      </div>
    </UI.Provider>
  );
}
createRoot(document.getElementById("root")).render(
  <AppearanceProvider>
    <App />
  </AppearanceProvider>,
);
