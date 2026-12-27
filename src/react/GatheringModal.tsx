import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { GatheringKind, GatheringResult, GatheringSession } from '../core/lifeSkills';

export type { GatheringKind, GatheringResult, GatheringSession };

export interface GatheringModalProps {
  resolveItem: (id: string) => import('../core/playerState').ItemDef | undefined;
  session: GatheringSession;
  skillLevel: number;
  stamina: number;
  onComplete: (result: GatheringResult) => void;
  onClose: () => void;
}

interface KindVisualMeta {
  title: string;
  skillLabel: string;
  actionLabel: string;
  iconImg: string;
  hint: string;
  accentColor: string;
  fallbackItem: { itemId: string; name: string };
}

const KIND_META: Record<GatheringKind, KindVisualMeta> = {
  mine: {
    title: 'Khai Khoáng Mỏ Đá',
    skillLabel: 'Khai khoáng',
    actionLabel: '⛏ Giáng Cuốc [Space]',
    iconImg: './assets/ui/minigames/miningToolBg.png',
    hint: 'Canh kim chỉ vào tâm mạch vàng để tách quặng tinh khiết!',
    accentColor: '#f4c762',
    fallbackItem: { itemId: '27502', name: 'Thiết Khoáng Thạch' },
  },
  chop: {
    title: 'Đốn Gỗ Rừng Sâu',
    skillLabel: 'Đốn củi',
    actionLabel: '🪓 Vung Rìu [Space]',
    iconImg: './assets/ui/minigames/miningToolBg.png',
    hint: 'Vung rìu đúng thớ gỗ (vùng vàng) qua 3 nhịp để thu gỗ nguyên khối!',
    accentColor: '#8cd96b',
    fallbackItem: { itemId: '28002', name: 'Gỗ Tùng Khô' },
  },
  herb: {
    title: 'Hái Thuốc Linh Thảo',
    skillLabel: 'Hái thuốc',
    actionLabel: '🌿 Cắt Rễ [Space]',
    iconImg: './assets/ui/minigames/caiyao_1.png',
    hint: 'Nhẹ tay cắt đúng điểm ngọt để giữ nguyên dược tính thảo mộc!',
    accentColor: '#67e0a3',
    fallbackItem: { itemId: '27003', name: 'Hoàng Kỳ Thảo' },
  },
  fish: {
    title: 'Buông Cần Câu Cá',
    skillLabel: 'Câu cá',
    actionLabel: '🎣 Giật Cần [Space]',
    iconImg: './assets/ui/minigames/fishing.png',
    hint: 'Giữ dây câu trong vùng an toàn và giật đúng lúc cá cắn mồi!',
    accentColor: '#68c8f7',
    fallbackItem: { itemId: '26101', name: 'Cá Chép Sông' },
  },
  bug: {
    title: 'Bắt Côn Trùng Dã Ngoại',
    skillLabel: 'Bắt côn trùng',
    actionLabel: '🦋 Vung Vợt [Space]',
    iconImg: './assets/ui/minigames/buchongwang.png',
    hint: 'Quan sát côn trùng lướt qua lưới vợt và chụp trúng vùng tâm điểm!',
    accentColor: '#cfa3ff',
    fallbackItem: { itemId: '29006', name: 'Kim Giáp Trùng' },
  },
};

const TOTAL_ROUNDS = 3;
const ROUND_CENTERS = [0.5, 0.36, 0.64];

function rollDrops(
  session: GatheringSession,
  perfectHits: number,
  skillLevel: number,
  fallback: { itemId: string; name: string },
): Array<{ itemId: string; name: string; qty: number }> {
  const pool =
    session.possibleDrops.length > 0
      ? session.possibleDrops
      : [{ itemId: fallback.itemId, name: fallback.name, weight: 100, rarity: 1 }];

  let totalWeight = 0;
  for (const d of pool) totalWeight += Math.max(1, d.weight);

  const pickDrop = () => {
    let r = Math.random() * totalWeight;
    for (const d of pool) {
      r -= Math.max(1, d.weight);
      if (r <= 0) return d;
    }
    return pool[0];
  };

  const primary = pickDrop();
  const baseQty = 1 + Math.floor((perfectHits + skillLevel) / 3);
  const items: Array<{ itemId: string; name: string; qty: number }> = [
    { itemId: primary.itemId, name: primary.name, qty: baseQty },
  ];

  if (perfectHits >= 2 && pool.length > 1) {
    const bonus = pickDrop();
    const existing = items.find((i) => i.itemId === bonus.itemId);
    if (existing) existing.qty += 1;
    else items.push({ itemId: bonus.itemId, name: bonus.name, qty: 1 });
  }
  return items;
}

