import { useEffect, useMemo, useRef, useState } from 'react';
import type { GamepadAction, GamepadController } from '../core/gamepadController';
import {
  CloudSaveManager,
  CustomDiffManager,
  ModManager,
  TutorialManager,
  loadCustomDiff,
  loadTutorials,
  type CustomDiffModifier,
  type TutorialEntry,
} from '../systems/platformSystems';

/* ==================== CustomDiffModal (CustomDiffUI) ==================== */

export interface CustomDiffModalProps {
  selectedIds: string[];
  onApply: (selectedIds: string[], multiplier: number) => void;
  onClose: () => void;
}

export function CustomDiffModal({ selectedIds, onApply, onClose }: CustomDiffModalProps) {
  const [mgr] = useState(() => {
    const m = new CustomDiffManager();
    m.setSelected(selectedIds);
    return m;
  });
  const [groups, setGroups] = useState<Array<{ groupId: string; title: string; items: CustomDiffModifier[] }>>([]);
  const [, setTick] = useState(0);

  useEffect(() => {
    let alive = true;
    void loadCustomDiff().then((ds) => {
      if (!alive) return;
      mgr.setDataset(ds);
      setGroups(mgr.getGroups());
    });
    return () => {
      alive = false;
    };
  }, [mgr]);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="r-panel-card orig-menu-shell" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>⚙ Độ Khó Tùy Biến (CustomDiffUI — {groups.length} Nhóm)</h2>
            <p className="modal-sub">
              Điểm thử thách: {mgr.getTotalScore()} · Hệ số độ khó: x{mgr.getDifficultyMultiplier()}
            </p>
          </div>
          <button type="button" className="btn btn-icon" onClick={onClose} aria-label="Đóng">×</button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, maxHeight: '62vh', overflow: 'auto', marginBottom: 12 }}>
          {groups.map((g) => (
            <div key={g.groupId} className="r-box">
              <h3>{g.title} ({g.items.length})</h3>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {g.items.map((mod) => {
                  const active = mgr.selectedIds.has(mod.id);
                  return (
                    <button
                      key={mod.id}
                      type="button"
                      className={`btn btn-sm ${active ? 'active btn-accent' : ''}`}
                      disabled={mod.locked}
                      onClick={() => {
                        mgr.toggleModifier(mod.id);
                        setTick((t) => t + 1);
                      }}
                    >
                      {active ? '✓ ' : ''}{mod.name} ({mod.overrideLoc || `+${mod.score}`})
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <button
            type="button"
            className="btn"
            onClick={() => {
              mgr.setSelected([]);
              setTick((t) => t + 1);
            }}
          >
            Đặt lại mặc định
          </button>
          <button
            type="button"
            className="btn btn-accent"
            onClick={() => {
              onApply(Array.from(mgr.selectedIds), mgr.getDifficultyMultiplier());
              onClose();
            }}
          >
            Áp Dụng Độ Khó (x{mgr.getDifficultyMultiplier()})
          </button>
        </div>
      </div>
    </div>
  );
}

/* ==================== ModManagerModal (UIModMain) ==================== */

export interface ModManagerModalProps {
  manager?: ModManager;
  onChange?: (enabledIds: string[]) => void;
  onClose: () => void;
}

export function ModManagerModal({ manager: extMgr, onChange, onClose }: ModManagerModalProps) {
  const [mgr] = useState(() => extMgr ?? new ModManager());
  const [jsonInput, setJsonInput] = useState('');
  const [status, setStatus] = useState('');
  const [, setTick] = useState(0);

  const importMod = () => {
    const res = mgr.registerModJson(jsonInput);
    setStatus(res.message);
    if (res.ok) {
      setJsonInput('');
      onChange?.(mgr.getEnabledModIds());
      setTick((t) => t + 1);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="r-panel-card orig-menu-shell" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>🧩 Quản Lý Mod Cục Bộ (ModManager / UIModMain)</h2>
            <p className="modal-sub">Lưu trữ &amp; kích hoạt gói mở rộng JSON trực tiếp trên trình duyệt</p>
          </div>
          <button type="button" className="btn btn-icon" onClick={onClose} aria-label="Đóng">×</button>
        </div>

        {status && <div className="r-box" style={{ marginBottom: 10, color: '#ffe3a8' }}>{status}</div>}

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
          <div className="r-box">
            <h3>Danh Sách Mod ({mgr.mods.length})</h3>
            {mgr.mods.length === 0 ? (
              <p className="r-muted">Chưa cài đặt mod cục bộ nào.</p>
            ) : (
              mgr.mods.map((m) => (
                <div key={m.id} className="r-row-card" style={{ padding: 8, marginBottom: 6, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <strong>{m.name}</strong> <small className="r-muted">v{m.version}</small>
                    <div className="r-muted" style={{ fontSize: 12 }}>{m.desc}</div>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      className={`btn btn-sm ${m.enabled ? 'btn-accent' : ''}`}
                      onClick={() => {
                        mgr.toggleMod(m.id);
                        onChange?.(mgr.getEnabledModIds());
                        setTick((t) => t + 1);
                      }}
                    >
                      {m.enabled ? 'Đang bật' : 'Đã tắt'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => {
                        mgr.removeMod(m.id);
                        onChange?.(mgr.getEnabledModIds());
                        setTick((t) => t + 1);
                      }}
                    >
                      Xóa
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="r-box">
            <h3>Nhập Gói Mod JSON</h3>
            <textarea
              rows={7}
              value={jsonInput}
              onChange={(e) => setJsonInput(e.target.value)}
              placeholder='{"id":"my_mod","name":"Võ Lâm Mở Rộng","version":"1.0","desc":"Mô tả..."}'
              style={{ width: '100%', padding: 8, background: '#16110c', color: '#f2e1c2', border: '1px solid #7a623f', marginBottom: 10 }}
            />
            <button type="button" className="btn btn-accent" onClick={importMod}>
              📥 Nạp Mod JSON
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ==================== TutorialModal (UITutorial) ==================== */

export interface TutorialModalProps {
  initialGroup?: string;
  initialEntryId?: string;
  manager?: TutorialManager;
  onClose: () => void;
}

export function TutorialModal({
  initialGroup,
  initialEntryId,
  manager: extMgr,
  onClose,
}: TutorialModalProps) {
  const [mgr] = useState(() => extMgr ?? new TutorialManager());
  const [entries, setEntries] = useState<TutorialEntry[]>(() => mgr.getEntries());
  const [group, setGroup] = useState<string>(initialGroup ?? 'all');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string>(initialEntryId ?? '');

  useEffect(() => {
    if (entries.length > 0) return;
    let alive = true;
    void loadTutorials().then((list) => {
      if (!alive) return;
      mgr.setEntries(list);
      setEntries(list);
      if (!selectedId && list[0]) {
        const first = initialGroup ? list.find((e) => e.group === initialGroup) ?? list[0] : list[0];
        setSelectedId(first.id);
        mgr.markRead(first.id);
      }
    });
    return () => {
      alive = false;
    };
  }, [mgr, entries.length, initialGroup, selectedId]);

  const filtered = useMemo(() => mgr.search(query, group), [mgr, entries, query, group]);
  const active = filtered.find((e) => e.id === selectedId) ?? filtered[0] ?? null;
  const pageTitle = (entry: TutorialEntry) => {
    const pages = entries.filter(e => e.title === entry.title);
    return pages.length > 1 ? `${entry.title} · ${pages.findIndex(e => e.id === entry.id) + 1}/${pages.length}` : entry.title;
  };
  const [,refreshRead] = useState(0);
  useEffect(() => {
    if (active && !mgr.readIds.has(active.id)) {
      mgr.markRead(active.id);
      refreshRead(n => n+1);
    }
  }, [mgr,active]);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="r-panel-card orig-menu-shell" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>Cẩm Nang Giang Hồ</h2>
            <p className="modal-sub">Đã đọc {mgr.readIds.size}/{entries.length} mục hướng dẫn minh họa</p>
          </div>
          <button type="button" className="btn btn-icon" onClick={onClose} aria-label="Đóng">×</button>
        </div>

        <div className="rel-tools" style={{ marginBottom: 12 }}>
          <select value={group} onChange={(e) => setGroup(e.target.value)}>
            <option value="all">Tất cả chuyên mục ({entries.length})</option>
            {mgr.getGroups().map((g) => (
              <option key={g} value={g}>{g}</option>
            ))}
          </select>
          <input
            type="search"
            placeholder="Tìm hướng dẫn..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'min(280px,32%) minmax(0,1fr)', gap: 14 }}>
          <div className="r-box" style={{ maxHeight: '67dvh', overflow: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
            {filtered.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`r-row-card btn ${active?.id === item.id ? 'active btn-accent' : ''}`}
                style={{ textAlign: 'left', padding: '7px 10px' }}
                onClick={() => {
                  setSelectedId(item.id);
                  mgr.markRead(item.id);
                }}
              >
                {mgr.readIds.has(item.id) ? '✓ ' : '• '}
                {pageTitle(item)}
              </button>
            ))}
          </div>

          <div className="r-box">
            {active ? (
              <div>
                <h3>{pageTitle(active)}</h3>
                <img
                  src={active.image}
                  alt={active.title}
                  style={{ width: '100%', maxHeight: '60dvh', objectFit: 'contain', background: 'rgba(24, 18, 12, 0.25)', borderRadius: 6, marginBottom: 10 }}
                />
                <p style={{ lineHeight: 1.6 }}>{active.desc}</p>
              </div>
            ) : (
              <p className="r-muted">Không có mục hướng dẫn khớp bộ lọc.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ==================== CloudSaveModal (Strictly Local Storage Vault) ==================== */

export interface CloudSaveModalProps {
  currentHeroName: string;
  currentLevel: number;
  currentMapName: string;
  getCurrentSavePayload: () => unknown;
  onRestoreSnapshotPayload: (payloadJson: string) => void;
  manager?: CloudSaveManager;
  onClose: () => void;
}

export function CloudSaveModal({
  currentHeroName,
  currentLevel,
  currentMapName,
  getCurrentSavePayload,
  onRestoreSnapshotPayload,
  manager: extMgr,
  onClose,
}: CloudSaveModalProps) {
  const [mgr] = useState(() => extMgr ?? new CloudSaveManager());
  const [label, setLabel] = useState(`${currentHeroName} · Lv.${currentLevel}`);
  const [importText, setImportText] = useState('');
  const [status, setStatus] = useState('');
  const [, setTick] = useState(0);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="r-panel-card orig-menu-shell" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>💾 Kho Lưu Trữ Dự Phòng Cục Bộ (CloudSaveUI Local Vault)</h2>
            <p className="modal-sub">Lưu trữ 100% cục bộ trên trình duyệt (IndexedDB/localStorage) &amp; xuất/nhập JSON</p>
          </div>
          <button type="button" className="btn btn-icon" onClick={onClose} aria-label="Đóng">×</button>
        </div>

        {status && <div className="r-box" style={{ marginBottom: 10, color: '#ffe3a8' }}>{status}</div>}

        <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: 14 }}>
          <div className="r-box">
            <h3>Bản Sao Lưu Cục Bộ ({mgr.snapshots.length})</h3>
            <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
              <input
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                style={{ flex: 1, padding: '4px 8px' }}
              />
              <button
                type="button"
                className="btn btn-accent"
                onClick={() => {
                  const snap = mgr.createSnapshot({
                    label,
                    heroName: currentHeroName,
                    level: currentLevel,
                    mapName: currentMapName,
                    payload: getCurrentSavePayload(),
                  });
                  setStatus(`Đã tạo bản sao lưu cục bộ [${snap.label}].`);
                  setTick((t) => t + 1);
                }}
              >
                ➕ Sao Lưu Ngay
              </button>
            </div>

            <div style={{ maxHeight: 300, overflow: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
              {mgr.snapshots.map((s) => (
                <div key={s.id} className="r-row-card" style={{ padding: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <strong>{s.label}</strong>
                    <div className="r-muted" style={{ fontSize: 12 }}>
                      {s.mapName} · {new Date(s.savedAt).toLocaleString()}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      className="btn btn-sm btn-accent"
                      onClick={() => onRestoreSnapshotPayload(s.payloadJson)}
                    >
                      Khôi phục
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => {
                        const txt = mgr.exportSnapshotJson(s.id);
                        if (txt) setImportText(txt);
                        setStatus(`Đã xuất JSON của [${s.label}] sang ô bên cạnh.`);
                      }}
                    >
                      Xuất
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => {
                        mgr.deleteSnapshot(s.id);
                        setTick((t) => t + 1);
                      }}
                    >
                      Xóa
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="r-box">
            <h3>Xuất / Nhập JSON Cục Bộ</h3>
            <textarea
              rows={9}
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder="Dán JSON bản sao lưu vào đây để nhập..."
              style={{ width: '100%', padding: 8, background: '#16110c', color: '#f2e1c2', border: '1px solid #7a623f', marginBottom: 10 }}
            />
            <button
              type="button"
              className="btn btn-accent"
              onClick={() => {
                const res = mgr.importSnapshotJson(importText);
                setStatus(res.message);
                setTick((t) => t + 1);
              }}
            >
              📥 Nhập JSON Vào Kho Lưu
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ==================== JoyStickBattleControl (Virtual Joystick + Gamepad Widget) ==================== */

export interface JoyStickBattleControlProps {
  controller: GamepadController;
  visible?: boolean;
  onActionPress?: (action: GamepadAction) => void;
}

export function JoyStickBattleControl({
  controller,
  visible = true,
  onActionPress,
}: JoyStickBattleControlProps) {
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const padRef = useRef<HTMLDivElement | null>(null);
  const dragging = useRef(false);

  if (!visible) return null;

  const updateStick = (clientX: number, clientY: number) => {
    const el = padRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = rect.width * 0.4;
    let dx = (clientX - cx) / maxR;
    let dy = (clientY - cy) / maxR;
    const len = Math.hypot(dx, dy);
    if (len > 1) {
      dx /= len;
      dy /= len;
    }
    setKnob({ x: dx * maxR, y: dy * maxR });
    controller.setVirtualStick(dx, dy);
  };

  const resetStick = () => {
    dragging.current = false;
    setKnob({ x: 0, y: 0 });
    controller.setVirtualStick(0, 0);
  };

  return (
    <div
      style={{
        position: 'fixed',
        left: 18,
        right: 18,
        bottom: 18,
        zIndex: 65,
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'flex-end',
        pointerEvents: 'none',
      }}
    >
      <div
        ref={padRef}
        onPointerDown={(e) => {
          dragging.current = true;
          updateStick(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (dragging.current) updateStick(e.clientX, e.clientY);
        }}
        onPointerUp={resetStick}
        onPointerCancel={resetStick}
        style={{
          width: 112,
          height: 112,
          borderRadius: '50%',
          background: 'rgba(20, 26, 23, 0.72)',
          border: '2px solid rgba(231, 197, 126, 0.65)',
          position: 'relative',
          pointerEvents: 'auto',
          touchAction: 'none',
        }}
      >
        <div
          style={{
            width: 44,
            height: 44,
            borderRadius: '50%',
            background: 'radial-gradient(#f7dfa3, #a67c3b)',
            position: 'absolute',
            left: '50%',
            top: '50%',
            transform: `translate(calc(-50% + ${knob.x}px), calc(-50% + ${knob.y}px))`,
          }}
        />
      </div>

      <div style={{ display: 'flex', gap: 8, pointerEvents: 'auto' }}>
        {(
          [
            ['interact', 'E · Tương tác'],
            ['stealth', 'Q · Ám hành'],
            ['menu', 'C · Nhân vật'],
          ] as Array<[GamepadAction, string]>
        ).map(([act, label]) => (
          <button
            key={act}
            type="button"
            className="btn"
            style={{
              background: 'rgba(24, 20, 15, 0.85)',
              border: '1px solid rgba(231, 197, 126, 0.65)',
              color: '#f7dfa3',
              padding: '8px 12px',
            }}
            onPointerDown={() => {
              controller.setVirtualButton(act, true);
              onActionPress?.(act);
            }}
            onPointerUp={() => controller.setVirtualButton(act, false)}
            onPointerLeave={() => controller.setVirtualButton(act, false)}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
