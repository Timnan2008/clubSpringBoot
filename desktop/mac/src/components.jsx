import React, { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import {
  House,
  Compass,
  Stack,
  CalendarBlank,
  ChatCircleDots,
  GearSix,
  ArrowUpRight,
  CaretRight,
  CaretDoubleLeft,
  CaretDoubleRight,
  DotsThree,
  Users,
  MagnifyingGlass,
  Bell,
  X,
  SignIn,
  Plus,
  WifiSlash,
  Megaphone,
  Star,
  CheckCircle,
  Buildings,
  ShieldCheck,
  Chalkboard,
  Palette,
  Heart,
  GraduationCap,
  Racquet,
  Lightbulb,
  Briefcase,
  UserGear,
  ChatTeardropText,
} from "@phosphor-icons/react";
import { categories, imageURL, eventStatus } from "./data";
import { useUI } from "./ui";

export const icons = {
  home: House,
  discover: Compass,
  mine: Stack,
  calendar: CalendarBlank,
  messages: ChatCircleDots,
  settings: GearSix,
  wall: Chalkboard,
  creativity: Palette,
  activity: CalendarBlank,
  service: Heart,
  study: GraduationCap,
  booking: Racquet,
  makers: Lightbulb,
  workspace: Briefcase,
  accounts: UserGear,
  moderation: ShieldCheck,
  suggestions: ChatTeardropText,
  addClub: Plus,
};
export const labels = {
  home: "首页",
  discover: "发现社团",
  mine: "我的社团",
  workspace: "社团工作台",
  calendar: "活动日程",
  messages: "站内私信",
  wall: "校园墙",
  booking: "羽毛球场预约",
  accounts: "账号管理",
  addClub: "添加社团",
  moderation: "内容审核",
  suggestions: "建议管理",
  settings: "设置",
};
// 社团分类不再占侧栏入口，只在「发现社团」页作为筛选，见 data.js 的 categories。
export function Action({
  children,
  onClick,
  secondary = false,
  disabled = false,
  className = "",
  ...rest
}) {
  return (
    <button
      className={`${secondary ? "button secondary" : "button"} ${className}`}
      disabled={disabled}
      onClick={onClick}
      {...rest}
    >
      {children}
    </button>
  );
}
const PRIMARY_NAV = ["home", "discover", "mine", "calendar", "messages", "wall"];
// 低频入口只在展开态出现：折叠成图标后一列图标认不出来，也会把侧栏挤满
const SERVICE_NAV = ["workspace", "booking", "settings"];
const ADMIN_NAV = ["accounts", "moderation", "suggestions", "addClub"];

export function Sidebar({ page, navigate, data, collapsed = false, onToggle }) {
  const role = data.user?.role;
  const visible = (key) => {
    if (key === "workspace")
      return ["president", "vice_president", "teacher", "admin"].includes(role);
    if (["accounts", "moderation", "suggestions"].includes(key))
      return ["teacher", "admin"].includes(role);
    if (key === "addClub") return role === "admin";
    return true;
  };
  const item = (key) => {
    const label = labels[key],
      Icon = icons[key],
      count = data.counts?.[key] || 0;
    return (
      <button
        key={key}
        className={`nav-item ${page === key ? "selected" : ""}`}
        onClick={() => navigate(key)}
        aria-current={page === key ? "page" : undefined}
        aria-label={label}
        title={label}
      >
        <Icon size={18} weight="regular" />
        <span>{label}</span>
        {count > 0 && (
          <b className="badge" aria-label={`${count} 项待处理`}>
            {count > 99 ? "99+" : count}
          </b>
        )}
      </button>
    );
  };
  const primary = PRIMARY_NAV.filter(visible),
    services = SERVICE_NAV.filter(visible),
    admin = ADMIN_NAV.filter(visible);
  return (
    <aside className={"sidebar" + (collapsed ? " collapsed" : "")}>
      <div className="school-brand">
        <span className="school-brand-marks">
          <img
            className="sidebar-school-crest"
            src="../assets/crest.svg"
            alt="学校校徽"
            width="34"
            height="40"
          />
        </span>
        <div>
          <strong>青浦世外</strong>
          <small>校园社团管理</small>
        </div>
      </div>
      <nav aria-label="主导航">
        {collapsed ? (
          <>
            {primary.map(item)}
            <button
              className="nav-item sidebar-more"
              onClick={onToggle}
              aria-label="展开侧栏查看全部工具"
              title="展开侧栏查看全部工具"
            >
              <DotsThree size={18} weight="bold" />
            </button>
          </>
        ) : (
          <>
            <div className="sidebar-label">校园</div>
            {primary.map(item)}
            {services.length > 0 && <div className="sidebar-label">服务与工具</div>}
            {services.map(item)}
            {admin.length > 0 && <div className="sidebar-label">管理</div>}
            {admin.map(item)}
          </>
        )}
      </nav>
      <div className="sidebar-foot">
        <button
          className="sidebar-toggle"
          onClick={onToggle}
          aria-label={collapsed ? "展开侧栏" : "折叠侧栏"}
          title={collapsed ? "展开侧栏" : "折叠侧栏"}
          aria-expanded={!collapsed}
        >
          {collapsed ? <CaretDoubleRight size={16} /> : <CaretDoubleLeft size={16} />}
          <span>{collapsed ? "展开侧栏" : "折叠侧栏"}</span>
        </button>
      </div>
    </aside>
  );
}
export function WorkspaceHeader({ data, onSearch, navigate }) {
  const ui = useUI();
  return (
    <header className="workspace-header">
      <button
        className="search-trigger"
        onClick={onSearch}
        data-search-trigger
        aria-keyshortcuts="Control+K Meta+K"
        title={`搜索社团、日程或公告（${data.info.platform === "win32" ? "Ctrl K" : "⌘ K"}）`}
      >
        <MagnifyingGlass size={18} />
        <span>搜索社团、日程或公告</span>
        <kbd>{data.info.platform === "win32" ? "Ctrl K" : "⌘ K"}</kbd>
      </button>
      <button
        className="icon-button notification-trigger"
        aria-label="查看通知"
        onClick={() => ui.openNotifications()}
      >
        <Bell size={18} />
        {data.unread > 0 && <i />}
      </button>
      <button
        className="account-trigger"
        aria-label={data.user ? "打开个人资料" : "登录"}
        onClick={() => (data.user ? navigate("profile") : ui.login())}
      >
        <span className="avatar small">{(data.user?.name || "访").slice(0, 1)}</span>
        <span>{data.user?.name || "登录"}</span>
      </button>
    </header>
  );
}
export function Panel({ title, icon: Icon, action, onAction, children, className = "" }) {
  return (
    <section className={`panel ${className}`}>
      <div className="panel-heading">
        <h2>
          <Icon size={21} />
          {title}
        </h2>
        {action && (
          <button className="text-button" onClick={onAction}>
            {action}
            <CaretRight size={14} />
          </button>
        )}
      </div>
      {children}
    </section>
  );
}
export function Empty({ title, detail, icon: Icon = Buildings, action, onAction }) {
  return (
    <div className="empty">
      <span className="empty-icon">
        <Icon size={27} />
      </span>
      <strong>{title}</strong>
      {detail && <p>{detail}</p>}
      {action && (
        <button className="text-button accent" onClick={onAction}>
          {action}
          <ArrowUpRight size={14} />
        </button>
      )}
    </div>
  );
}
/**
 * 区块级状态：加载中 / 加载失败 / 空状态各块自己管。
 * 失败时不清空已加载的内容，只在这一块上方挂一条提示和一个只重试本区块的按钮。
 */
export function SectionStatus({ source, hasData = true, label = "内容", onRetry, children }) {
  const error = source?.error;
  return (
    <>
      {error && (
        <div className="section-error" role="alert">
          <span>
            {hasData ? `${label}更新失败，已保留上次的内容` : `${label}加载失败`}
          </span>
          {onRetry && (
            <button className="text-button accent" onClick={onRetry}>
              重试
            </button>
          )}
        </div>
      )}
      {source?.loading && !hasData && !error && (
        <div className="loading-state">
          <span className="live-dot" />
          正在同步{label}…
        </div>
      )}
      {children}
    </>
  );
}
export function ClubCard({ club, base, onOpen }) {
  const [failed, setFailed] = useState(false);
  const source = imageURL(club.clubItem, base);
  return (
    <button className="club-card" onClick={() => onOpen(club)}>
      <div className="club-cover">
        {source && !failed ? (
          <img
            src={source}
            alt={club.clubName || club.name}
            loading="lazy"
            decoding="async"
            onError={() => setFailed(true)}
          />
        ) : (
          <span>{(club.clubName || club.name || "社").slice(0, 1)}</span>
        )}
      </div>
      <div className="club-card-body">
        <span className="club-category">
          {(categories[club.clubClass] || "社团").replace("类社团", "")}
        </span>
        <h3>
          {club.clubName || club.name}
          <ArrowUpRight size={18} />
        </h3>
        {(club.sortDescription || club.slogan) && <p>{club.sortDescription || club.slogan}</p>}
      </div>
    </button>
  );
}

export function AnnouncementList({ items, onOpen, loading }) {
  if (loading && !items.length)
    return (
      <div className="skeleton-lines">
        <i />
        <i />
        <i />
      </div>
    );
  if (!items.length) return <Empty title="暂无可读取的公告" detail="校园公告发布后会显示在这里" />;
  return (
    <div className="announcement-list">
      {items.slice(0, 3).map((item, i) => (
        <button
          key={item.id}
          onClick={() => onOpen(item)}
          className={i === 0 ? "announcement featured-notice" : "announcement"}
        >
          <span className={`notice-dot dot-${i}`} />
          <div>
            <p>{item.title}</p>
          </div>
          <ArrowUpRight size={16} />
        </button>
      ))}
    </div>
  );
}
export function Timeline({ events, limit = 3, onOpen, user }) {
  const ui = useUI();
  if (!user)
    return (
      <Empty
        icon={CalendarBlank}
        title="登录后查看日程"
        detail="登录后同步本月社团活动与个人日历"
        action="登录校园账号"
        onAction={() => ui.login()}
      />
    );
  if (!events.length)
    return (
      <Empty
        icon={CalendarBlank}
        title="本月暂无日程"
        detail="已发布的社团活动和个人安排会出现在这里"
        action="管理我的日历"
        onAction={() => ui.navigate("calendar")}
      />
    );
  return (
    <div className="timeline">
      {events.slice(0, limit).map((event) => (
        <button key={event.id} className="timeline-row" onClick={() => onOpen(event)}>
          <span className="timeline-dot" />
          <div>
            <strong>
              {event.start?.slice(5, 10).replace("-", "月")}日{" "}
              <small>
                {event.start?.slice(11, 16)} — {event.end?.slice(11, 16)}
              </small>
            </strong>
            <p>
              {event.clubName ? `${event.clubName} · ` : ""}
              {event.title}
            </p>
          </div>
          <span className={`status ${eventStatus(event) === "进行中" ? "green" : ""}`}>
            {eventStatus(event)}
          </span>
        </button>
      ))}
    </div>
  );
}
export function Modal({
  title,
  children,
  onClose,
  wide = false,
  className = "",
  initialFocusRef,
  returnFocus,
}) {
  const ref = useRef();
  const opener = useRef(null);
  const returnTo = useRef(returnFocus);
  returnTo.current = returnFocus;
  const titleId = useId();
  useLayoutEffect(() => {
    const node = ref.current;
    // 记住是谁打开的弹窗，关闭后把焦点还回去（键盘用户不会掉到页面顶部）
    opener.current = document.activeElement;
    node.showModal();
    const first = node.querySelector(
      "button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [href], [tabindex='0']",
    );
    (initialFocusRef?.current || first)?.focus();
    return () => {
      node.close();
      const back = (typeof returnTo.current === "function" ? returnTo.current() : null) || opener.current;
      if (!back || !back.isConnected || typeof back.focus !== "function") return;
      // 如果紧接着又打开了别的弹窗，焦点交给新弹窗，不要抢回来
      requestAnimationFrame(() => {
        if (document.querySelector("dialog[open]")) return;
        back.focus();
      });
    };
  }, [initialFocusRef]);
  return (
    <dialog
      ref={ref}
      className={`modal ${wide ? "wide" : ""} ${className}`}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target !== e.currentTarget) return;
        const { left, right, top, bottom } = e.currentTarget.getBoundingClientRect();
        if (e.clientX < left || e.clientX > right || e.clientY < top || e.clientY > bottom) {
          onClose();
        }
      }}
    >
      <div className="modal-heading">
        <h2 id={titleId}>{title}</h2>
        <button className="icon-button" aria-label="关闭" onClick={onClose}>
          <X size={21} />
        </button>
      </div>
      {children}
    </dialog>
  );
}
