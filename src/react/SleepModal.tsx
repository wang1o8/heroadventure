import { useState } from 'react';
import { SHICHEN_NAMES } from '../core/timeSystem';

interface SleepModalProps {
  bedLabel: string;
  currentHour: number;
  currentDay: number;
  stamina: number;
  maxStamina: number;
  mood: number;
  maxMood: number;
  onSleep: (hours: number) => void;
  onClose: () => void;
}

export function SleepModal({
  bedLabel,
  currentHour,
  currentDay,
  stamina,
  maxStamina,
  mood,
  maxMood,
  onSleep,
  onClose,
}: SleepModalProps) {
  const [hours, setHours] = useState(4);
  const curIdx = ((Math.floor(currentHour) % 12) + 12) % 12;
  const wakeHourTotal = curIdx + hours;
  const wakeDay = currentDay + Math.floor(wakeHourTotal / 12);
  const wakeHour = wakeHourTotal % 12;
  const staminaGain = Math.min(maxStamina - stamina, hours * 22);
  const moodGain = Math.min(maxMood - mood, hours * 6);

  return (
    <div data-guide="Sleep" className="modal-backdrop" onClick={onClose}>
      <div className="r-panel-card r-compact-modal" style={{ maxWidth: 500 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>🛏 {bedLabel}</h2>
            <p className="modal-sub">Chọn thời gian nghỉ ngơi để hồi phục Thể lực & Tâm tình</p>
          </div>
          <button className="btn btn-icon" onClick={onClose} aria-label="Đóng">×</button>
        </div>

        <div className="r-box" style={{ marginBottom: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
            <span>Hiện tại: <strong>Ngày {currentDay} · Giờ {SHICHEN_NAMES[curIdx]}</strong></span>
            <span>Thức dậy: <strong style={{ color: '#ffe088' }}>Ngày {wakeDay} · Giờ {SHICHEN_NAMES[wakeHour]}</strong></span>
          </div>

          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
            {[1, 2, 4, 6, 8].map((h) => (
              <button
                key={h}
                type="button"
                className={`btn btn-sm ${hours === h ? 'btn-accent' : ''}`}
                onClick={() => setHours(h)}
              >
                {h} canh giờ
              </button>
            ))}
          </div>

          <div className="orig-bonus-pills">
            <span className="pill">⚡ Thể lực: {stamina} → {Math.min(maxStamina, stamina + staminaGain)} (+{staminaGain})</span>
            <span className="pill">😊 Tâm tình: {mood} → {Math.min(maxMood, mood + moodGain)} (+{moodGain})</span>
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button type="button" className="btn" onClick={onClose}>Hủy</button>
          <button
            type="button"
            className="btn btn-accent"
            onClick={() => {
              onSleep(hours);
              onClose();
            }}
          >
            Ngủ {hours} canh giờ →
          </button>
        </div>
      </div>
    </div>
  );
}
