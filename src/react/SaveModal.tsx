import { useEffect, useState } from 'react';
import { getPortraitUrl } from '../core/portraitResolver';
import { deleteSaveSlot, listSaveSlots, parseAndValidateSaveJson, putSaveSlot, type FullSaveSlot } from '../core/saveDB';

interface SaveModalProps {
  initialTab?: 'save' | 'load' | 'settings';
  muted: boolean;
  bgmVolume: number;
  sfxVolume: number;
  thumbnails: Record<string, string>;
  onOpenAchievements?: () => void;
  onOpenHandbook?: () => void;
  onOpenCloudSave?: () => void;
  onOpenMods?: () => void;
  onOpenTutorial?: () => void;
  onToggleMute: () => void;
  onBgmVolume: (v: number) => void;
  onSfxVolume: (v: number) => void;
  onSaveSlot: (slotId: number) => Promise<void>;
  onLoadSlot: (slot: FullSaveSlot) => void;
  onClose: () => void;
}

export function SaveModal({
  initialTab = 'save',
  muted,
  bgmVolume,
  sfxVolume,
  thumbnails,
  onOpenAchievements,
  onOpenHandbook,
  onOpenCloudSave,
  onOpenMods,
  onOpenTutorial,
  onToggleMute,
  onBgmVolume,
  onSfxVolume,
  onSaveSlot,
  onLoadSlot,
  onClose,
}: SaveModalProps) {
  const [tab, setTab] = useState<'save' | 'load' | 'settings'>(initialTab);
  const [slots, setSlots] = useState<FullSaveSlot[]>([]);
  const [statusMsg, setStatusMsg] = useState('');

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const refresh = () => {
    void listSaveSlots().then(setSlots);
  };

  useEffect(() => {
    refresh();
  }, []);

  const slotIds = [1, 2, 3, 4, 5, 6];

  const handleExport = (slot: FullSaveSlot) => {
    const blob = new Blob([JSON.stringify(slot, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `heroadventure-slot${slot.slotId}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const parsed = parseAndValidateSaveJson(String(reader.result));
        const rawSlot = Number(parsed.slotId);
        parsed.slotId = Number.isFinite(rawSlot) ? Math.max(1, Math.min(6, Math.floor(rawSlot))) : 1;
        await putSaveSlot(parsed);
        refresh();
        setStatusMsg(`Đã nhập thành công vào Ô #${parsed.slotId}!`);
      } catch (err) {
        setStatusMsg(`Lỗi nhập file: ${String(err)}`);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div data-mode={tab} className="modal-backdrop panel-save" onClick={onClose}>
      <div className="r-panel-card orig-menu-shell" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>Hệ Thống · Lưu Trữ &amp; Hồ Sơ Giang Hồ</h2>
            <p className="modal-sub">6 ô lưu độc lập, thiết lập âm thanh, Thành tựu (163) và Thiên Hạ Đồ Giám</p>
          </div>
          <div className="r-panel-head-right">
            {onOpenAchievements && (
              <button className="btn btn-sm" onClick={onOpenAchievements}>🏆 Thành tựu</button>
            )}
            {onOpenHandbook && (
              <button className="btn btn-sm" onClick={onOpenHandbook}>📖 Đồ giám</button>
            )}
            {onOpenCloudSave && (
              <button className="btn btn-sm" onClick={onOpenCloudSave}>☁ Lưu cục bộ</button>
            )}
            {onOpenMods && (
              <button className="btn btn-sm" onClick={onOpenMods}>🧩 Mods</button>
            )}
            {onOpenTutorial && (
              <button className="btn btn-sm" onClick={onOpenTutorial}>📘 Cẩm nang</button>
            )}
            <label className="btn btn-sm" style={{ display: 'inline-flex', alignItems: 'center' }}>
              Nhập JSON
              <input type="file" accept="application/json" hidden onChange={handleImport} />
            </label>
            <button className="btn btn-icon" onClick={onClose} aria-label="Đóng">×</button>
          </div>
        </div>

        <div className="rel-tools" style={{ marginBottom: 12 }}>
          <button type="button" className={`btn ${tab === 'save' ? 'active btn-accent' : ''}`} onClick={() => setTab('save')}>
            💾 Lưu trữ
          </button>
          <button type="button" className={`btn ${tab === 'load' ? 'active btn-accent' : ''}`} onClick={() => setTab('load')}>
            📂 Đọc lưu trữ
          </button>
          <button type="button" className={`btn ${tab === 'settings' ? 'active btn-accent' : ''}`} onClick={() => setTab('settings')}>
            ⚙ Hệ thống
          </button>
        </div>

        {statusMsg && <p className="r-muted" style={{ marginBottom: 10 }}>{statusMsg}</p>}

        {(tab === 'save' || tab === 'load') && (
          <section className="r-box" style={{ marginBottom: 12 }}>
            <h3>{tab === 'save' ? 'Lưu Tiến Trình Vào Hồ Sơ (6 Ô)' : 'Chọn Hồ Sơ Để Đọc Lưu Trữ (6 Ô)'}</h3>
            <div className="r-stack">
              {slotIds.map((id) => {
                const data = slots.find((s) => s.slotId === id);
                const thumb = data ? thumbnails[data.mapId] : undefined;
                return (
                  <div key={id} className={data ? 'r-row-card save-slot full' : 'r-row-card save-slot'}>
                    <div className="orig-save-preview">
                      {data ? (
                        <img
                          src={thumb || getPortraitUrl(data.charId || data.player?.charId || '100')}
                          alt=""
                          className="orig-save-thumb"
                        />
                      ) : (
                        <span className="orig-save-empty-num">#{id}</span>
                      )}
                    </div>
                    <div>
                      <strong>Ô Lưu #{id} {data ? `· ${data.heroName}` : ''}</strong>
                      {data ? (
                        <div className="r-muted" style={{ fontSize: 12 }}>
                          Lv.{data.level} · {data.mapName} · Ngày {data.day} · {data.silver} Bạc<br />
                          <small>{data.savedAt}</small>
                        </div>
                      ) : (
                        <div className="r-muted" style={{ fontSize: 12 }}>Chưa có dữ liệu lưu</div>
                      )}
                    </div>
                    <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                      {tab === 'save' && (
                        <button
                          className="btn btn-sm btn-accent"
                          onClick={async () => {
                            try {
                              await onSaveSlot(id);
                              refresh();
                              setStatusMsg(`Đã lưu tiến trình vào Ô #${id}!`);
                            } catch (err) {
                              setStatusMsg(`Lỗi lưu Ô #${id}: ${String(err)}`);
                            }
                          }}
                        >
                          Lưu
                        </button>
                      )}
                      {data && (
                        <>
                          <button
                            className={`btn btn-sm ${tab === 'load' ? 'btn-accent' : ''}`}
                            onClick={() => onLoadSlot(data)}
                          >
                            Tải
                          </button>
                          <button className="btn btn-sm" onClick={() => handleExport(data)} title="Xuất file JSON">Xuất</button>
                          <button
                            className="btn btn-sm"
                            onClick={async () => {
                              await deleteSaveSlot(id);
                              refresh();
                            }}
                          >
                            Xóa
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {tab === 'settings' && (
          <section className="r-box orig-settings-box">
            <h3>Thiết Lập Âm Thanh &amp; Hiển Thị</h3>
            <div className="r-stack">
              <div className="r-row-card">
                <div>
                  <strong>Âm thanh tổng</strong>
                  <div className="r-muted" style={{ fontSize: 12 }}>Bật hoặc tắt toàn bộ nhạc nền và hiệu ứng</div>
                </div>
                <button className="btn btn-sm btn-accent" onClick={onToggleMute}>
                  {muted ? 'Đang tắt âm' : 'Đang bật âm'}
                </button>
              </div>

              <div className="r-row-card orig-slider-row">
                <div className="orig-slider-head">
                  <strong>Nhạc nền (BGM bản đồ)</strong>
                  <span>{Math.round(bgmVolume * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(bgmVolume * 100)}
                  onChange={(e) => onBgmVolume(Number(e.target.value) / 100)}
                />
              </div>

              <div className="r-row-card orig-slider-row">
                <div className="orig-slider-head">
                  <strong>Hiệu ứng âm thanh (SFX)</strong>
                  <span>{Math.round(sfxVolume * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(sfxVolume * 100)}
                  onChange={(e) => onSfxVolume(Number(e.target.value) / 100)}
                />
              </div>

              <div className="r-box" style={{ marginTop: 6 }}>
                <h3>Phím Tắt Giang Hồ</h3>
                <div className="orig-hotkey-list">
                  <div><kbd>WASD</kbd><span>Di chuyển (Shift chạy)</span></div>
                  <div><kbd>E</kbd><span>Tương tác / Nói chuyện / Qua cổng</span></div>
                  <div><kbd>I</kbd><span>Nhân vật &amp; Túi đồ</span></div>
                  <div><kbd>K</kbd><span>Võ học tâm pháp</span></div>
                  <div><kbd>V</kbd><span>Võ đạo &amp; Kinh mạch</span></div>
                  <div><kbd>N</kbd><span>Năng lực (25 kỹ năng)</span></div>
                  <div><kbd>P</kbd><span>Quan hệ thế lực</span></div>
                  <div><kbd>J</kbd><span>Nhật ký giang hồ</span></div>
                  <div><kbd>M</kbd><span>Đại bản đồ thế giới</span></div>
                  <div><kbd>Q</kbd><span>Ẩn thân (Tiềm hành)</span></div>
                  <div><kbd>Z</kbd><span>Đả tọa điều tức</span></div>
                  <div><kbd>O</kbd><span>Lưu trữ &amp; Hệ thống</span></div>
                </div>
              </div>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
