import React from "react";
import DarkVeil from "./site/DarkVeil";
import { useAppearance } from "./Appearance";
import { ArrowClockwise, ArrowUpRight, CaretRight, Megaphone } from "@phosphor-icons/react";
import { useUI } from "./ui";
import {
  Action,
  ClubCard,
  AnnouncementList,
  Timeline,
  Empty,
  SectionStatus,
  icons,
  labels,
} from "./components";

// 第一屏的顺序：评选、近期活动、常用入口；其余内容往后放
const SHORTCUTS = ["discover", "mine", "calendar", "messages"];

export default function Home({ onNotice, onNotices, onEvent, reduced }) {
  const { data, navigate, showClub, toast } = useUI();
  const { value, theme } = useAppearance();
  const featured = data.clubs.filter((c) => c.greatClub).slice(0, 6);
  const recommended = featured.length ? featured : data.clubs.slice(0, 6);
  const sources = data.sources || {};
  const eventSection = sources.events;
  const clubSection = sources.clubs;
  const noticeSection = sources.notices;
  const openExhibition = async () => {
    try {
      await window.clubDesktop.openCampusPage("/page/club-exhibition");
    } catch {
      toast("评选页暂时打不开，请稍后再试");
    }
  };
  return (
    <div className="site-home">
      <section className="site-home-hero">
        <div className="site-home-backdrop" aria-hidden="true">
          {!reduced && (
            <DarkVeil
              key={`${theme}:${value.accent}`}
              speed={0.4}
              resolutionScale={0.5}
              verticalOffset={0.6}
              lightMode={theme === "light"}
              tintColor={value.accent}
            />
          )}
        </div>
        <div className="site-home-title">
          <h1>校园社团</h1>
          <p>评选、近期活动与常用入口</p>
          <div className="site-home-actions">
            <Action onClick={() => navigate("discover")}>
              全部社团
              <ArrowUpRight size={16} />
            </Action>
            <Action
              secondary
              onClick={() => data.refresh()}
              disabled={data.loading}
              aria-label="刷新数据"
            >
              <ArrowClockwise size={16} className={data.loading ? "spin" : ""} />
              刷新
            </Action>
          </div>
        </div>
      </section>
      <section className="home-focus" aria-label="评选与常用入口">
        <article className="home-award">
          <h2>优秀社长评选</h2>
          <p>评选开放时可在网页版提交与投票。</p>
          <Action secondary onClick={openExhibition}>
            打开评选页
            <ArrowUpRight size={16} />
          </Action>
        </article>
        <nav className="home-shortcuts" aria-label="常用入口">
          {SHORTCUTS.map((key) => {
            const Icon = icons[key];
            return (
              <button key={key} onClick={() => navigate(key)}>
                <span>{labels[key]}</span>
                <Icon size={18} weight="regular" />
              </button>
            );
          })}
        </nav>
      </section>
      {data.user && (data.events.length > 0 || eventSection?.error) && (
        <section className="site-home-events">
          <div className="section-heading">
            <h2>近期活动</h2>
            <button className="text-button" onClick={() => navigate("calendar")}>
              我的日历
              <CaretRight size={14} />
            </button>
          </div>
          <SectionStatus
            source={eventSection}
            hasData={data.events.length > 0}
            label="近期活动"
            onRetry={() => data.refreshSource("events")}
          >
            <Timeline events={data.events} user={data.user} onOpen={onEvent} />
          </SectionStatus>
        </section>
      )}
      <section className="site-home-clubs">
        <div className="section-heading">
          <h2>优秀社团展示</h2>
          <button className="text-button" onClick={() => navigate("discover")}>
            全部社团
            <ArrowUpRight size={16} />
          </button>
        </div>
        <SectionStatus
          source={clubSection}
          hasData={data.clubs.length > 0}
          label="社团列表"
          onRetry={() => data.refreshSource("clubs")}
        >
          {recommended.length ? (
            <div className="home-club-grid">
              {recommended.map((c) => (
                <ClubCard key={c.id} club={c} base={data.info.baseURL} onOpen={showClub} />
              ))}
            </div>
          ) : clubSection?.error ? null : (
            <Empty title={clubSection?.loading ? "正在加载社团…" : "暂无社团"} />
          )}
        </SectionStatus>
      </section>
      {(!!data.notices.length || noticeSection?.error) && (
        <section className="site-home-notices">
          <div className="section-heading">
            <h2>
              <Megaphone size={21} />
              公告栏
            </h2>
            <button className="text-button" onClick={onNotices}>
              全部公告
              <CaretRight size={14} />
            </button>
          </div>
          <SectionStatus
            source={noticeSection}
            hasData={data.notices.length > 0}
            label="公告栏"
            onRetry={() => data.refreshSource("notices")}
          >
            <AnnouncementList
              items={data.notices}
              onOpen={onNotice}
              loading={noticeSection?.loading}
            />
          </SectionStatus>
        </section>
      )}
    </div>
  );
}