export function GatheringModal({
  resolveItem,
  session,
  skillLevel,
  stamina,
  onComplete,
  onClose,
}: GatheringModalProps) {
  const tool = {mine:'caikuang',chop:'famu',herb:'caiyao',fish:'cuidiao',bug:'zhuochong'}[session.kind];
  const meta = KIND_META[session.kind] ?? KIND_META.herb;
  const tier = Math.max(1, Math.min(5, session.tier || 1));
  const staminaCost = Math.max(3, 5 + Math.floor(tier / 2) - Math.floor(skillLevel / 3));

  const [round, setRound] = useState(0);
  const [perfectHits, setPerfectHits] = useState(0);
  const [progress, setProgress] = useState(0);
  const [tension, setTension] = useState(18);
  const [cursor, setCursor] = useState(0.15);
  const [roundLogs, setRoundLogs] = useState<string[]>([]);
  const [status, setStatus] = useState<string>(meta.hint);
  const [result, setResult] = useState<GatheringResult | null>(null);
  const [pulseEffect, setPulseEffect] = useState(false);

  const dirRef = useRef(1);
  const completedRef = useRef(false);

  const sweetCenter = ROUND_CENTERS[round % ROUND_CENTERS.length];
  const perfectRadius = useMemo(
    () => Math.min(0.16, 0.085 + skillLevel * 0.012 - (tier - 1) * 0.006),
    [skillLevel, tier],
  );
  const goodRadius = useMemo(
    () => Math.min(0.32, 0.21 + skillLevel * 0.02 - (tier - 1) * 0.01),
    [skillLevel, tier],
  );

  useEffect(() => {
    if (result) return;
    const speed = 0.024 + tier * 0.005 - Math.min(0.01, skillLevel * 0.0015);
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
  }, [result, tier, skillLevel]);

  const finalize = useCallback(
    (finalSuccess: boolean, finalPerfect: number) => {
      if (completedRef.current) return;
      completedRef.current = true;
      const items = finalSuccess
        ? rollDrops(session, finalPerfect, skillLevel, meta.fallbackItem)
        : [];
      const xpGained = finalSuccess
        ? 28 + finalPerfect * 14 + tier * 8
        : 12 + tier * 3;
      const out: GatheringResult = {
        success: finalSuccess,
        perfectHits: finalPerfect,
        items,
        xpGained,
        skillId: session.requiredSkillId,
        staminaCost,
      };
      setResult(out);
      onComplete(out);
    },
    [session, skillLevel, meta.fallbackItem, tier, staminaCost, onComplete],
  );

  const handleAction = useCallback(() => {
    if (result) return;
    if (stamina < staminaCost) {
      setStatus(`Không đủ Thể lực (cần ${staminaCost} TL)!`);
      return;
    }

    setPulseEffect(true);
    window.setTimeout(() => setPulseEffect(false), 180);

    const dist = Math.abs(cursor - sweetCenter);
    const isPerfect = dist <= perfectRadius;
    const isGood = !isPerfect && dist <= goodRadius;

    const nextPerfect = perfectHits + (isPerfect ? 1 : 0);
    const progGain = isPerfect ? 44 : isGood ? 34 : 0;
    const nextProgress = Math.min(100, progress + progGain);
    const nextTension = session.kind === 'fish'
      ? Math.max(0, Math.min(100, tension + (isPerfect ? -6 : isGood ? 10 : 32)))
      : tension;

    const qualityTag = isPerfect
      ? '✨ Tuyệt hảo!'
      : isGood
        ? '✓ Chuẩn xác!'
        : '△ Lệch nhịp';
    const nextRound = round + 1;

    setPerfectHits(nextPerfect);
    setProgress(nextProgress);
    setTension(nextTension);
    setRoundLogs((prev) => [...prev, `Nhịp ${nextRound}: ${qualityTag} (+${progGain}%)`]);

    if (session.kind === 'fish' && nextTension >= 100) {
      setStatus('Dây câu bị đứt vì quá căng! Vẫn tích lũy thêm kinh nghiệm Câu cá.');
      finalize(false, nextPerfect);
      return;
    }

    if (nextProgress >= 100 || nextRound >= TOTAL_ROUNDS) {
      const ok = nextProgress >= 45 || nextPerfect >= 1;
      setStatus(
        ok
          ? `Thu hoạch thành công tại ${session.nodeName}!`
          : `Thu hoạch thất bại — lệch nhịp liên tiếp, chưa nhận được vật phẩm nào, nhưng kỹ năng ${meta.skillLabel} vẫn tăng thêm kinh nghiệm!`,
      );
      finalize(ok, nextPerfect);
      return;
    }

    setRound(nextRound);
    setStatus(`${qualityTag} Tiếp tục nhịp ${nextRound + 1}/${TOTAL_ROUNDS}!`);
  }, [
    result,
    stamina,
    staminaCost,
    cursor,
    sweetCenter,
    perfectRadius,
    goodRadius,
    perfectHits,
    progress,
    tension,
    round,
    session.kind,
    session.nodeName,
    meta.skillLabel,
    finalize,
  ]);

  const keyStateRef = useRef({ handleAction, onClose, result });
  keyStateRef.current = { handleAction, onClose, result };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const { handleAction: act, onClose: close, result: res } = keyStateRef.current;
      if (e.code === 'Space') {
        e.preventDefault();
        if (res) close();
        else act();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        close();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div data-guide="Gathering" className="modal-backdrop" onClick={onClose}>
      <div className="r-panel-card r-compact-modal" style={{ maxWidth: 560 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: 8,
                background: 'rgba(24, 18, 12, 0.72)',
                border: `1px solid ${meta.accentColor}`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                transform: pulseEffect ? 'scale(1.12) rotate(-8deg)' : 'scale(1)',
                transition: 'transform 0.14s ease',
              }}
            >
              <img src={`./assets/ui/menu/${tool}.png`} alt={meta.skillLabel} style={{ width: 32, height: 32, objectFit: 'contain' }} />
            </div>
            <div>
              <h2>{meta.title} · {session.nodeName}</h2>
              <p className="modal-sub">
                {meta.skillLabel} Lv.{skillLevel} · Cấp điểm: Lv.{tier} · Thể lực: {stamina} (-{staminaCost} TL)
              </p>
            </div>
          </div>
          <button type="button" className="btn btn-icon" onClick={onClose} aria-label="Đóng">×</button>
        </div>

        <div className="harvest-stage">
          <aside>
            <h3>Tài nguyên</h3>
            <div className="harvest-slots">
              {(session.possibleDrops.length ? session.possibleDrops : [meta.fallbackItem]).map((d,i) => {
                const item = resolveItem(d.itemId);
                return <span key={i} title={d.name}>{item?.image ? <img src={item.image} alt={d.name}/> : d.name}</span>;
              })}
            </div>
          </aside>
          <div className="harvest-tool">
            <img src={`./assets/ui/menu/${tool}.png`} alt={meta.skillLabel}/>
            <strong>{meta.skillLabel}</strong>
            <small>{meta.hint}</small>
          </div>
          <aside>
            <h3>Thu hoạch</h3>
            <div className="harvest-slots">
              {Array.from({length:8},(_,i) => {
                const drop = result?.items[i];
                const image = drop && resolveItem(drop.itemId)?.image;
                return <span key={i} title={drop?.name}>{drop && <>{image ? <img src={image} alt={drop.name}/> : drop.name}<b>×{drop.qty}</b></>}</span>;
              })}
            </div>
          </aside>
        </div>
        <div className="r-box" style={{ marginBottom: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <span className="pill">Nhịp: {Math.min(round + 1, TOTAL_ROUNDS)}/{TOTAL_ROUNDS}</span>
            <span className="pill">Tuyệt hảo: {perfectHits}</span>
            <span className="pill" style={{ color: meta.accentColor }}>Tiến độ: {progress}%</span>
          </div>

          {/* Authentic progress bar with miningprogressbg / miningprogress */}
          <div
            style={{
              position: 'relative',
              width: '100%',
              height: 22,
              marginBottom: 12,
              borderRadius: 4,
              overflow: 'hidden',
              backgroundImage: 'url(./assets/ui/minigames/miningprogressbg.png)',
              backgroundSize: '100% 100%',
              border: '1px solid #7d623b',
            }}
          >
            <div
              style={{
                width: `${progress}%`,
                height: '100%',
                backgroundImage: 'url(./assets/ui/minigames/miningprogress.png)',
                backgroundSize: 'cover',
                transition: 'width 0.18s ease',
              }}
            />
          </div>

          {session.kind === 'fish' && (
            <div style={{ marginBottom: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
                <span>Độ căng dây câu</span>
                <span style={{ color: tension >= 75 ? '#ff7a6b' : '#9fe3b0' }}>{tension}%</span>
              </div>
              <div className="favor-bar">
                <div
                  className="favor-fill"
                  style={{
                    width: `${tension}%`,
                    background: tension >= 75 ? '#e25c4f' : '#66b9eb',
                  }}
                />
              </div>
            </div>
          )}

          {/* Interactive Sweet-Spot Timing Gauge */}
          <div
            onClick={() => !result && handleAction()}
            role="button"
            tabIndex={0}
            aria-label="Thanh canh nhịp thu thập"
            style={{
              position: 'relative',
              height: 44,
              borderRadius: 6,
              background: 'linear-gradient(180deg, #211a13, #140f0a)',
              border: '1px solid #9c7a49',
              cursor: result ? 'default' : 'pointer',
              overflow: 'hidden',
              marginBottom: 12,
            }}
          >
            <div
              style={{
                position: 'absolute',
                left: `${Math.max(0, (sweetCenter - goodRadius) * 100)}%`,
                width: `${Math.min(100, goodRadius * 2 * 100)}%`,
                top: 0,
                bottom: 0,
                background: 'rgba(102, 189, 114, 0.3)',
              }}
            />
            <div
              style={{
                position: 'absolute',
                left: `${Math.max(0, (sweetCenter - perfectRadius) * 100)}%`,
                width: `${Math.min(100, perfectRadius * 2 * 100)}%`,
                top: 0,
                bottom: 0,
                background: 'rgba(246, 208, 96, 0.56)',
                borderLeft: '1px solid #ffe48f',
                borderRight: '1px solid #ffe48f',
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
                boxShadow: '0 0 10px #ffd86b',
              }}
            />
          </div>

          <p hidden={status === meta.hint} style={{ fontSize: 13, color: '#f3dfb9', marginBottom: 8 }}>{status}</p>

          {roundLogs.length > 0 && (
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {roundLogs.map((log, i) => (
                <span key={i} className="r-tag">{log}</span>
              ))}
            </div>
          )}
        </div>

        {result && (
          <div className="r-box" style={{ marginBottom: 12, borderColor: result.success ? '#75cf8d' : '#c98a5b' }}>
            <h3 style={{ marginBottom: 6 }}>
              {result.success ? '🎉 Kết Quả Thu Hoạch' : '❌ Thu Hoạch Thất Bại'}
            </h3>
            {!result.success && (
              <p className="r-muted" style={{ fontSize: 12.5, marginBottom: 8 }}>
                Chưa thu hoạch được vật phẩm nào trong lượt này — hãy canh chuẩn vùng vàng ở lần thử sau!
              </p>
            )}
            <div className="orig-bonus-pills">
              {result.items.map((it) => (
                <span key={it.itemId} className="pill">🎁 {it.name} ×{it.qty}</span>
              ))}
              <span className="pill">✦ +{result.xpGained} EXP {meta.skillLabel}</span>
              <span className="pill">⚡ -{result.staminaCost} Thể lực</span>
            </div>
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button type="button" className="btn" onClick={onClose}>
            {result ? 'Đóng' : 'Hủy bỏ'}
          </button>
          {!result ? (
            <button
              type="button"
              className="btn btn-accent"
              disabled={stamina < staminaCost}
              onClick={handleAction}
            >
              {meta.actionLabel}
            </button>
          ) : (
            <button type="button" className="btn btn-accent" onClick={onClose}>
              ✓ Nhận &amp; Hoàn tất [Space]
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
