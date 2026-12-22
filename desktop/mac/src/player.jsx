import React, { useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { ArrowClockwise, Minus, Pause, Play, SpeakerHigh, SpeakerSlash, X } from "@phosphor-icons/react";

const clock = (value) => {
  const total = Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
  const hours = Math.floor(total / 3600),
    minutes = Math.floor((total % 3600) / 60),
    seconds = total % 60;
  const pad = (n) => String(n).padStart(2, "0");
  return hours ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${minutes}:${pad(seconds)}`;
};

function Player() {
  const video = useRef(null);
  const [source, setSource] = useState(null);
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [scrubbing, setScrubbing] = useState(false);

  const toggle = useCallback(async () => {
    const el = video.current;
    if (!el) return;
    if (el.paused || el.ended) {
      if (el.ended) el.currentTime = 0;
      try {
        await el.play();
      } catch {
        setError("这段视频暂时无法播放。可以关闭小窗，稍后再试。");
      }
    } else el.pause();
  }, []);

  // 小窗打开后由主进程把视频地址交给页面；换视频时复用同一个窗口。
  useEffect(() => {
    const bridge = window.clubPlayer;
    if (!bridge) {
      setError("播放器没有加载完成");
      return;
    }
    let active = true;
    bridge
      .ready()
      .then((payload) => {
        if (!active) return;
        if (payload?.src) setSource(payload);
        else setError("没有收到视频地址");
      })
      .catch(() => active && setError("播放器没有加载完成"));
    const off = bridge.onSource((payload) => {
      if (!payload?.src) return;
      setSource(payload);
      setError("");
      setLoaded(false);
      setCurrent(0);
      setDuration(0);
      setPlaying(false);
    });
    return () => {
      active = false;
      off();
    };
  }, []);

  useEffect(() => {
    const el = video.current;
    if (!el || !source) return;
    document.title = `${source.title} · 作品播放`;
    el.load();
    el.play()?.catch(() => {});
  }, [source]);

  // 画面比例：视频元数据到达后让窗口锁到相同的宽高比。
  useEffect(() => {
    const el = video.current;
    if (!el || !source) return;
    const sync = () => {
      if (el.videoWidth && el.videoHeight)
        window.clubPlayer?.setRatio(el.videoWidth / el.videoHeight).catch(() => {});
    };
    sync();
    el.addEventListener("loadedmetadata", sync);
    el.addEventListener("resize", sync);
    return () => {
      el.removeEventListener("loadedmetadata", sync);
      el.removeEventListener("resize", sync);
    };
  }, [source]);

  // 键盘：空格 / K 播放暂停，左右方向键 5 秒，M 静音；进度条自己处理方向键。
  useEffect(() => {
    const key = (event) => {
      if (event.defaultPrevented) return;
      if (event.target instanceof HTMLInputElement) return;
      const el = video.current;
      if (!el) return;
      const name = event.key.toLowerCase();
      if (event.code === "Space" || name === "k") {
        event.preventDefault();
        void toggle();
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        el.currentTime = Math.min(el.duration || 0, el.currentTime + 5);
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        el.currentTime = Math.max(0, el.currentTime - 5);
      } else if (name === "m") {
        event.preventDefault();
        el.muted = !el.muted;
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [toggle]);

  const retry = () => {
    const el = video.current;
    if (!el) return;
    setError("");
    setLoaded(false);
    el.load();
    el.play()?.catch(() => {});
  };

  const seekTo = (value) => {
    const el = video.current;
    const next = Math.max(0, Math.min(Number(value) || 0, duration || 0));
    setCurrent(next);
    if (el) el.currentTime = next;
  };

  const changeVolume = (value) => {
    const el = video.current;
    if (!el) return;
    el.volume = Number(value);
    el.muted = el.volume === 0;
  };

  return (
    <div className="player" data-playing={playing}>
      <div className="player-chrome">
        <span className="player-title">{source?.title || "作品视频"}</span>
        <div className="player-window-buttons">
          <button
            type="button"
            onClick={() => window.clubPlayer?.minimize()}
            aria-label="最小化小窗"
            title="最小化"
          >
            <Minus size={14} />
          </button>
          <button
            type="button"
            onClick={() => window.clubPlayer?.close()}
            aria-label="关闭小窗并停止播放"
            title="关闭小窗"
          >
            <X size={15} />
          </button>
        </div>
      </div>
      <video
        ref={video}
        className="player-video"
        src={source?.src}
        playsInline
        preload="auto"
        aria-label={source?.title || "作品视频"}
        onClick={toggle}
        onLoadedMetadata={(e) => {
          const el = e.currentTarget;
          setDuration(el.duration || 0);
          setVolume(el.volume);
          setMuted(el.muted);
        }}
        onDurationChange={(e) => setDuration(e.currentTarget.duration || 0)}
        onCanPlay={() => setLoaded(true)}
        onPlaying={() => {
          setLoaded(true);
          setPlaying(true);
        }}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onVolumeChange={(e) => {
          setMuted(e.currentTarget.muted);
          setVolume(e.currentTarget.volume);
        }}
        onTimeUpdate={(e) => {
          if (!scrubbing) setCurrent(e.currentTarget.currentTime);
        }}
        onSeeked={(e) => {
          setCurrent(e.currentTarget.currentTime);
          setScrubbing(false);
        }}
        onError={() => {
          setLoaded(true);
          setPlaying(false);
          setError("这段视频暂时无法播放。可以关闭小窗，稍后再试。");
        }}
      />
      {!loaded && !error && (
        <p className="player-notice" role="status">
          正在载入视频…
        </p>
      )}
      {error && (
        <div className="player-error" role="alert">
          <p>{error}</p>
          <button type="button" onClick={retry}>
            <ArrowClockwise size={16} />
            重试
          </button>
        </div>
      )}
      <div className="player-controls" role="group" aria-label="播放控制">
        <button
          type="button"
          onClick={toggle}
          aria-label={playing ? "暂停" : "播放"}
          title={playing ? "暂停（空格）" : "播放（空格）"}
        >
          {playing ? <Pause size={18} weight="fill" /> : <Play size={18} weight="fill" />}
        </button>
        <input
          className="player-seek"
          type="range"
          min={0}
          max={duration || 0}
          step={0.1}
          value={Math.min(current, duration || 0)}
          aria-label="播放进度"
          onPointerDown={() => setScrubbing(true)}
          onPointerUp={() => setScrubbing(false)}
          onChange={(e) => seekTo(e.target.value)}
        />
        <span className="player-clock">
          {clock(current)} / {clock(duration)}
        </span>
        <button
          type="button"
          onClick={() => {
            const el = video.current;
            if (el) el.muted = !el.muted;
          }}
          aria-label={muted || volume === 0 ? "取消静音" : "静音"}
          title="静音（M）"
        >
          {muted || volume === 0 ? <SpeakerSlash size={18} /> : <SpeakerHigh size={18} />}
        </button>
        <input
          className="player-volume"
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={muted ? 0 : volume}
          aria-label="音量"
          onChange={(e) => changeVolume(e.target.value)}
        />
      </div>
    </div>
  );
}

createRoot(document.getElementById("player-root")).render(<Player />);
