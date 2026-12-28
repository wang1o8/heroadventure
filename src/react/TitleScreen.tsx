import { useEffect, useRef, useState } from 'react';
import type { DlcId, DlcSystem } from '../core/dlcSystem';
import type { DlcPackDef } from '../core/gameCatalogs';

interface TitleScreenProps {
  gameTitle: string;
  hasSave: boolean;
  dlcs: DlcPackDef[];
  dlcSystem: DlcSystem;
  onNewGame: () => void;
  onContinue: () => void;
  onOpenLoad: () => void;
  onOpenAchievements: () => void;
  onOpenHandbook: () => void;
  onOpenMods?: () => void;
  onOpenCloudSave?: () => void;
  onToggleDlc: (id: DlcId) => void;
}

export function TitleScreen({
  gameTitle,
  hasSave,
  dlcs,
  dlcSystem,
  onNewGame,
  onContinue,
  onOpenLoad,
  onOpenAchievements,
  onOpenHandbook,
  onOpenMods,
  onOpenCloudSave,
  onToggleDlc,
}: TitleScreenProps) {
  const bgmRef = useRef<HTMLAudioElement | null>(null);
  const [showDlc, setShowDlc] = useState(false);
  const [activeDlcIdx, setActiveDlcIdx] = useState(0);
  const [, setTick] = useState(0);

  useEffect(() => {
    const audio = new Audio('./assets/audio/title.wav');
    audio.loop = true;
    audio.volume = 0.32;
    bgmRef.current = audio;
    void audio.play().catch(() => {});
    return () => {
      audio.pause();
      audio.src = '';
    };
  }, []);

  useEffect(() => {
    if (!showDlc) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setShowDlc(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showDlc]);

  const activeCount = dlcSystem.activeCount();
  const currentDlc = dlcs[activeDlcIdx] ?? dlcs[0];

  return (
    <div className="r-title-screen orig-mainmenu">
      <div className="orig-mm-bg" />
      <div className="orig-mm-vignette" />

      {/* Top-right utility strip matching MainMenuUI/Bg/Others/RightUpButtons */}
      <div className="orig-mm-top-right">
        <button type="button" className="orig-mm-chip" onClick={onOpenHandbook} title="Đồ Giám Giang Hồ">
          <span>Đồ Giám</span>
        </button>
        <button type="button" className="orig-mm-chip" onClick={onOpenAchievements} title="Thành Tựu">
          <span>Thành Tựu</span>
        </button>
        {onOpenMods && (
          <button type="button" className="orig-mm-chip" onClick={onOpenMods} title="Quản lý Mod cục bộ">
            <span>Mods</span>
          </button>
        )}
        {onOpenCloudSave && (
          <button type="button" className="orig-mm-chip" onClick={onOpenCloudSave} title="Sao lưu Đám mây (Trình duyệt)">
            <span>Cloud Lưu</span>
          </button>
        )}
      </div>

      <div className="orig-mm-stage">
        <div className="orig-mm-logo-wrap">
          <svg className="orig-mm-logo" viewBox="0 0 1520 340" role="img" aria-label={gameTitle}>
            <defs>
              <linearGradient id="ridge" x2="0" y2="1">
                <stop stopColor="#25526c"/><stop offset="1" stopColor="#66cbce"/>
              </linearGradient>
              <linearGradient id="lake">
                <stop stopColor="#429cbc"/><stop offset=".52" stopColor="#abe6e4"/><stop offset="1" stopColor="#389bb9"/>
              </linearGradient>
            </defs>
            <path fill="url(#ridge)" stroke="#a2d5db" strokeWidth="3" d="M100 274 Q213 236 291 140 L363 45 Q391 6 421 45 L493 133 Q538 169 583 138 Q635 92 690 157 L740 85 Q760 54 784 86 L831 144 Q872 78 923 129 L958 162 L1011 87 Q1038 44 1069 87 L1223 269Z"/>
            <path fill="#259bae" opacity=".72" d="M176 271 L395 57 L570 247 L665 161 L770 243 L903 145 L1000 228 L1074 121 L1223 273Z"/>
            <path fill="url(#lake)" d="M106 269H1232L1151 284H1234L1111 302H1008L936 318H449L367 305H255L367 289H156Z"/>
            <path stroke="white" opacity=".6" strokeWidth="3" d="M257 279h251m81 8h221m52 6h206m-628 5h192m71 10h192"/>
            <text x="760" y="245" textAnchor="middle" textLength="1440" lengthAdjust="spacingAndGlyphs"
              fontFamily="Arial, sans-serif" fontWeight="900" fontSize="149" letterSpacing="-5"
              fill="#101316" stroke="#fffaf0" strokeWidth="13" strokeLinejoin="round" paintOrder="stroke">{gameTitle}</text>
          </svg>
        </div>

        <div className="orig-mm-buttons">
          {hasSave && (
            <button
              className="orig-title-btn primary"
              onClick={() => {
                bgmRef.current?.pause();
                onContinue();
              }}
            >
              Tiếp Tục Hành Tẩu
            </button>
          )}
          <button
            className="orig-title-btn r-btn-primary"
            onClick={() => {
              bgmRef.current?.pause();
              onNewGame();
            }}
          >
            Bắt Đầu Mới
          </button>
          <button className="orig-title-btn" onClick={onOpenLoad}>
            Đọc Lưu Trữ
          </button>
          <button className="orig-title-btn" onClick={() => setShowDlc(true)}>
            Quản Lý DLC ({activeCount}/{dlcs.length})
          </button>
        </div>
      </div>

      {showDlc && currentDlc && (
        <div className="modal-backdrop orig-dlc-modal" onClick={() => setShowDlc(false)}>
          <div className="r-panel-card orig-menu-shell" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h2>Gói Mở Rộng DLC · Đã Kích Hoạt ({activeCount}/{dlcs.length})</h2>
                <p className="modal-sub">Bật hoặc tắt các gói mở rộng chính thức ({dlcs.map((d) => d.name.split('·')[0].trim()).join(', ')})</p>
              </div>
              <button className="btn btn-icon" onClick={() => setShowDlc(false)} aria-label="Đóng">×</button>
            </div>

            <div className="orig-dlc-tabs">
              {dlcs.map((d, idx) => {
                const on = dlcSystem.isEnabled(d.id);
                return (
                  <button
                    key={d.id}
                    type="button"
                    className={`btn ${idx === activeDlcIdx ? 'active' : ''}`}
                    onClick={() => setActiveDlcIdx(idx)}
                  >
                    {d.code}: {d.name.split('·')[0].trim()} {on ? '✓' : ''}
                  </button>
                );
              })}
            </div>

            <div className="orig-dlc-detail">
              <div className="orig-dlc-gallery">
                {currentDlc.banners.map((src) => (
                  <img key={src} src={src} alt={currentDlc.name} className="orig-dlc-poster" />
                ))}
              </div>
              <div className="r-box orig-dlc-info-bar">
                <div>
                  <h3>{currentDlc.code} — {currentDlc.name}</h3>
                  <p className="r-muted" style={{ marginBottom: 4 }}><strong>{currentDlc.subtitle}</strong></p>
                  <p style={{ fontSize: 13 }}>{currentDlc.desc}</p>
                </div>
                <button
                  type="button"
                  className={`btn ${dlcSystem.isEnabled(currentDlc.id) ? 'btn-accent' : ''}`}
                  onClick={() => {
                    onToggleDlc(currentDlc.id);
                    setTick((t) => t + 1);
                  }}
                >
                  {dlcSystem.isEnabled(currentDlc.id) ? '✓ Đang kích hoạt (Nhấn để tắt)' : 'Kích hoạt gói DLC này'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
