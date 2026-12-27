import { useEffect, useRef, useState } from 'react';
import { SHICHEN_NAMES } from '../core/timeSystem';

const stealthActions = [
  ['pickpocket','anqu','Ám thủ'], ['acupoint','dianxue','Điểm huyệt'],
  ['poison','xiadu','Hạ độc'], ['ambush','tuxi','Đột kích'],
] as const;

export interface HudPromptTarget {
  quickAction?: (action: typeof stealthActions[number][0]) => void;
  kind: 'npc' | 'object' | 'gateway' | 'story';
  id: string;
  label: string;
  subLabel?: string;
  hotkey?: string;
}

export type HeroStance = 'normal' | 'stealth' | 'meditate' | 'kill';

export interface HudTraitBadge {
  id: string;
  name: string;
  desc: string;
}

export type HudMetaPanel =
  | 'handbook'
  | 'relations'
  | 'tutorial'
  | 'journal'
  | 'news'
  | 'worldmap';

export interface HudAdminAction {
  id: 'all_maps' | 'all_kungfu' | 'all_meridians' | 'unlock_fief' | 'add_silver' | 'goto_village';
  label: string;
}

export interface HudOverlayProps {
  traits: HudTraitBadge[];
  silver: number;
  fame: number;
  trackedGoals?: {storyId:string;title:string;hint:string}[];
  questTitle: string;
  questHint: string;
  timeInfo: {
    hour: number;
    day: number;
    name: string;
    label: string;
  };
  stance: HeroStance;
  promptTarget: HudPromptTarget | null;
  isAdmin?: boolean;
  showJoystick?: boolean;
  storyCount?: number;
  videoCount?: number;
  onStanceChange: (stance: HeroStance) => void;
  onInteractNearest: () => void;
  onOpenCharacterPanel: (tab: 'stats' | 'bag') => void;
  onOpenMeridian: () => void;
  onOpenKungfu: () => void;
  onOpenPets: () => void;
  onOpenSaveModal: (tab: 'save' | 'load' | 'settings') => void;
  onOpenMetaPanel: (panel: HudMetaPanel) => void;
  onToggleJoystick?: () => void;
  onReturnToTitle?: () => void;
  onAdminAction?: (action: HudAdminAction['id']) => void;
}

const ADMIN_ACTIONS: HudAdminAction[] = [
  { id: 'all_maps', label: 'Mở 449 Map' },
  { id: 'all_kungfu', label: 'Học 614 Võ Công' },
  { id: 'all_meridians', label: 'Thông 84 Huyệt' },
  { id: 'unlock_fief', label: 'Mở Gia Viên' },
  { id: 'add_silver', label: '+50.000 Bạc' },
  { id: 'goto_village', label: 'Về Vô Danh Thôn' },
];

function formatMoneyXauVan(amount: number): string {
  const total = Math.max(0, Math.floor(amount));
  const xau = Math.floor(total / 1000);
  const van = total % 1000;
  if (xau > 0) return `${xau} Xâu ${van} Văn`;
  return `${van} Văn`;
}

