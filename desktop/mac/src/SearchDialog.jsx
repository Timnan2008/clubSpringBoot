import React, { useEffect, useId, useRef, useState } from "react";
import {
  ArrowUpRight,
  Buildings,
  CalendarBlank,
  CaretRight,
  MagnifyingGlass,
  Megaphone,
  Sparkle,
  WaveSine,
  X,
} from "@phosphor-icons/react";
import { Modal } from "./components";
import { categories, imageURL } from "./data";
import { clubVisualMotif, clubVisualTheme } from "./clubVisualTheme";
import { ClubMotifIcon } from "./ClubOrnaments";
import { useUI } from "./ui";

const resultIcons = { club: Buildings, event: CalendarBlank, notice: Megaphone };
const scopes = [
  { id: "all", label: "全部", icon: MagnifyingGlass },
  { id: "club", label: "社团", icon: Buildings },
  { id: "event", label: "日程", icon: CalendarBlank },
  { id: "notice", label: "公告", icon: Megaphone },
];
const featuredClubNames = ["合唱社", "编程社", "足球社"];
const recentSearchKey = "club-recent-searches";
let recommendationOffset = 0;

function getRecommendedClubs(clubs, offset) {
  const byId = new Map(clubs.map((club) => [String(club.id), club]));
  const ranked = [...byId.values()].sort(
    (a, b) => Number(b.greatClub ?? 0) - Number(a.greatClub ?? 0),
  );
  const preferred = featuredClubNames
    .map((name) => ranked.find((club) => club.clubName?.trim() === name))
    .filter(Boolean);
  const ordered = [...new Set([...preferred, ...ranked])];
  if (!ordered.length) return [];
  const step = ordered.length <= 3 ? 1 : 3;
  const start = (offset * step) % ordered.length;
  return Array.from({ length: Math.min(3, ordered.length) }, (_, index) =>
    ordered[(start + index) % ordered.length],
  );
}

function loadRecentSearches() {
  try {
    const stored = JSON.parse(localStorage.getItem(recentSearchKey) || "[]");
    return Array.isArray(stored)
      ? stored.filter((value) => typeof value === "string" && value.trim()).slice(0, 6)
      : [];
  } catch {
    return [];
  }
}

function getResults({ clubs, events, notices }, query, scope) {
  const term = query.toLowerCase();
  const clubMatches = scope === "all" || scope === "club"
    ? clubs
        .filter((club) =>
          [club.clubName, club.clubNameEn, club.sortDescription]
            .filter(Boolean)
            .join(" ")
            .toLowerCase()
            .includes(term),
        )
        .slice(0, 8)
    : [];
  const results = clubMatches.map((club) => ({
    key: `club-${club.id}`,
    type: "club",
    title: club.clubName,
    detail: categories[club.clubClass] || "社团",
    topic: clubVisualTheme(club),
    value: club,
  }));
  if (scope === "club") return results;

  const otherMatches = [
    ...events.map((value) => ({ type: "event", detail: "日程", value })),
    ...notices.map((value) => ({ type: "notice", detail: "公告", value })),
  ]
    .filter(
      ({ type, value }) =>
        (scope === "all" || scope === type) && value.title?.toLowerCase().includes(term),
    )
    .slice(0, 5);
  const otherResults = otherMatches.map((result, index) => ({
    ...result,
    key: `${result.type}-${result.value.id ?? result.value.title}-${index}`,
    title: result.value.title,
    topic: result.type,
  }));
  return scope === "all" ? results.concat(otherResults) : otherResults;
}

function ResultTitle({ title, query }) {
  const index = query ? title.toLowerCase().indexOf(query.toLowerCase()) : -1;
  if (index < 0) return title;
  const end = index + query.length;
  return (
    <>
      {title.slice(0, index)}
      <mark>{title.slice(index, end)}</mark>
      {title.slice(end)}
    </>
  );
}

function ClubLogo({ club, base, size, fallbackMotif }) {
  const [failed, setFailed] = useState(false);
  const source = imageURL(club?.clubItem, base);
  if (!source || failed)
    return (
      <ClubMotifIcon
        motif={fallbackMotif}
        size={size}
        weight="duotone"
        aria-hidden="true"
      />
    );
  return (
    <img
      className="search-club-logo"
      src={source}
      alt=""
      width={size}
      height={size}
      loading="eager"
      decoding="async"
      onError={() => setFailed(true)}
    />
  );
}

function SearchResultIcon({ result, size, base }) {
  if (result.type === "club") {
    return <ClubLogo
      club={result.value}
      base={base}
      size={size}
      fallbackMotif={clubVisualMotif(result.value, result.topic)}
    />;
  }
  const Icon = resultIcons[result.type];
  return <Icon size={size} weight="duotone" aria-hidden="true" />;
}

