import { useEffect, useRef, useState } from 'react';
import type { VideoSubtitleCue } from '../core/gameCatalogs';

export interface VideoCutsceneItem {
  id: string;
  url: string;
  title: string;
  trigger?: string;
  mapId?: string;
  time?: 'day' | 'night';
  bannerUrl?: string;
  cues?: VideoSubtitleCue[];
}

export function VideoCutsceneModal({
  video,
  onDone,
}: {
  video: VideoCutsceneItem;
  onDone: () => void;
}) {
  const ref = useRef<HTMLVideoElement | null>(null);
  const [muted, setMuted] = useState(false);
  const [fitMode, setFitMode] = useState<'cover' | 'contain'>('cover');
  const [failed, setFailed] = useState(false);
  const [timeMs, setTimeMs] = useState(0);
  const [controlsDim, setControlsDim] = useState(false);

  // Keyboard shortcuts + autoplay with muted fallback + subtle HUD auto-dim
  useEffect(() => {
    setFailed(false);
    setTimeMs(0);
    setControlsDim(false);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onDone();
      }
    };
    window.addEventListener('keydown', onKey);

    let dimTimer = window.setTimeout(() => setControlsDim(true), 2600);
    const wakeHud = () => {
      setControlsDim(false);
      window.clearTimeout(dimTimer);
      dimTimer = window.setTimeout(() => setControlsDim(true), 2600);
    };
    window.addEventListener('mousemove', wakeHud);

    const el = ref.current;
    if (el) {
      el.currentTime = 0;
      const playPromise = el.play();
      if (playPromise) {
        playPromise.catch(() => {
          el.muted = true;
          setMuted(true);
          el.play().catch(() => setFailed(true));
        });
      }
    }

    // Smooth timer sync (ensures Vietnamese subtitles advance accurately even if timeupdate fires slowly)
    const startTs = performance.now();
    const tick = window.setInterval(() => {
      const v = ref.current;
      if (v && !v.paused && v.currentTime > 0) {
        setTimeMs(Math.round(v.currentTime * 1000));
      } else {
        setTimeMs(Math.round(performance.now() - startTs));
      }
    }, 80);

    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousemove', wakeHud);
      window.clearTimeout(dimTimer);
      window.clearInterval(tick);
    };
  }, [video.url, onDone]);

  const cues = video.cues ?? [];
  const activeCue = cues.find((c) => timeMs >= c.startMs && timeMs <= c.endMs)
    ?? (timeMs < 1200 && cues[0] && cues[0].startMs <= 1600 ? cues[0] : null);

  return (
    <div className="vid-cutscene-backdrop fullscreen">
      {!failed ? (
        <video
          ref={ref}
          className={`vid-cutscene-player ${fitMode === 'cover' ? 'cover-fit' : 'contain-fit'}`}
          src={video.url}
          playsInline
          autoPlay
          muted={muted}
          onTimeUpdate={(e) => setTimeMs(Math.round(e.currentTarget.currentTime * 1000))}
          onEnded={onDone}
          onError={() => setFailed(true)}
        />
      ) : (
        <div className="vid-cutscene-fallback">
          <h2>{video.title}</h2>
          <p className="r-muted">Đoạn phim cắt cảnh đã sẵn sàng — nhấn Tiếp tục để vào cảnh.</p>
          <button type="button" className="r-btn-primary" onClick={onDone}>
            Tiếp tục →
          </button>
        </div>
      )}

      {/* Subtle calligraphic city title banner (for city arrival cutscenes) */}
      {video.bannerUrl && (
        <div className="vid-city-banner">
          <img src={video.bannerUrl} alt={video.title} />
        </div>
      )}

      {/* Minimal top-right auto-dimming controls */}
      <div className={`vid-cutscene-top-hud ${controlsDim ? 'dim' : ''}`}>
        <span className="vid-cutscene-badge">🎬 {video.title}</span>
        <div className="vid-cutscene-actions">
          <button
            type="button"
            className="vid-hud-btn"
            onClick={() => setFitMode((m) => (m === 'cover' ? 'contain' : 'cover'))}
            title="Chuyển chế độ Tràn màn hình / Vừa khung 16:9"
          >
            {fitMode === 'cover' ? '⛶ Tràn khung' : '▣ Vừa khung'}
          </button>
          <button
            type="button"
            className="vid-hud-btn"
            onClick={() => {
              const next = !muted;
              setMuted(next);
              if (ref.current) ref.current.muted = next;
            }}
          >
            {muted ? '🔇 Bật âm' : '🔊 Tắt âm'}
          </button>
          <button type="button" className="vid-hud-btn primary" onClick={onDone}>
            Bỏ qua (Esc) →
          </button>
        </div>
      </div>

      {/* Authentic bottom cinematic Vietnamese subtitle overlay */}
      <div className="vid-subtitle-stage" aria-live="polite">
        {activeCue && (
          <div key={activeCue.startMs} className="vid-subtitle-pill">
            {activeCue.text}
          </div>
        )}
      </div>
    </div>
  );
}
