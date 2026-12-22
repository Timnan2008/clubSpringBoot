import React, { useEffect, useRef, useState } from "react";
import {
  Buildings,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Plus,
  Users,
  Star,
  CalendarBlank,
  ArrowClockwise,
  ShieldCheck,
  PlayCircle,
} from "@phosphor-icons/react";
import { categories, imageURL } from "./data";
import { recallList, rememberList } from "./browse-memory.mjs";
import { clubVisualMotif, clubVisualTheme } from "./clubVisualTheme";
import { ClubConfetti, ClubOrnaments } from "./ClubOrnaments";
import ClubLogo from "./ClubLogo";
import { Action, Panel, Empty, ClubCard, Modal, SectionStatus } from "./components";
import PixelTransition from "./site/PixelTransition";
import PixelCard from "./site/PixelCard";
import {
  Heading,
  Field,
  Form,
  Feedback,
  ResourceState,
  useResource,
  useUI,
  write,
  dateText,
} from "./ui";
const plain = (value) =>
  String(value || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .trim();
const sameVideo = (a, b) => {
  try {
    return new URL(a).href === new URL(b).href;
  } catch {
    return a === b;
  }
};
// 作品视频在主窗口只做静音预览；播放交给独立小窗，主窗口可以继续浏览。
function ClubFilm({ name, src }) {
  const [open, setOpen] = useState(false),
    [opening, setOpening] = useState(false),
    [failed, setFailed] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    // 先取一次当前状态：从别的社团返回时，按钮仍显示「小窗播放中」。
    window.clubDesktop
      ?.videoState?.()
      .then((state) => active && setOpen(Boolean(state?.open) && sameVideo(state?.src, src)))
      .catch(() => {});
    const off = window.clubDesktop?.onVideoState?.((state) => {
      setOpen(Boolean(state?.open) && sameVideo(state?.src, src));
    });
    return () => {
      active = false;
      off?.();
    };
  }, [src]);
  const play = async () => {
    setError("");
    setOpening(true);
    try {
      const result = await window.clubDesktop.openVideo({
        src,
        title: `${name} · 作品视频`,
      });
      if (!result?.ok) setError(result?.message || "小窗暂时无法打开");
    } catch (e) {
      setError(e.message || "小窗暂时无法打开");
    } finally {
      setOpening(false);
    }
  };
  return (
    <figure className="club-film">
      <div className="club-film-frame">
        {failed ? (
          <p className="club-film-fallback" role="status">
            视频预览暂时不可用
          </p>
        ) : (
          <video
            src={src}
            muted
            preload="metadata"
            playsInline
            tabIndex={-1}
            aria-hidden="true"
            onError={() => setFailed(true)}
          />
        )}
        <button
          type="button"
          className="club-film-open"
          onClick={play}
          disabled={opening}
          aria-label={open ? `定位${name}的作品播放小窗` : `用小窗播放${name}的作品视频`}
        >
          <span className="club-film-open-pill">
            <PlayCircle size={22} weight="fill" aria-hidden="true" />
            {opening ? "正在打开…" : open ? "小窗播放中" : "小窗播放"}
          </span>
        </button>
      </div>
      <figcaption>
        <strong>作品视频</strong>
        <span>独立小窗播放，主窗口可以继续浏览社团</span>
      </figcaption>
      {open && (
        <p className="club-film-status" role="status">
          正在小窗播放。关闭小窗后声音停止。
        </p>
      )}
      {error && (
        <p className="club-film-error" role="alert">
          {error}
        </p>
      )}
    </figure>
  );
}
export function ClubList({ category = "all", mine = false }) {
  const ui = useUI(),
    { data } = ui;
  // 记住筛选和关键词：从列表进详情再返回时恢复原来的查看范围
  const listKey = mine ? "mine" : category === "all" ? "discover" : "";
  const saved = recallList(listKey);
  const [query, setQuery] = useState(saved?.query || ""),
    [filter, setFilter] = useState(category === "all" ? saved?.filter || "all" : category);
  const effective = category === "all" ? filter : category;
  useEffect(() => {
    if (listKey) rememberList(listKey, { query, filter: effective });
  }, [listKey, query, effective]);
  const source = mine
    ? data.mine.map((m) => ({
        ...data.clubs.find((c) => String(c.id) === String(m.id)),
        ...m,
        clubName: m.name,
        sortDescription: m.slogan,
      }))
    : data.clubs;
  const list = source.filter(
    (c) =>
      (effective === "all" || c.clubClass === effective) &&
      `${c.clubName} ${c.clubNameEn} ${c.sortDescription}`
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  // 社团列表自己的数据源：断网重试只刷这一块，不重载整个页面
  const listSource = mine ? "mine" : "clubs";
  const section = data.sources?.[listSource];
  const sectionLoading = Boolean(section?.loading);
  return (
    <>
      <Heading
        title={mine ? "我的社团" : categories[effective] || "发现社团"}
        detail={mine ? undefined : "从兴趣出发，看看同学们正在做什么。"}
      >
        {mine && (
          <Action secondary onClick={() => ui.navigate("workspace")}>
            <ShieldCheck size={17} />
            社团工作台
          </Action>
        )}
      </Heading>
      {mine && !data.user ? (
        <Gate />
      ) : (
        <>
          <section className="catalog-tools" aria-label="筛选社团">
            <div className="catalog-tools-head">
              <h2>筛选社团</h2>
              <span className="result-count" role="status">
                {sectionLoading ? "加载中…" : `${list.length} 个社团`}
              </span>
              <button
                className="text-button"
                onClick={() => data.refreshSource(listSource)}
                disabled={sectionLoading}
                aria-label="刷新数据"
              >
                <ArrowClockwise size={15} />
                刷新
              </button>
            </div>
            <div className="catalog-search">
              <input
                aria-label="按社团名称筛选"
                placeholder="按名称筛选…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              {query && (
                <button aria-label="清除筛选" onClick={() => setQuery("")}>
                  ×
                </button>
              )}
            </div>
            <div className="catalog-filters" role="group" aria-label="社团类别">
              {[["all", "全部社团"], ...Object.entries(categories)].map(([key, label]) => (
                <button
                  key={key}
                  aria-pressed={effective === key}
                  onClick={() =>
                    category === "all"
                      ? setFilter(key)
                      : ui.navigate(key === "all" ? "discover" : key)
                  }
                >
                  {label.replace("类社团", "")}
                </button>
              ))}
            </div>
          </section>
          <SectionStatus
            source={section}
            hasData={source.length > 0}
            label="社团列表"
            onRetry={() => data.refreshSource(listSource)}
          >
            {list.length ? (
              <div className="catalog-grid">
                {list.map((c) => (
                  <ClubCard key={c.id} club={c} base={data.info.baseURL} onOpen={ui.showClub} />
                ))}
              </div>
            ) : (
              <Empty
                title={
                  query ? "没有找到相符的社团" : mine ? "还没有加入社团" : "这一类暂时没有社团"
                }
                detail={query ? "换个关键词再试试" : "有新的社团时，会显示在这里"}
                action={mine ? "去发现社团" : undefined}
                onAction={() => ui.navigate("discover")}
              />
            )}
          </SectionStatus>
        </>
      )}
    </>
  );
}
export function Gate({ title = "登录后使用校园服务" }) {
  const ui = useUI();
  return (
    <div className="full-empty">
      <Empty
        icon={ShieldCheck}
        title={title}
        detail="使用原来的校园账号，就能在软件里继续。"
        action="登录校园账号"
        onAction={ui.login}
      />
    </div>
  );
}
function useSystemReducedMotion() {
  const [reducedMotion, setReducedMotion] = useState(
    () => matchMedia("(prefers-reduced-motion: reduce)").matches,
  );

  useEffect(() => {
    const preference = matchMedia("(prefers-reduced-motion: reduce)");
    const change = () => setReducedMotion(preference.matches);
    preference.addEventListener("change", change);
    return () => preference.removeEventListener("change", change);
  }, []);

  return reducedMotion;
}