function SearchPreview({ result, base }) {
  const description =
    result.type === "club"
      ? result.value.sortDescription || result.value.clubNameEn
      : [result.value.start?.replace("T", " ").slice(0, 16), result.value.location]
          .filter(Boolean)
          .join(" · ");

  return (
    <aside className="search-preview" data-topic={result.topic} aria-label="所选结果预览">
      <div className="search-preview-art" aria-hidden="true">
        <span className="search-art-orbit" />
        <span className="search-art-spark" />
        <SearchResultIcon result={result} size={54} base={base} />
      </div>
      <div className="search-preview-copy">
        <span className="search-preview-type">{result.detail}</span>
        <h3>{result.title}</h3>
        {description && <p>{description}</p>}
      </div>
    </aside>
  );
}

function ClubShowcase({ clubs, labelId, firstCardRef, onOpen }) {
  return (
    <section className="club-showcase" aria-labelledby={labelId}>
      <h3 className="club-showcase-heading" id={labelId}>推荐社团</h3>
      <div className="club-showcase-grid">
        {clubs.map((club, index) => {
          const featured = index === 0;
          const theme = clubVisualTheme(club);
          const motif = clubVisualMotif(club, theme);
          const description = club.sortDescription || club.clubNameEn;
          return (
            <button
              key={club.id}
              ref={featured ? firstCardRef : undefined}
              type="button"
              className={featured ? "club-showcase-card club-showcase-featured" : "club-showcase-card"}
              data-topic={theme}
              data-motif={motif}
              aria-label={club.clubName}
              onClick={() => onOpen(club)}
            >
              <span className="club-showcase-art" aria-hidden="true">
                <span className="club-showcase-lines" />
                <span className="club-showcase-emblem">
                  <ClubMotifIcon motif={motif} weight="duotone" />
                </span>
                {motif === "music" && <WaveSine className="club-showcase-melody" weight="light" />}
              </span>
              <span className="club-showcase-copy">
                <small>{categories[club.clubClass] || "社团"}</small>
                <strong>{club.clubName}</strong>
                {featured && description && <span>{description}</span>}
              </span>
              <span className="club-showcase-arrow" aria-hidden="true">
                <ArrowUpRight weight="bold" />
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

export default function SearchDialog({ data, onClose, onClub, onDetail }) {
  const ui = useUI();
  const inputRef = useRef(null);
  const listRef = useRef(null);
  const firstCardRef = useRef(null);
  const listId = useId();
  const hintId = `${listId}-hints`;
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState("all");
  const [activeIndex, setActiveIndex] = useState(0);
  const [rotation] = useState(() => recommendationOffset++);
  const [recentSearches, setRecentSearches] = useState(loadRecentSearches);
  const term = query.trim();
  const showingShowcase = !term && (scope === "all" || scope === "club");
  const recommended = showingShowcase ? getRecommendedClubs(data.clubs, rotation) : [];
  const results = showingShowcase ? [] : getResults(data, term, scope);
  const selectedIndex = Math.min(activeIndex, results.length - 1);
  const selected = results[selectedIndex];
  const listTitle = term ? "搜索结果" : scope === "event" ? "日程" : "校园公告";
  const emptyMessage = term
    ? "没有找到结果，试试其他关键词"
    : {
        all: "输入关键词开始搜索",
        club: "暂无可搜索的社团",
        event: "暂无可搜索的日程",
        notice: "暂无可搜索的公告",
      }[scope];

  useEffect(() => {
    listRef.current?.children[selectedIndex]?.scrollIntoView({ block: "nearest" });
  }, [selectedIndex]);

  function resetSelection() {
    setActiveIndex(0);
    if (listRef.current) listRef.current.scrollTop = 0;
  }

  function updateQuery(value) {
    setQuery(value);
    resetSelection();
  }

  function rememberSearch() {
    if (!term) return;
    const next = [term.slice(0, 120), ...recentSearches.filter(
      (item) => item.toLowerCase() !== term.toLowerCase(),
    )].slice(0, 6);
    setRecentSearches(next);
    try {
      localStorage.setItem(recentSearchKey, JSON.stringify(next));
    } catch {
      // Search remains available if local storage is disabled.
    }
  }

  function clearRecentSearches() {
    setRecentSearches([]);
    try {
      localStorage.removeItem(recentSearchKey);
    } catch {
      // The current search dialog still clears its history.
    }
  }

  function openClub(club) {
    onClose();
    onClub(club);
  }

  function openResult(result) {
    rememberSearch();
    if (result.type === "club") {
      openClub(result.value);
      return;
    }
    onClose();
    onDetail({ type: result.type, value: result.value });
  }

  function handleKeys(event) {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    // Esc 在搜索里就是“返回”：关掉搜索，焦点回到打开它的按钮
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key === "ArrowDown" && firstCardRef.current) {
      event.preventDefault();
      firstCardRef.current.focus();
      return;
    }
    if (selectedIndex < 0) {
      if (event.key === "Enter" && term) {
        event.preventDefault();
        rememberSearch();
      }
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const direction = event.key === "ArrowDown" ? 1 : -1;
      setActiveIndex((selectedIndex + direction + results.length) % results.length);
      return;
    }
    if (event.key === "Enter") {
      // 焦点在按钮（范围切换、清空）上时让按钮自己响应，避免同时打开结果
      if (event.target instanceof HTMLElement && event.target.tagName === "BUTTON") return;
      event.preventDefault();
      openResult(results[selectedIndex]);
    }
  }

  return (
    <Modal
      title="搜索校园"
      onClose={onClose}
      className="search-dialog"
      initialFocusRef={inputRef}
      returnFocus={() => document.querySelector("[data-search-trigger]")}
    >
      <div className="search-shell" onKeyDown={handleKeys}>
      <span className="search-heading-ornament" aria-hidden="true">
        <Sparkle weight="fill" />
        <Sparkle weight="duotone" />
      </span>
      <div className="command-input">
        <MagnifyingGlass size={20} aria-hidden="true" />
        <input
          ref={inputRef}
          role="combobox"
          aria-label="搜索社团、日程和公告"
          aria-autocomplete="list"
          aria-expanded={results.length > 0}
          aria-controls={results.length > 0 ? listId : undefined}
          aria-activedescendant={selectedIndex >= 0 ? `${listId}-${selectedIndex}` : undefined}
          aria-describedby={hintId}
          aria-keyshortcuts="ArrowUp ArrowDown Enter Escape"
          placeholder="搜索社团、日程和公告"
          spellCheck={false}
          value={query}
          onChange={(event) => updateQuery(event.target.value)}
        />
        {query && (
          <button
            className="icon-button"
            aria-label="清空搜索"
            onClick={() => {
              updateQuery("");
              inputRef.current.focus();
            }}
          >
            <X size={16} />
          </button>
        )}
      </div>
      <div className="search-scopes" aria-label="搜索范围" role="group">
        {scopes.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            aria-pressed={scope === id}
            onClick={() => {
              setScope(id);
              resetSelection();
            }}
          >
            <Icon size={16} aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>
      <div className="search-content">
        {showingShowcase && recentSearches.length > 0 && (
          <section className="recent-searches" aria-label="最近搜索">
            <div className="recent-searches-heading">
              <h3>最近搜索</h3>
              <button type="button" onClick={clearRecentSearches}>清除记录</button>
            </div>
            <div className="recent-searches-list">
              {recentSearches.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => {
                    updateQuery(item);
                    inputRef.current?.focus();
                  }}
                >
                  {item}
                </button>
              ))}
            </div>
          </section>
        )}
        {recommended.length > 0 ? (
          <ClubShowcase
            clubs={recommended}
            labelId={`${listId}-showcase`}
            firstCardRef={firstCardRef}
            onOpen={openClub}
          />
        ) : (
          <div className="search-body">
            <div className="search-list">
              {selected ? (
                <>
                  <p className="search-section-title" id={`${listId}-label`}>
                    {listTitle}
                  </p>
                  <div
                    className="search-results"
                    id={listId}
                    ref={listRef}
                    role="listbox"
                    aria-labelledby={`${listId}-label`}
                  >
                    {results.map((result, index) => (
                      <button
                        key={result.key}
                        id={`${listId}-${index}`}
                        type="button"
                        role="option"
                        tabIndex={-1}
                        aria-selected={index === selectedIndex}
                        className="search-result"
                        data-topic={result.topic}
                        onPointerMove={(event) => {
                          if (event.pointerType === "mouse" && selectedIndex !== index)
                            setActiveIndex(index);
                        }}
                        onClick={() => openResult(result)}
                      >
                        <span className="search-result-icon">
                          <SearchResultIcon result={result} size={18} base={data.info?.baseURL} />
                        </span>
                        <span className="search-result-copy">
                          <strong>
                            <ResultTitle title={result.title} query={term} />
                          </strong>
                          <small>{result.detail}</small>
                        </span>
                        <CaretRight size={16} className="search-result-arrow" aria-hidden="true" />
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                <div className="search-empty">
                  <p role="status">{data.loading ? "正在同步…" : emptyMessage}</p>
                  {!data.loading && term && (scope === "all" || scope === "club") && (
                    <div className="search-category-suggestions">
                      <p>浏览社团分类</p>
                      <div className="search-category-list">
                        {Object.entries(categories)
                          .filter(([category]) => data.clubs.some((club) => club.clubClass === category))
                          .map(([category, label]) => (
                            <button
                              key={category}
                              type="button"
                              onClick={() => {
                                rememberSearch();
                                onClose();
                                ui.navigate(category);
                              }}
                            >
                              {label}
                            </button>
                          ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
            {selected && <SearchPreview key={selected.key} result={selected} base={data.info?.baseURL} />}
          </div>
        )}
      </div>
      <p className="search-hints" id={hintId}>
        <kbd>↑</kbd>
        <kbd>↓</kbd> 选择
        <span aria-hidden="true">·</span>
        <kbd>Enter</kbd> 打开
        <span aria-hidden="true">·</span>
        <kbd>Esc</kbd> 返回
      </p>
      </div>
    </Modal>
  );
}
