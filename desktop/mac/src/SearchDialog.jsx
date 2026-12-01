import React, { useEffect, useId, useRef, useState } from "react";
import {
  Buildings,
  CalendarBlank,
  CaretRight,
  MagnifyingGlass,
  Megaphone,
  X,
} from "@phosphor-icons/react";
import { Modal } from "./components";
import { categories } from "./data";

const resultIcons = { club: Buildings, event: CalendarBlank, notice: Megaphone };

function getResults({ clubs, events, notices }, query) {
  const term = query.toLowerCase();
  const clubMatches = term
    ? clubs
        .filter((club) =>
          [club.clubName, club.clubNameEn, club.sortDescription]
            .filter(Boolean)
            .join(" ")
            .toLowerCase()
            .includes(term),
        )
        .slice(0, 8)
    : [...clubs].sort((a, b) => Number(b.greatClub) - Number(a.greatClub)).slice(0, 5);
  const results = clubMatches.map((club) => ({
    key: `club-${club.id}`,
    type: "club",
    title: club.clubName,
    detail: categories[club.clubClass] || "社团",
    value: club,
  }));
  if (!term) return results;

  const otherMatches = [
    ...events.map((value) => ({ type: "event", detail: "日程", value })),
    ...notices.map((value) => ({ type: "notice", detail: "公告", value })),
  ]
    .filter(({ value }) => value.title?.toLowerCase().includes(term))
    .slice(0, 5);
  return results.concat(
    otherMatches.map((result, index) => ({
      ...result,
      key: `${result.type}-${result.value.id ?? result.value.title}-${index}`,
      title: result.value.title,
    })),
  );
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

export default function SearchDialog({ data, onClose, onClub, onDetail }) {
  const inputRef = useRef(null);
  const listRef = useRef(null);
  const listId = useId();
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const term = query.trim();
  const results = getResults(data, term);
  const selectedIndex = Math.min(activeIndex, results.length - 1);

  useEffect(() => {
    listRef.current?.children[selectedIndex]?.scrollIntoView({ block: "nearest" });
  }, [selectedIndex]);

  function updateQuery(value) {
    setQuery(value);
    setActiveIndex(0);
    if (listRef.current) listRef.current.scrollTop = 0;
  }

  function openResult(result) {
    onClose();
    if (result.type === "club") onClub(result.value);
    else onDetail({ type: result.type, value: result.value });
  }

  function handleKeys(event) {
    if (event.nativeEvent.isComposing || event.keyCode === 229 || selectedIndex < 0) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const direction = event.key === "ArrowDown" ? 1 : -1;
      setActiveIndex((selectedIndex + direction + results.length) % results.length);
    }
    if (event.key === "Enter") {
      event.preventDefault();
      openResult(results[selectedIndex]);
    }
  }

  return (
    <Modal title="搜索校园" onClose={onClose} className="search-dialog" initialFocusRef={inputRef}>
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
          placeholder="搜索社团、日程和公告"
          spellCheck={false}
          value={query}
          onChange={(event) => updateQuery(event.target.value)}
          onKeyDown={handleKeys}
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
      {results.length > 0 ? (
        <>
          <p className="search-section-title" id={`${listId}-label`}>
            {term ? "搜索结果" : "推荐社团"}
          </p>
          <div
            className="search-results"
            id={listId}
            ref={listRef}
            role="listbox"
            aria-labelledby={`${listId}-label`}
          >
            {results.map((result, index) => {
              const Icon = resultIcons[result.type];
              return (
                <button
                  key={result.key}
                  id={`${listId}-${index}`}
                  type="button"
                  role="option"
                  tabIndex={-1}
                  aria-selected={index === selectedIndex}
                  className="search-result"
                  onClick={() => openResult(result)}
                >
                  <span className="search-result-icon">
                    <Icon size={18} aria-hidden="true" />
                  </span>
                  <span className="search-result-copy">
                    <strong>
                      <ResultTitle title={result.title} query={term} />
                    </strong>
                    <small>{result.detail}</small>
                  </span>
                  <CaretRight size={16} className="search-result-arrow" aria-hidden="true" />
                </button>
              );
            })}
          </div>
        </>
      ) : (
        <p className="search-empty" role="status">
          {data.loading
            ? "正在同步…"
            : term
              ? "没有找到结果，试试其他关键词"
              : "输入关键词开始搜索"}
        </p>
      )}
    </Modal>
  );
}
