import { useEffect, useRef, useState } from 'react';
import { RARITY_NAMES } from '../core/kungfuSystem';
import { getPortraitUrl } from '../core/portraitResolver';
import type { NpcInventoryEntry } from '../world/npcCalendar';

export interface StealTargetNpc {
  id: string;
  uid?: number;
  name: string;
  portraitId: string;
  silver: number;
  npcInventory: NpcInventoryEntry[];
}

export interface StealAttemptResult {
  success: boolean;
  item: NpcInventoryEntry | { isSilver: true; amount: number; name: string };
  timingBonus: number;
  finalChance: number;
  sliderPos: number;
}

export interface StealPanelUIProps {
  npc: StealTargetNpc;
  stealSkillLevel: number;
  isBehind: boolean;
  isStealth: boolean;
  perception?: number;
  sliderSpeed?: number; // StealSliderSpeed (% per sec)
  sweetSpotRange?: [number, number]; // StealSliderRange [min, max] in 0..100
  onAttemptSteal: (res: StealAttemptResult) => void;
  onClose: () => void;
}

export function computeStealSuccessRate(params: {
  stealSkillLevel: number;
  itemRarityTier: number;
  isBehind: boolean;
  isStealth: boolean;
  perception?: number;
  timingBonus?: number;
}): number {
  const base = 36 + params.stealSkillLevel * 12;
  const rarityPenalty = Math.max(0, params.itemRarityTier) * 11;
  const behindBonus = params.isBehind ? 22 : -14;
  const stealthBonus = params.isStealth ? 16 : -10;
  const perceptionPenalty = Math.round((params.perception ?? 0) * 0.25);
  const timing = params.timingBonus ?? 0;
  return Math.max(5, Math.min(96, base - rarityPenalty + behindBonus + stealthBonus - perceptionPenalty + timing));
}

