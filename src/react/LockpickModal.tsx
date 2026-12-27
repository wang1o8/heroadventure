import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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

const PIN_CENTERS = [0.5, 0.34, 0.66, 0.42, 0.58];
const MAX_MISTAKES = 3;

export function LockpickModal({
  chest,
  mechanismLevel,
  stamina,
  stealth,
  isAdmin,
  onUnlockResult,
  onClose,
}: LockpickModalProps) {
  const lockLv = Math.max(1, Math.min(5, chest.lockLevel ?? 1));
  const totalPins = Math.min(5, Math.max(2, lockLv + 1));

  const sweetRadius = useMemo(() => {
    if (isAdmin) return 0.28;
    return Math.max(
      0.08,
      Math.min(0.26, 0.17 - (lockLv - 1) * 0.022 + mechanismLevel * 0.02 + (stealth ? 0.025 : 0)),
    );
  }, [isAdmin, lockLv, mechanismLevel, stealth]);

  const [pinIndex, setPinIndex] = useState(0);
  const [pinResults, setPinResults] = useState<Array<'good' | 'bad' | 'pending'>>(() =>
    Array.from({ length: totalPins }, () => 'pending'),
  );
  const [mistakes, setMistakes] = useState(0);
  const [cursor, setCursor] = useState(0.15);
  const [status, setStatus] = useState<string>(
    `Canh kim vào vùng vàng trên ổ khóa và bấm [Space] để mở từng chốt (${totalPins} chốt)!`,
  );

  const dirRef = useRef(1);
  const solvedRef = useRef(false);
  const sweetCenter = PIN_CENTERS[pinIndex % PIN_CENTERS.length];

  useEffect(() => {
    const speed = 0.022 + lockLv * 0.0045 - Math.min(0.012, mechanismLevel * 0.002);
    const id = window.setInterval(() => {
      setCursor((prev) => {
        let next = prev + dirRef.current * speed;
        if (next >= 1) {
          next = 1;
          dirRef.current = -1;
        } else if (next <= 0) {
          next = 0;
          dirRef.current = 1;
        }
        return next;
      });
    }, 28);
    return () => window.clearInterval(id);
  }, [lockLv, mechanismLevel]);

  const attemptPin = useCallback(() => {
    if (solvedRef.current) return;
    if (stamina < chest.staminaCost && !isAdmin) {
      setStatus(`Không đủ Thể lực (cần ${chest.staminaCost})!`);
      return;
    }

    const hit = Math.abs(cursor - sweetCenter) <= sweetRadius;
    if (hit) {
      const nextPins = [...pinResults];
      nextPins[pinIndex] = 'good';
      setPinResults(nextPins);
      const nextIdx = pinIndex + 1;
      if (nextIdx >= totalPins) {
        solvedRef.current = true;
        onUnlockResult(chest, true);
        onClose();
      } else {
        setPinIndex(nextIdx);
        setStatus(`✓ Bật chốt #${nextIdx} thành công! Tiếp tục chốt #${nextIdx + 1}/${totalPins}.`);
      }
      return;
    }

    const nextMistakes = mistakes + 1;
    const nextPins = [...pinResults];
    nextPins[pinIndex] = 'bad';
    if (nextMistakes >= MAX_MISTAKES) {
      onUnlockResult(chest, false);
      setMistakes(0);
      setPinIndex(0);
      setPinResults(Array.from({ length: totalPins }, () => 'pending'));
      setStatus('Trượt tay gãy que mở khóa! (+25 EXP Cơ quan — hãy thử lại hoặc luyện thêm Cơ quan)');
    } else {
      setMistakes(nextMistakes);
      setPinResults(nextPins);
      setStatus(`✕ Lệch chốt #${pinIndex + 1}! Còn ${MAX_MISTAKES - nextMistakes} lần thử trước khi gãy que.`);
    }
  }, [
    stamina,
    chest,
    isAdmin,
    cursor,
    sweetCenter,
    sweetRadius,
    pinResults,
    pinIndex,
    totalPins,
    onUnlockResult,
    onClose,
    mistakes,
  ]);

  const keyStateRef = useRef({ attemptPin, onClose });
  keyStateRef.current = { attemptPin, onClose };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const { attemptPin: act, onClose: close } = keyStateRef.current;
      if (e.code === 'Space') {
        e.preventDefault();
        act();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        close();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const effectiveBonusPct = Math.round(sweetRadius * 2 * 100);

  return (
    <div data-guide="Lockpick" className="modal-backdrop" onClick={onClose}>
      <div className="r-panel-card r-compact-modal" style={{ maxWidth: 540 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>🧰 {chest.label}</h2>
            <p className="modal-sub">Mở rương &amp; Bẻ khóa cơ quan ({totalPins} chốt · Thể lực -{chest.staminaCost})</p>
          </div>
          <button type="button" className="btn btn-icon" onClick={onClose} aria-label="Đóng">×</button>
        </div>

        <div className="r-box" style={{ marginBottom: 12 }}>
          <div className="orig-bonus-pills" style={{ marginBottom: 12 }}>
            <span className="pill">🔒 Cấp khóa: Lv.{lockLv}</span>
            <span className="pill">⚙ Cơ quan: Lv.{mechanismLevel}</span>
            <span className="pill" style={{ color: effectiveBonusPct >= 34 ? '#7ae5a0' : '#ffcf78' }}>
              Vùng điểm ngọt: {effectiveBonusPct}%
            </span>
            <span className="pill" style={{ color: mistakes >= 2 ? '#ff8a75' : '#e6d3ad' }}>
              Sai sót: {mistakes}/{MAX_MISTAKES}
            </span>
          </div>

          {/* Lock cylinder artwork (unlock2.png) + tumbler pins (UnlockGood.png / UnlockBad.png) */}
          <div
            style={{
              position: 'relative',
              borderRadius: 8,
              padding: '16px 14px',
              marginBottom: 12,
              border: '1px solid #9c7a49',
              backgroundImage: 'url(./assets/ui/minigames/unlock2.png)',
              backgroundSize: '100% 100%',
              backgroundPosition: 'center',
              backgroundColor: '#1d1610',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'center', gap: 14, alignItems: 'center' }}>
              {pinResults.map((state, idx) => {
                const isCurrent = idx === pinIndex;
                const imgSrc =
                  state === 'good'
                    ? './assets/ui/minigames/UnlockGood.png'
                    : state === 'bad'
                      ? './assets/ui/minigames/UnlockBad.png'
                      : './assets/ui/minigames/UnlockGood.png';
                return (
                  <div
                    key={idx}
                    style={{
                      width: 54,
                      height: 62,
                      borderRadius: 8,
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      background: isCurrent ? 'rgba(246, 208, 96, 0.22)' : 'rgba(18, 13, 9, 0.65)',
                      border: isCurrent ? '2px solid #ffe084' : '1px solid rgba(156, 122, 73, 0.6)',
                      transform: state === 'good' ? 'translateY(-4px)' : 'none',
                      transition: 'transform 0.15s ease',
                    }}
                  >
                    <img
                      src={imgSrc}
                      alt={`Chốt ${idx + 1}`}
                      style={{
                        width: 34,
                        height: 34,
                        objectFit: 'contain',
                        opacity: state === 'pending' ? (isCurrent ? 0.85 : 0.32) : 1,
                        filter: state === 'pending' ? 'grayscale(0.75)' : 'none',
                      }}
                    />
                    <small style={{ fontSize: 10.5, color: isCurrent ? '#ffe6a3' : '#cdb994' }}>
                      #{idx + 1}
                    </small>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Interactive Pin Sweet-Spot Track */}
          <div
            onClick={attemptPin}
            role="button"
            tabIndex={0}
            aria-label="Thanh canh chốt mở khóa"
            style={{
              position: 'relative',
              height: 40,
              borderRadius: 6,
              background: '#17120d',
              border: '1px solid #9c7a49',
              cursor: 'pointer',
              overflow: 'hidden',
              marginBottom: 10,
            }}
          >
            <div
              style={{
                position: 'absolute',
                left: `${Math.max(0, (sweetCenter - sweetRadius) * 100)}%`,
                width: `${Math.min(100, sweetRadius * 2 * 100)}%`,
                top: 0,
                bottom: 0,
                background: 'rgba(242, 208, 107, 0.52)',
                borderLeft: '2px solid #ffe48f',
                borderRight: '2px solid #ffe48f',
              }}
            />
            <div
              style={{
                position: 'absolute',
                left: `${cursor * 100}%`,
                top: 2,
                bottom: 2,
                width: 8,
                transform: 'translateX(-50%)',
                borderRadius: 3,
                background: '#fff3c4',
                boxShadow: '0 0 10px #ffdf85',
              }}
            />
          </div>

          <p className="r-muted" style={{ fontSize: 13, lineHeight: 1.55 }}>
            {stealth
              ? '👁 Đang ở chế độ Đi lặng lẽ (tăng độ rộng điểm ngọt & không bị phát hiện).'
              : '💡 Mẹo: Bật Đi lặng lẽ (Q) khi mở rương trong thôn/thành để tránh bị dân làng phát hiện giảm hảo cảm.'}
          </p>
          {status && <p style={{ color: '#ffcf78', marginTop: 8, fontSize: 13 }}>{status}</p>}
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn" onClick={onClose}>Đóng</button>
          {isAdmin && (
            <button
              type="button"
              className="btn"
              onClick={() => {
                if (solvedRef.current) return;
                solvedRef.current = true;
                onUnlockResult(chest, true);
                onClose();
              }}
            >
              👑 Mở Nhanh (Admin)
            </button>
          )}
          <button type="button" className="btn btn-accent" onClick={attemptPin}>
            🔓 Bấm Chốt #{pinIndex + 1}/{totalPins} [Space]
          </button>
        </div>
      </div>
    </div>
  );
}
