import { useEffect, useState } from 'react';
import { deleteSaveSlot, listSaveSlots, type FullSaveSlot } from '../core/saveDB';

interface SaveModalProps {
  muted: boolean;
  onToggleMute: () => void;
  onSaveSlot: (slotId: number) => Promise<void>;
  onLoadSlot: (slot: FullSaveSlot) => void;
  onClose: () => void;
}

export function SaveModal({
  muted,
  onToggleMute,
  onSaveSlot,
  onLoadSlot,
  onClose,
}: SaveModalProps) {
  const [slots, setSlots] = useState<FullSaveSlot[]>([]);

  const refresh = () => {
    void listSaveSlots().then(setSlots);
  };

  useEffect(() => {
    refresh();
  }, []);

  const slotIds = [1, 2, 3];

  return (
    <div className="modal-backdrop panel-save" onClick={onClose}>
      <div className="r-panel-card r-narrow" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>Lưu và tải tiến trình</h2>
            <p className="modal-sub">Lưu toàn bộ chỉ số, võ công, kinh mạch, cường hóa, hảo cảm và cốt truyện</p>
          </div>
          <button className="btn btn-icon" onClick={onClose}>×</button>
        </div>

        <div className="r-stack">
          {slotIds.map((id) => {
            const data = slots.find((s) => s.slotId === id);
            return (
              <div key={id} className={data ? "r-row-card save-slot full" : "r-row-card save-slot"}>
                <div>
                  <strong>Ô Lưu #{id}</strong>
                  {data ? (
                    <div className="r-muted" style={{ fontSize: 12 }}>
                      {data.heroName} · Lv.{data.level} · {data.mapName} · Ngày {data.day} · {data.savedAt}
                    </div>
                  ) : (
                    <div className="r-muted" style={{ fontSize: 12 }}>Trống</div>
                  )}
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    className="btn btn-sm btn-accent"
                    onClick={async () => {
                      await onSaveSlot(id);
                      refresh();
                    }}
                  >
                    Lưu
                  </button>
                  {data && (
                    <>
                      <button className="btn btn-sm" onClick={() => onLoadSlot(data)}>
                        Tải
                      </button>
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

        <div className="r-box" style={{ marginTop: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span>Âm thanh (BGM & SFX)</span>
          <button className="btn btn-sm" onClick={onToggleMute}>
            {muted ? 'Đang tắt âm' : 'Đang bật âm'}
          </button>
        </div>
      </div>
    </div>
  );
}