export function StealModal({
  npc,
  stealSkillLevel,
  isBehind,
  isStealth,
  perception = 0,
  sliderSpeed = 125,
  sweetSpotRange = [38, 62],
  onAttemptSteal,
  onClose,
}: StealPanelUIProps) {
  const [selectedKey, setSelectedKey] = useState<string>(() =>
    npc.npcInventory[0] ? `item:${npc.npcInventory[0].itemId}` : 'silver',
  );
  const [sliderPos, setSliderPos] = useState(50);
  const [running, setRunning] = useState(true);
  const [lastResult, setLastResult] = useState<StealAttemptResult | null>(null);
  const dirRef = useRef(1);
  const posRef = useRef(50);

  useEffect(() => {
    if (!running) return;
    let lastTs = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      let next = posRef.current + dirRef.current * sliderSpeed * dt;
      if (next >= 100) {
        next = 100;
        dirRef.current = -1;
      } else if (next <= 0) {
        next = 0;
        dirRef.current = 1;
      }
      posRef.current = next;
      setSliderPos(next);
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [running, sliderSpeed]);

  const selectedItem = npc.npcInventory.find((i) => `item:${i.itemId}` === selectedKey);
  const selectedRarity = selectedItem?.rarityTier ?? 0;
  const baseChance = computeStealSuccessRate({
    stealSkillLevel,
    itemRarityTier: selectedRarity,
    isBehind,
    isStealth,
    perception,
  });

  const [spotMin, spotMax] = sweetSpotRange;
  const inSweetSpot = sliderPos >= spotMin && sliderPos <= spotMax;

  const handleTriggerSteal = () => {
    const curPos = posRef.current;
    const hitSweet = curPos >= spotMin && curPos <= spotMax;
    const distFromCenter = Math.abs(curPos - (spotMin + spotMax) / 2);
    const timingBonus = hitSweet ? Math.round(24 - distFromCenter * 0.5) : -12;
    const finalChance = computeStealSuccessRate({
      stealSkillLevel,
      itemRarityTier: selectedRarity,
      isBehind,
      isStealth,
      perception,
      timingBonus,
    });
    const success = Math.random() * 100 <= finalChance;
    const targetPayload = selectedItem
      ? selectedItem
      : { isSilver: true as const, amount: Math.max(15, Math.min(npc.silver || 50, 35 + stealSkillLevel * 20)), name: 'Túi Bạc' };

    const result: StealAttemptResult = {
      success,
      item: targetPayload,
      timingBonus,
      finalChance,
      sliderPos: Math.round(curPos),
    };
    setRunning(false);
    setLastResult(result);
    onAttemptSteal(result);
  };

  return (
    <div data-guide="Steal" className="modal-backdrop orig-dlc-modal" onClick={onClose}>
      <div className="r-panel-card orig-menu-shell" style={{ maxWidth: 760 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <img src={getPortraitUrl(npc.portraitId)} alt={npc.name} style={{ width: 48, height: 48, borderRadius: 6, objectFit: 'cover' }} />
            <div>
              <h2>StealPanelUI · Ám Thủ Móc Túi — {npc.name}</h2>
              <p className="modal-sub">
                Ám thủ Lv.{stealSkillLevel} · {isBehind ? '✓ Đang ở sau lưng (+22%)' : '⚠ Đứng trước mặt (-14%)'} · {isStealth ? '✓ Tiềm hành (+16%)' : 'Chưa tiềm hành'} · Cảnh giác: {Math.round(perception)}%
              </p>
            </div>
          </div>
          <button className="btn btn-icon" onClick={onClose} aria-label="Đóng">×</button>
        </div>

        <section className="r-box" style={{ marginBottom: 12 }}>
          <h3>Thanh Canh Thời Cơ (StealSlider)</h3>
          <div style={{ position: 'relative', height: 24, background: '#17110c', border: '1px solid #8a6e42', borderRadius: 4, overflow: 'hidden', marginBottom: 8 }}>
            <div
              style={{
                position: 'absolute',
                left: `${spotMin}%`,
                width: `${spotMax - spotMin}%`,
                top: 0,
                bottom: 0,
                background: 'rgba(104, 212, 134, 0.35)',
                borderLeft: '1px solid #6bd689',
                borderRight: '1px solid #6bd689',
              }}
            />
            <div
              style={{
                position: 'absolute',
                left: `calc(${sliderPos}% - 4px)`,
                top: 0,
                bottom: 0,
                width: 8,
                background: inSweetSpot ? '#84f5a2' : '#f2c768',
                boxShadow: '0 0 6px #000',
              }}
            />
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <small className="r-muted">
              Canh con trỏ vào vùng xanh ({spotMin}%..{spotMax}%) để tăng tỉ lệ thành công! Tỉ lệ gốc: <b>{baseChance}%</b>
            </small>
            <div style={{ display: 'flex', gap: 8 }}>
              {!running && (
                <button className="btn btn-sm" onClick={() => { setRunning(true); setLastResult(null); }}>
                  Thử lại
                </button>
              )}
              <button
                className="btn btn-sm btn-accent"
                disabled={!running && Boolean(lastResult)}
                onClick={handleTriggerSteal}
              >
                🖐 Ra tay móc túi!
              </button>
            </div>
          </div>
        </section>

        {lastResult && (
          <div className={`r-box ${lastResult.success ? 'complete' : ''}`} style={{ marginBottom: 12, padding: '8px 12px', borderColor: lastResult.success ? '#70cf8c' : '#e05a4f' }}>
            <strong>
              {lastResult.success
                ? `✓ Móc túi thành công 【${lastResult.item.name}】! (Canh thời cơ ${lastResult.timingBonus >= 0 ? '+' : ''}${lastResult.timingBonus}% → ${lastResult.finalChance}%)`
                : `❗ Bị phát hiện khi đang lấy 【${lastResult.item.name}】! (Tỉ lệ ${lastResult.finalChance}%)`}
            </strong>
          </div>
        )}

        <section className="r-box">
          <h3>Hành Nang Trên Người {npc.name} ({npc.npcInventory.length} vật phẩm)</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 280, overflowY: 'auto' }}>
            {npc.silver > 0 && (
              <div
                className={`r-row-card ${selectedKey === 'silver' ? 'done' : ''}`}
                style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '7px 10px', cursor: 'pointer' }}
                onClick={() => setSelectedKey('silver')}
              >
                <div>
                  <strong>💰 Ngân Lượng ({npc.silver} Bạc)</strong>
                  <small className="r-muted" style={{ display: 'block' }}>Móc một phần bạc mang theo trên người</small>
                </div>
                <span className="r-tag">
                  {computeStealSuccessRate({ stealSkillLevel, itemRarityTier: 0, isBehind, isStealth, perception })}%
                </span>
              </div>
            )}
            {npc.npcInventory.length === 0 ? (
              <p className="r-muted">Nhân vật này không mang theo vật phẩm giá trị nào khác.</p>
            ) : (
              npc.npcInventory.map((item) => {
                const key = `item:${item.itemId}`;
                const rate = computeStealSuccessRate({
                  stealSkillLevel,
                  itemRarityTier: item.rarityTier,
                  isBehind,
                  isStealth,
                  perception,
                });
                return (
                  <div
                    key={key}
                    className={`r-row-card ${selectedKey === key ? 'done' : ''}`}
                    style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '7px 10px', cursor: 'pointer' }}
                    onClick={() => setSelectedKey(key)}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      {item.image && <img src={item.image} alt="" style={{ width: 28, height: 28, objectFit: 'contain' }} />}
                      <div>
                        <strong>{item.name}</strong> <small className="r-muted">×{item.qty}</small>
                        <span className={`r-tag rar-badge-${item.rarityTier}`} style={{ marginLeft: 8 }}>
                          {RARITY_NAMES[item.rarityTier] ?? 'Đinh'}
                        </span>
                        {item.desc && <small className="r-muted" style={{ display: 'block' }}>{item.desc}</small>}
                      </div>
                    </div>
                    <span className="r-tag">{rate}%</span>
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

export const StealPanelUI = StealModal;
