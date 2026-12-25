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
        <button type="button" className="orig-mm-chip dlc-on" onClick={() => setShowDlc(true)}>
          <span>★ DLC ({activeCount}/{dlcs.length})</span>
        </button>
      </div>

      {/* Top-left Active DLC Seals */}
      <div className="orig-mm-dlc-badges">
        {dlcs.map((d, idx) => {
          const on = dlcSystem.isEnabled(d.id);
          return (
            <button
              key={d.id}
              type="button"
              className={`orig-dlc-seal ${on ? 'active' : ''}`}
              onClick={() => {
                setActiveDlcIdx(idx);
                setShowDlc(true);
              }}
              title={`${d.name} — ${on ? 'Đã kích hoạt' : 'Chưa kích hoạt'}`}
            >
              <strong>{d.code}</strong>
              <span>{on ? 'Đã mở' : 'Tắt'}</span>
            </button>
          );
        })}
      </div>

      {/* Main Title Logo (Official Title_vi.png) & Stacked TitleButton Column */}
      <div className="orig-mm-stage">
        <div className="orig-mm-logo-wrap">
          <img
            src="./assets/ui/screens/Title_vi.png"
            alt={gameTitle}
            className="orig-mm-logo"
          />
          <p className="orig-mm-tagline">Giang Hồ Khởi Phong Vân · Phiên bản Web 2.5D Toàn Tập (Đã kích hoạt {activeCount}/{dlcs.length} DLC)</p>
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

      <div className="orig-mm-footer">
        <span>Half-Bottle Studio · Đại Hiệp Lập Chí Truyện (Phục dựng Web)</span>
        <span>v1.2 · Full {dlcs.length} DLC · 449 Bản Đồ · 614 Võ Học · 84 Huyệt Vị</span>
      </div>

      {/* Authentic UIDlcPurchase Showcase Modal */}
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