function ClubCloudField() {
  return (
    <iframe
      className="club-cloud-field"
      title="Cloud Field"
      src="./cloud-field-frame.html"
      sandbox="allow-scripts"
      aria-hidden="true"
      tabIndex={-1}
    />
  );
}

function ClubJoinButton({ onApply }) {
  const frame = useRef(null);
  const [ready, setReady] = useState(false);
  const [loadEffect, setLoadEffect] = useState(false);
  const [placeholderFocused, setPlaceholderFocused] = useState(false);
  const showPlaceholder = !ready || placeholderFocused;

  useEffect(() => {
    const timer = window.setTimeout(() => setLoadEffect(true), 300);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const receive = ({ source, origin, data }) => {
      if (origin !== "null" || source !== frame.current?.contentWindow) return;
      if (data === "club-join-ready") setReady(true);
      if (data === "club-join-requested") {
        onApply(() => frame.current?.contentWindow?.postMessage("club-join-focus", "*"));
      }
    };
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [onApply]);

  return (
    <div className="club-join">
      {showPlaceholder && (
        <Action
          className="club-join-placeholder"
          onClick={() => onApply()}
          onFocus={() => setPlaceholderFocused(true)}
          onBlur={() => setPlaceholderFocused(false)}
        >
          申请加入
          <ArrowRight size={16} aria-hidden="true" />
        </Action>
      )}
      {loadEffect && (
        <iframe
          ref={frame}
          className="club-join-frame"
          title="社团申请"
          src="./star-portal-frame.html"
          sandbox="allow-scripts"
          hidden={showPlaceholder}
        />
      )}
    </div>
  );
}

export function ClubDetail({ club, reducedMotion }) {
  const ui = useUI(),
    r = useResource("club", { id: club.id }),
    status = useResource("join", { id: club.id }, !!ui.data.user);
  const [applying, setApplying] = useState(false),
    [tab, setTab] = useState("intro"),
    [meme, setMeme] = useState(1);
  const c = { ...club, ...(r.data || {}) };
  const joined =
    status.data?.status === "member" || ui.data.mine.some((m) => String(m.id) === String(c.id));
  const pending = status.data?.status === "pending";
  const applicationReturnFocus = useRef(null);
  const systemReducedMotion = useSystemReducedMotion();
  const showEffects = !reducedMotion && !systemReducedMotion && !ui.data.info.readOnly;
  const lowPower =
    (navigator.hardwareConcurrency > 0 && navigator.hardwareConcurrency <= 2) ||
    (navigator.deviceMemory > 0 && navigator.deviceMemory <= 2);
  const openApplication = (returnFocus) => {
    if (!ui.data.user) return ui.login(returnFocus);
    applicationReturnFocus.current = returnFocus;
    setApplying(true);
  };
  const closeApplication = () => {
    setApplying(false);
    if (applicationReturnFocus.current) requestAnimationFrame(applicationReturnFocus.current);
  };
  const clubId = Number(c.id);
  const heroTheme = clubVisualTheme(c);
  const description = plain(c.clubDescription) || plain(c.sortDescription);
  const descriptionEn = plain(c.clubDescriptionEn);
  const video = imageURL(c.video, ui.data.info.baseURL);
  const leaders = [
    ["社长", c.president, c.presidentEn],
    ["副社长", c.vicePresident, c.vicePresidentEn],
    ["指导老师", c.teacher, c.teacherEn],
  ].filter(([, name]) => name);
  const emblem = <ClubLogo club={c} base={ui.data.info.baseURL} />;
  return (
    <>
      <button className="text-button accent back-button" onClick={() => ui.backFromClub()}>
        <ArrowLeft size={18} />
        返回社团
      </button>
      <section className="club-hero" data-club-theme={heroTheme}>
        {showEffects && !lowPower && <ClubCloudField />}
        <ClubOrnaments motif={clubVisualMotif(c, heroTheme)} />
        <ClubConfetti key={clubId} />
        <div className="club-emblem">
          {clubId === 28 ? (
            <PixelCard
              variant="blue"
              className="site-logo-card"
              noFocus
              colors="#7dd3fc,#38bdf8,#796094"
              speed={25}
              gap={8}
            >
              {emblem}
            </PixelCard>
          ) : (
            <PixelTransition
              className="site-logo-card"
              gridSize={16}
              onActivate={() => setMeme((n) => (n % 3) + 1)}
              firstContent={<div className="club-pixel-front">{emblem}</div>}
              secondContent={
                <div className="club-pixel-meme">
                  <img src={`../assets/club-memes/cat-${meme}.png`} alt="猫咪表情包" />
                </div>
              }
            />
          )}
        </div>
        <div className="club-hero-copy">
          <span className="detail-label">
            {categories[c.clubClass] || "校园社团"}
            {c.greatClub ? " / 优秀社团" : ""}
          </span>
          <h1>{c.clubName}</h1>
          {c.clubNameEn && <p>{c.clubNameEn}</p>}
          {c.sortDescription && <p className="hero-slogan">{c.sortDescription}</p>}
        </div>
        <div className="club-hero-action">
          {joined || pending ? (
            <Action disabled>{joined ? "已加入" : "申请已提交"}</Action>
          ) : showEffects ? (
            <ClubJoinButton onApply={openApplication} />
          ) : (
            <Action onClick={() => openApplication()}>
              <Plus size={18} />
              申请加入
            </Action>
          )}
          {joined && (
            <Action secondary onClick={() => ui.navigate("workspace")}>
              管理与活动
            </Action>
          )}
        </div>
      </section>
      <div className="tabs section-tabs club-detail-tabs" role="group" aria-label="社团详情栏目">
        {[
          ["intro", "社团介绍"],
          ["people", "社团负责人"],
        ].map(([key, label]) => (
          <button
            key={key}
            className={tab === key ? "active" : ""}
            aria-pressed={tab === key}
            onClick={() => setTab(key)}
          >
            {label}
          </button>
        ))}
      </div>
      <ResourceState resource={r}>
        {tab === "intro" ? (
          <div className="detail-columns">
            <Panel title="关于这个社团" icon={Buildings} className="club-detail-panel">
              {(description || !descriptionEn) && (
                <p className="long-copy">{description || "社团还没有填写详细介绍。"}</p>
              )}
              {descriptionEn && (
                <p className="long-copy club-description-en" lang="en">{descriptionEn}</p>
              )}
              {video && <ClubFilm name={c.clubName} src={video} />}
            </Panel>
            <Panel title="社团信息" icon={Star} className="club-detail-panel">
              <dl className="info-list">
                <dt>类别</dt>
                <dd>{categories[c.clubClass] || "未分类"}</dd>
                <dt>社长</dt>
                <dd>{c.president || "暂未公布"}</dd>
                {c.vicePresident && (
                  <>
                    <dt>副社长</dt>
                    <dd>{c.vicePresident}</dd>
                  </>
                )}
                <dt>指导老师</dt>
                <dd>{c.teacher || "暂未公布"}</dd>
                <dt>我的状态</dt>
                <dd>
                  {joined
                    ? "已加入"
                    : pending
                      ? "等待审核"
                      : ui.data.user
                        ? "尚未加入"
                        : "访客浏览"}
                </dd>
              </dl>
            </Panel>
          </div>
        ) : (
          <Panel title="社团负责人" icon={Users} className="club-detail-panel">
            {leaders.length > 0 ? (
              <div className="leader-grid">
                {leaders.map(([role, name, en]) => (
                  <div className="leader-card" key={role}>
                    <span className="avatar" aria-hidden="true">
                      {name.slice(0, 1)}
                    </span>
                    <div>
                      <small>{role}</small>
                      <h3>{name}</h3>
                      {en && <p lang="en">{en}</p>}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="long-copy">这个社团暂未公布负责人。</p>
            )}
          </Panel>
        )}
      </ResourceState>
      {applying && (
        <Modal title={`申请加入 · ${c.clubName}`} onClose={closeApplication}>
          <p className="detail-text">向社团介绍一下你自己，负责人审核后会通知你。</p>
          <Form
            label="提交申请"
            onSubmit={async (f) => {
              await write("join", { id: c.id, body: { note: f.get("note") } });
              setApplying(false);
              status.reload();
              ui.data.refresh();
              ui.toast("申请已提交，等待社团审核");
            }}
          >
            <Field label="想对社团说的话">
              <textarea
                name="note"
                maxLength={1000}
                rows={5}
                placeholder="你的兴趣、想加入的原因…"
              />
            </Field>
          </Form>
        </Modal>
      )}
    </>
  );
}
export function Workspace() {
  const ui = useUI();
  if (!ui.data.user) return <Gate />;
  return <WorkspaceInside />;
}
function WorkspaceInside() {
  const ui = useUI(),
    r = useResource("workspace");
  const [club, setClub] = useState(""),
    [tab, setTab] = useState("overview"),
    [create, setCreate] = useState(false);
  const clubs = r.data?.clubs || [];
  const id = club || String(clubs[0]?.id || "");
  const content = useResource(
    tab === "members" ? "members" : tab === "requests" ? "requests" : "clubWorkspace",
    { id },
    !!id,
  );
  return (
    <>
      <Heading title="社团工作台" detail="在这里管理社团成员、活动和加入申请。">
        {id && (
          <select value={id} aria-label="选择管理社团" onChange={(e) => setClub(e.target.value)}>
            {clubs.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        )}
      </Heading>
      <ResourceState resource={r}>
        {!id ? (
          <Empty title="暂无可以管理的社团" detail="社长、指导老师和获授权的成员可使用工作台。" />
        ) : (
          <>
            <div className="tabs section-tabs">
              {[
                ["overview", "活动与文档"],
                ["members", "成员"],
                ["requests", "入社申请"],
              ].map(([key, label]) => (
                <button
                  key={key}
                  className={tab === key ? "active" : ""}
                  onClick={() => setTab(key)}
                >
                  {label}
                </button>
              ))}
            </div>
            <ResourceState resource={content}>
              {tab === "overview" ? (
                <>
                  <Panel
                    title="社团活动"
                    icon={CalendarBlank}
                    action="创建活动"
                    onAction={() => setCreate(true)}
                  >
                    {content.data?.activities?.length ? (
                      content.data.activities.map((e) => (
                        <div className="native-row" key={e.id}>
                          <div>
                            <strong>{e.title}</strong>
                            <p>
                              {dateText(e.start)} · {e.location || "未填地点"}
                            </p>
                          </div>
                          <span className="status">{e.status || "已发布"}</span>
                        </div>
                      ))
                    ) : (
                      <Empty title="还没有活动" detail="点击“创建活动”安排社团活动。" />
                    )}
                  </Panel>
                  {!!content.data?.documents?.length && (
                    <Panel title="社团文档" icon={Buildings}>
                      {content.data.documents.map((d) => (
                        <div className="native-row" key={d.id}>
                          <strong>{d.title || d.name || "社团文档"}</strong>
                        </div>
                      ))}
                    </Panel>
                  )}
                </>
              ) : tab === "members" ? (
                <Panel title="社团成员" icon={Users}>
                  {(Array.isArray(content.data) ? content.data : content.data?.members || [])
                    .length ? (
                    (Array.isArray(content.data) ? content.data : content.data.members).map(
                      (m, i) => (
                        <div className="native-row" key={m.id || i}>
                          <span className="avatar">{(m.name || "同").slice(0, 1)}</span>
                          <div>
                            <strong>{m.name || m.username}</strong>
                            <p>{m.nameEn || m.usernameEn || ""}</p>
                          </div>
                          <span className="status">
                            {{ member: "成员", president: "社长", teacher: "老师" }[m.role] ||
                              m.role ||
                              "成员"}
                          </span>
                        </div>
                      ),
                    )
                  ) : (
                    <Empty title="没有可显示的成员" />
                  )}
                </Panel>
              ) : (
                <Panel title="入社申请" icon={ShieldCheck}>
                  {(Array.isArray(content.data) ? content.data : content.data?.requests || [])
                    .length ? (
                    (Array.isArray(content.data) ? content.data : content.data.requests).map(
                      (q) => <RequestRow key={q.id} q={q} club={id} reload={content.reload} />,
                    )
                  ) : (
                    <Empty title="暂时没有待处理申请" />
                  )}
                </Panel>
              )}
            </ResourceState>
          </>
        )}
      </ResourceState>
      {create && (
        <Modal title="创建社团活动" onClose={() => setCreate(false)}>
          <ActivityForm
            action="clubEvent"
            extra={{ club: id }}
            onDone={() => {
              setCreate(false);
              content.reload();
              ui.data.refresh();
              ui.toast("活动已创建");
            }}
          />
        </Modal>
      )}
    </>
  );
}
function RequestRow({ q, club, reload }) {
  const [busy, set] = useState(false),
    [error, setError] = useState("");
  return (
    <div className="request-row">
      <div>
        <strong>{q.name || q.account?.name || q.applicantName || "入社申请"}</strong>
        <p>{q.note || "没有留言"}</p>
      </div>
      <div className="button-row">
        {q.status && q.status !== "pending" ? (
          <span className="status">{q.status === "approved" ? "已通过" : "未通过"}</span>
        ) : (
          [
            ["approved", "通过"],
            ["declined", "不通过"],
          ].map(([status, label]) => (
            <Action
              secondary
              disabled={busy}
              key={status}
              onClick={async () => {
                set(true);
                try {
                  await write("joinReview", { club, id: q.id, body: { status } });
                  reload();
                } catch (e) {
                  setError(e.message);
                } finally {
                  set(false);
                }
              }}
            >
              {label}
            </Action>
          ))
        )}
      </div>
      <Feedback error={error} />
    </div>
  );
}
export function ActivityForm({ action = "calendarAdd", extra = {}, initial = {}, onDone }) {
  return (
    <Form
      label={initial.id ? "保存日程" : "创建活动"}
      onSubmit={async (f) => {
        const start = f.get("start"),
          end = f.get("end");
        if (end <= start) throw Error("结束时间要在开始时间之后");
        await write(action, {
          ...extra,
          body: {
            title: f.get("title"),
            start,
            end,
            location: f.get("location"),
            description: f.get("description"),
            ...(action === "clubEvent"
              ? { participants: Number(f.get("participants")) }
              : {
                  kind: initial.kind || "event",
                  reminderMinutes: initial.reminderMinutes ?? 0,
                  completed: initial.completed ?? false,
                }),
          },
        });
        onDone();
      }}
    >
      <Field
        label="名称"
        name="title"
        required
        maxLength={100}
        defaultValue={initial.title || ""}
      />
      <div className="form-grid">
        <Field
          label="开始时间"
          name="start"
          type="datetime-local"
          required
          defaultValue={initial.start?.slice(0, 16) || ""}
        />
        <Field
          label="结束时间"
          name="end"
          type="datetime-local"
          required
          defaultValue={initial.end?.slice(0, 16) || ""}
        />
      </div>
      <Field label="地点" name="location" maxLength={150} defaultValue={initial.location || ""} />
      {action === "clubEvent" && (
        <Field
          label="预计参加人数"
          name="participants"
          type="number"
          min={0}
          max={5000}
          defaultValue={0}
        />
      )}
      <Field label="说明">
        <textarea
          name="description"
          rows={4}
          maxLength={3000}
          defaultValue={initial.description || ""}
        />
      </Field>
    </Form>
  );
}
