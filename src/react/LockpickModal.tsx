import { useState } from 'react';
import type { WorldInteractable } from '../world/worldInteractables';

interface LockpickModalProps {
  chest: WorldInteractable;
  mechanismLevel: number;
  stamina: number;
  stealth: boolean;
  isAdmin: boolean;
  onUnlockResult: (chest: WorldInteractable, success: boolean) => void;
  onClose: () => void;
}

export function LockpickModal({
  chest,
  mechanismLevel,
  stamina,
  stealth,
  isAdmin,
  onUnlockResult,
  onClose,
}: LockpickModalProps) {
  const lockLv = chest.lockLevel ?? 1;
  const guaranteed = isAdmin || mechanismLevel >= lockLv;
  const chancePct = guaranteed ? 100 : Math.max(30, 68 - (lockLv - mechanismLevel) * 20 + (stealth ? 12 : 0));
  const [status, setStatus] = useState<string>('');

  const attempt = () => {
    if (stamina < chest.staminaCost && !isAdmin) {
      setStatus(`Không đủ Thể lực (cần ${chest.staminaCost})!`);
      return;
    }
    const ok = guaranteed || Math.random() * 100 <= chancePct;
    onUnlockResult(chest, ok);
    if (ok) {
      onClose();
    } else {
      setStatus('Trượt tay khi bẻ khóa! (+25 EXP Cơ quan — hãy thử lại hoặc luyện thêm Cơ quan)');
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="r-panel-card r-compact-modal" style={{ maxWidth: 480 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>🧰 {chest.label}</h2>
            <p className="modal-sub">Mở rương & Bẻ khóa (Kỹ năng Cơ quan)</p>
          </div>
          <button className="btn btn-icon" onClick={onClose} aria-label="Đóng">×</button>
        </div>

        <div className="r-box" style={{ marginBottom: 12 }}>
          <div className="orig-bonus-pills" style={{ marginBottom: 10 }}>
            <span className="pill">🔒 Cấp khóa: Lv.{lockLv}</span>
            <span className="pill">⚙ Cơ quan của bạn: Lv.{mechanismLevel}</span>
            <span className="pill" style={{ color: chancePct >= 80 ? '#7ae5a0' : '#ffcf78' }}>
              Tỉ lệ thành công: {chancePct}%
            </span>
          </div>
          <p className="r-muted" style={{ fontSize: 13, lineHeight: 1.55 }}>
            {stealth
              ? '👁 Đang ở chế độ Đi lặng lẽ (+12% tỉ lệ bẻ khóa & không bị phát hiện).'
              : '💡 Mẹo: Bật Đi lặng lẽ (Q) khi mở rương trong thôn/thành để tránh bị dân làng phát hiện giảm hảo cảm.'}
          </p>
          {status && <p style={{ color: '#ff9d78', marginTop: 8, fontSize: 13 }}>{status}</p>}
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button type="button" className="btn" onClick={onClose}>Đóng</button>
          <button type="button" className="btn btn-accent" onClick={attempt}>
            🔓 Bẻ khóa mở rương (-{chest.staminaCost} TL)
          </button>
        </div>
      </div>
    </div>
  );
}