function formatShichenClock(hour: number): string {
  const normalized = ((hour % 12) + 12) % 12;
  const totalMinutes = Math.floor(((normalized + 11.5) % 12) * 120);
  const hh = String(Math.floor(totalMinutes / 60) % 24).padStart(2, '0');
  const mm = String(totalMinutes % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function HudOverlay({
  traits,
  silver,
  fame,
  trackedGoals, questTitle,
  questHint,
  timeInfo,
  stance,
  promptTarget,
  isAdmin = false,
  showJoystick = false,
  storyCount = 2113,
  videoCount = 0,
  onStanceChange,
  onInteractNearest,
  onOpenCharacterPanel,
  onOpenMeridian,
  onOpenKungfu,
  onOpenPets,
  onOpenSaveModal,
  onOpenMetaPanel,
  onToggleJoystick,
  onReturnToTitle,
  onAdminAction,
}: HudOverlayProps) {
  const [metaMenuOpen, setMetaMenuOpen] = useState(false);
  const [adminMenuOpen, setAdminMenuOpen] = useState(false);
  const metaWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!metaMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (metaWrapRef.current && !metaWrapRef.current.contains(e.target as Node)) {
        setMetaMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMetaMenuOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [metaMenuOpen]);

  const visibleTraits = traits.slice(0, 3);
  const wheelAngle = (6 - timeInfo.hour) * 30;
  const clockSubLabel = formatShichenClock(timeInfo.hour);

  return (
    <div className="hud-overlay" aria-label="Giao diện hành tẩu">
      {/* 1. Top-Left: Traits + Money/Fame + Transparent Quest Text */}
      <div className="hud-top-left">
        <div className="hud-status-strip">
          {visibleTraits.length > 0 && (
            <div className="hud-traits-row" aria-label="Thiên phú kích hoạt">
              {visibleTraits.map((t, idx) => (
                <div key={t.id} className="hud-trait-pill" title={t.desc}>
                  <span className="hud-trait-seal" aria-hidden="true">
                    {idx === 0 ? '✦' : idx === 1 ? '◈' : '❖'}
                  </span>
                  <span className="hud-trait-name">{t.name}</span>
                </div>
              ))}
            </div>
          )}

          <div className="hud-currency-row">
            <span className="hud-currency-item" title="Ngân lượng (1 Xâu = 1.000 Văn)">
              <img src="./assets/ui/Coin.png" alt="" className="hud-currency-icon" />
              <span>{formatMoneyXauVan(silver)}</span>
            </span>
            <span className="hud-currency-item" title="Danh vọng giang hồ">
              <span className="hud-jade-wrap">
                <img src="./assets/ui/State_Rep.png" alt="" className="hud-currency-icon" />
              </span>
              <span>{fame}</span>
            </span>
          </div>
        </div>

        <button
          type="button"
          className="hud-quest-transparent"
          onClick={() => onOpenMetaPanel('journal')}
          title="Mở Nhật Ký hành tẩu (J)"
        >
          {(trackedGoals ?? [{storyId:'main',title:questTitle,hint:questHint}]).map(goal =>
            <span className="hud-goal" key={goal.storyId} title={goal.hint}>
              <span className="hud-quest-title"><span className="hud-quest-diamond">❖</span>{goal.title}</span>
              <span className="hud-quest-hint">{goal.hint}</span>
            </span>)}
            {trackedGoals?.length === 0 && <span className="hud-quest-title">☆ Ghim nhiệm vụ</span>}
          </button>

        {isAdmin && onAdminAction && (
          <div className="hud-admin-wrap">
            <button
              type="button"
              className="hud-admin-pill"
              onClick={() => setAdminMenuOpen((v) => !v)}
            >
              ADMIN {adminMenuOpen ? '▾' : '▸'}
            </button>
            {adminMenuOpen && (
              <div className="hud-admin-drawer">
                {ADMIN_ACTIONS.map((act) => (
                  <button
                    key={act.id}
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onAdminAction(act.id)}
                  >
                    {act.label}
                  </button>
                ))}
                <button
                  type="button"
                  className="btn btn-sm btn-accent"
                  onClick={() => {
                    setAdminMenuOpen(false);
                    onOpenMetaPanel('journal');
                  }}
                >
                  Kho {storyCount.toLocaleString('vi')} Tuyến · {videoCount} Video
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* 2. Top-Right: Utility Icon Trio + Rotating 12-Shichen Clock + Ngày X */}
      <div className="hud-top-right">
        <div className="hud-util-trio">
          <button
            type="button"
            className="hud-util-btn"
            onClick={() => onOpenSaveModal('save')}
            title="Lưu trữ tiến trình (O)"
          >
            <img src="./assets/ui/ui_cundang.png" alt="" />
            <span>Lưu trữ</span>
          </button>
          <button
            type="button"
            className="hud-util-btn"
            onClick={() => onOpenSaveModal('load')}
            title="Đọc lưu trữ"
          >
            <img src="./assets/ui/ui_xiazai.png" alt="" />
            <span>Đọc lưu trữ</span>
          </button>
          <button
            type="button"
            className="hud-util-btn"
            onClick={() => onOpenSaveModal('settings')}
            title="Hệ thống & Thiết lập"
          >
            <img src="./assets/ui/ui_shezhi.png" alt="" />
            <span>Hệ thống</span>
          </button>
        </div>

        <div className="hud-clock-block" title={timeInfo.label}>
          <div className="hud-clock-dial">
            <div className="hud-clock-wheel" style={{ transform: `rotate(${wheelAngle}deg)` }}>
              <img src="./assets/ui/TimePanel_Sun.png" className="hud-clock-sun" alt="" />
              <img src="./assets/ui/TimePanel_Moon.png" className="hud-clock-moon" alt="" />
            </div>
            <img src="./assets/ui/TimePanel_Overlay.png" className="hud-clock-overlay" alt="" />
            {SHICHEN_NAMES.map((name, i) => {
              const angle = ((i - timeInfo.hour) * Math.PI) / 6;
              return (
                <small
                  key={name}
                  className="hud-shichen-mark"
                  style={{
                    left: `${50 + 35 * Math.sin(angle)}%`,
                    top: `${50 - 35 * Math.cos(angle)}%`,
                    transform: `translate(-50%, -50%) rotate(${angle}rad)`,
                  }}
                >
                  {name}
                </small>
              );
            })}
            <div className="hud-clock-center">
              <strong>Canh {timeInfo.name}</strong>
              <span>({clockSubLabel})</span>
            </div>
          </div>
          <div className="hud-days-pill">
            <span>Ngày {timeInfo.day}</span>
          </div>
        </div>
      </div>

      {/* 3. Right-Edge Vertical Bar: 5 Icon Buttons ONLY */}
      <nav className="hud-right-bar" aria-label="Bảng nhân vật và võ học">
        <button
          type="button"
          className="hud-right-btn"
          onClick={() => onOpenCharacterPanel('stats')}
          title="Nhân vật (I)"
        >
          <img src="./assets/ui/icon_juese.png" alt="" />
          <span>Nhân vật</span>
        </button>
        <button
          type="button"
          className="hud-right-btn"
          onClick={() => onOpenCharacterPanel('bag')}
          title="Vật phẩm & Hành trang"
        >
          <img src="./assets/ui/icon_wupin.png" alt="" />
          <span>Vật phẩm</span>
        </button>
        <button
          type="button"
          className="hud-right-btn"
          onClick={onOpenMeridian}
          title="Võ đạo & Kinh mạch (V)"
        >
          <img src="./assets/ui/icon_wudao.png" alt="" />
          <span>Võ đạo</span>
        </button>
        <button
          type="button"
          className="hud-right-btn"
          onClick={onOpenKungfu}
          title="Võ học tâm pháp (K)"
        >
          <img src="./assets/ui/icon_wuxue.png" alt="" />
          <span>Võ học</span>
        </button>
        <button
          type="button"
          className="hud-right-btn"
          onClick={onOpenPets}
          title="Triệu hồi & Đồng hành thú cưng"
        >
          <img src="./assets/ui/hud/Button_RecallPet.png" alt="" />
          <span>Triệu hồi</span>
        </button>
      </nav>

      {/* 4. Bottom-Left: Single Circular Menu Button + Compact Meta Menu */}
      <div className="hud-bottom-left" ref={metaWrapRef}>
        {metaMenuOpen && (
          <div className="hud-meta-popover" role="menu" aria-label="Trình đơn hệ thống">
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMetaMenuOpen(false);
                onOpenMetaPanel('handbook');
              }}
            >
              Đồ Giám
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMetaMenuOpen(false);
                onOpenMetaPanel('relations');
              }}
            >
              Quan Hệ Phổ
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMetaMenuOpen(false);
                onOpenMetaPanel('tutorial');
              }}
            >
              Cẩm Nang
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMetaMenuOpen(false);
                onOpenMetaPanel('journal');
              }}
            >
              Nhật Ký
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMetaMenuOpen(false);
                onOpenMetaPanel('news');
              }}
            >
              Thời Báo
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMetaMenuOpen(false);
                onOpenMetaPanel('worldmap');
              }}
            >
              Đại Bản Đồ
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMetaMenuOpen(false);
                onOpenSaveModal('settings');
              }}
            >
              Thiết Lập
            </button>
            {onToggleJoystick && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMetaMenuOpen(false);
                  onToggleJoystick();
                }}
              >
                {showJoystick ? 'Ẩn Tay Cầm' : 'Bật Tay Cầm'}
              </button>
            )}
            {onReturnToTitle && (
              <button
                type="button"
                role="menuitem"
                className="hud-meta-danger"
                onClick={() => {
                  setMetaMenuOpen(false);
                  onReturnToTitle();
                }}
              >
                Về Tiêu Đề
              </button>
            )}
          </div>
        )}

        <button
          type="button"
          className={`hud-circle-btn hud-menu-btn ${metaMenuOpen ? 'active' : ''}`}
          aria-expanded={metaMenuOpen}
          aria-label="Mở trình đơn"
          title="Trình đơn"
          onClick={() => setMetaMenuOpen((v) => !v)}
        >
          <span className="hud-hamburger-bars" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
        </button>
      </div>

      {/* 5. Bottom-Center: 3-Way Stance Strip (Ẩn / Đả tọa / Sát) */}
      <div className="hud-bottom-center" role="group" aria-label="Tư thế hành động">
        <div className="hud-stance-bar">
          <button
            type="button"
            className={`hud-stance-wing left ${stance === 'stealth' ? 'active' : ''}`}
            aria-pressed={stance === 'stealth'}
            title="Đi lặng lẽ / Tiềm hành (Q)"
            onClick={() => onStanceChange(stance === 'stealth' ? 'normal' : 'stealth')}
          >
            <img
              src={
                stance === 'stealth'
                  ? './assets/ui/hud/Battle_StealthOn.png'
                  : './assets/ui/hud/Battle_StealthOff.png'
              }
              alt=""
            />
            <span>Ẩn</span>
          </button>

          <button
            type="button"
            className={`hud-stance-meditate ${stance === 'meditate' ? 'active' : ''}`}
            aria-pressed={stance === 'meditate'}
            title="Đả tọa điều tức hồi Sinh lực, Nội lực, Thể lực (Z)"
            onClick={() => onStanceChange(stance === 'meditate' ? 'normal' : 'meditate')}
          >
            <img
              src={
                stance === 'meditate'
                  ? './assets/ui/hud/Meditation_On.png'
                  : './assets/ui/hud/Meditation_Off.png'
              }
              alt="Đả tọa"
            />
          </button>

          <button
            type="button"
            className={`hud-stance-wing right ${stance === 'kill' ? 'active' : ''}`}
            aria-pressed={stance === 'kill'}
            title="Bật Sát khí · Tương tác NPC sẽ giao chiến trực tiếp"
            onClick={() => onStanceChange(stance === 'kill' ? 'normal' : 'kill')}
          >
            <img src="./assets/ui/hud/Battle_SwitchBattle.png" alt="" />
            <span>Sát</span>
          </button>
        </div>
      </div>

      {/* 6. Bottom-Right: Contextual Interact Button (visible ONLY when promptTarget !== null) */}
      {promptTarget && (
        <div className="hud-bottom-right">
          {stance === 'stealth' && promptTarget.quickAction && (
            <div className="stealth-actions" role="group" aria-label={promptTarget.label}>
              {stealthActions.map(([id,icon,label]) => (
                <button key={id} title={label} onClick={() => promptTarget.quickAction?.(id)}>
                  <img alt="" src={`./assets/ui/menu/${icon}.png`} />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          )}
          <div className="hud-interact-hint" title={promptTarget.subLabel || promptTarget.label}>
            <span className="hud-interact-label">{promptTarget.label}</span>
            <kbd>{promptTarget.hotkey || 'E'}</kbd>
          </div>
          <button
            type="button"
            className={`hud-circle-btn hud-interact-btn kind-${promptTarget.kind}`}
            onClick={onInteractNearest}
            aria-label={promptTarget.label}
            title={`${promptTarget.label} (${promptTarget.hotkey || 'E'})`}
          >
            <img src="./assets/ui/dialog/Bubble.png" alt="" className="hud-interact-bubble" />
            <span className="hud-interact-dots" aria-hidden="true">•••</span>
          </button>
        </div>
      )}
    </div>
  );
}
