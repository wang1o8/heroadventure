import { useEffect, useState } from 'react';
import { RARITY_NAMES } from '../core/kungfuSystem';
import type { InventoryEntry, ItemDef } from '../core/playerState';
import { getPortraitUrl } from '../core/portraitResolver';

export interface BuffDataEntry {
  uid: number;
  id: string;
  name: string;
  positive: boolean;
  rarity: number;
  tickType?: number;
  lifeTime?: number;
  desc: string;
  cont?: Array<{ k: string; v: number[] }>;
  clearTags?: string[];
}

export interface PoisonTargetInfo {
  id: string;
  name: string;
  portraitId?: string;
}

export interface PoisonSelectModalProps {
  target: PoisonTargetInfo;
  inventory: InventoryEntry[];
  resolveItem: (id: string) => ItemDef | undefined;
  poisonSkillLevel: number;
  isStealth: boolean;
  buffsByName?: Record<string, BuffDataEntry>;
  onApplyPoison: (payload: {
    item: ItemDef;
    dose: number;
    targetMode: 'npc' | 'food_water';
    buff: BuffDataEntry | null;
    potencyScale: number;
  }) => void;
  onClose: () => void;
}

let cachedBuffsByName: Record<string, BuffDataEntry> | null = null;

export function resolvePoisonBuff(
  item: ItemDef,
  buffsByName?: Record<string, BuffDataEntry> | null,
): BuffDataEntry | null {
  if (!buffsByName) return null;
  for (const effKey of item.consumeEffect ?? []) {
    if (buffsByName[effKey]) return buffsByName[effKey];
  }
  if (item.rawName && buffsByName[item.rawName]) return buffsByName[item.rawName];
  return null;
}

export function PoisonSelectModal({
  target,
  inventory,
  resolveItem,
  poisonSkillLevel,
  isStealth,
  buffsByName: externalBuffs,
  onApplyPoison,
  onClose,
}: PoisonSelectModalProps) {
  const [buffsByName, setBuffsByName] = useState<Record<string, BuffDataEntry> | null>(
    () => externalBuffs ?? cachedBuffsByName,
  );

  useEffect(() => {
    if (externalBuffs) {
      setBuffsByName(externalBuffs);
      return;
    }
    if (cachedBuffsByName) return;
    let alive = true;
    void fetch('./data/combat/buffs.json')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { byName?: Record<string, BuffDataEntry> } | null) => {
        if (!alive || !data?.byName) return;
        cachedBuffsByName = data.byName;
        setBuffsByName(data.byName);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [externalBuffs]);

  const poisonItems = inventory
    .map((entry) => ({ entry, item: resolveItem(entry.itemId) }))
    .filter((x): x is { entry: InventoryEntry; item: ItemDef } => Boolean(x.item && x.entry.qty > 0))
    .filter(({ item }) => Boolean(item.isPoison || item.fullCategory === 'poison'));

  const [selectedId, setSelectedId] = useState<string>(() => poisonItems[0]?.item.id ?? '');
  const [dose, setDose] = useState<number>(1);
  const [targetMode, setTargetMode] = useState<'npc' | 'food_water'>('npc');

  const selectedEntry = poisonItems.find((p) => p.item.id === selectedId) ?? poisonItems[0];
  const selectedBuff = selectedEntry ? resolvePoisonBuff(selectedEntry.item, buffsByName) : null;
  const maxDose = selectedEntry ? Math.min(3, selectedEntry.entry.qty) : 1;
  const safeDose = Math.max(1, Math.min(dose, maxDose));
  const potencyScale = Number(((1 + poisonSkillLevel * 0.2) * (1 + (safeDose - 1) * 0.45)).toFixed(2));

  return (
    <div data-guide="PoisonSelect" className="modal-backdrop orig-dlc-modal" onClick={onClose}>
      <div className="r-panel-card orig-menu-shell" style={{ maxWidth: 740 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {target.portraitId && (
              <img src={getPortraitUrl(target.portraitId)} alt={target.name} style={{ width: 46, height: 46, borderRadius: 6, objectFit: 'cover' }} />
            )}
            <div>
              <h2>Chọn Độc Dược Hạ Độc — {target.name}</h2>
              <p className="modal-sub">
                Hạ Độc Lv.{poisonSkillLevel} (Uy lực ×{potencyScale}) · {isStealth ? '✓ Đang Tiềm hành (giảm nguy cơ bị phát hiện)' : '⚠ Không Tiềm hành (sẽ giảm hảo cảm!)'}
              </p>
            </div>
          </div>
          <button className="btn btn-icon" onClick={onClose} aria-label="Đóng">×</button>
        </div>

        <div className="rel-tools" style={{ paddingTop: 0 }}>
          <button
            className={`btn btn-sm ${targetMode === 'npc' ? 'active' : ''}`}
            onClick={() => setTargetMode('npc')}
          >
            ☠ Hạ độc trực tiếp lên {target.name}
          </button>
          <button
            className={`btn btn-sm ${targetMode === 'food_water' ? 'active' : ''}`}
            onClick={() => setTargetMode('food_water')}
          >
            🍵 Bỏ độc vào cơm rượu / nguồn nước
          </button>
        </div>

        {poisonItems.length === 0 ? (
          <div className="r-box">
            <p className="r-muted">
              Trong hành nang hiện không có độc dược (ví dụ: Ngũ Độc Tán, Mông Hãn Dược, Hủ Cốt Tán, Đoạn Trường Tán...).
              Hãy mua hoặc điều chế độc dược trước khi hạ độc!
            </p>
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 310px', gap: 12 }}>
            <section className="r-box">
              <h3>Độc Dược Trong Hành Nang ({poisonItems.length})</h3>
              <div className="poison-tray">
                {poisonItems.map(({ entry, item }) => {
                  const rar = Math.max(0, Math.min(4, item.rarityTier ?? 0));
                  const b = resolvePoisonBuff(item, buffsByName);
                  return (
                    <div
                      key={item.id}
                  title={item.name + ' ×' + entry.qty}
                  role="button" tabIndex={0}
                  aria-pressed={selectedEntry?.item.id === item.id}
                  onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.currentTarget.click(); } }}
                      className={`r-row-card ${selectedEntry?.item.id === item.id ? 'done' : ''}`}
                      style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '7px 10px', cursor: 'pointer' }}
                      onClick={() => {
                        setSelectedId(item.id);
                        setDose(1);
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        {item.image && <img src={item.image} alt="" style={{ width: 30, height: 30, objectFit: 'contain' }} />}
                        <div>
                          <strong className={item.image ? "poison-label" : ""}>{item.name}</strong> <small className="r-muted">×{entry.qty}</small>
                          <span className={`r-tag rar-badge-${rar}`} style={{ marginLeft: 8 }}>{RARITY_NAMES[rar]}</span>
                          {b && <small className="r-muted" style={{ display: 'block' }}>{b.desc || b.name}</small>}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="r-box" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <h3>Chi Tiết Độc Tính (BuffData)</h3>
              {selectedEntry && (
                <>
                  <div>
                    <strong>{selectedEntry.item.name}</strong>
                    <p className="r-muted" style={{ fontSize: 12.5, marginTop: 4 }}>{selectedEntry.item.desc}</p>
                  </div>
                  <div className="r-row-card" style={{ padding: '8px 10px' }}>
                    <small className="r-muted" style={{ display: 'block' }}>Hiệu ứng áp dụng</small>
                    <strong>{selectedBuff?.name ?? (selectedEntry.item.consumeEffect?.[0] || 'Độc phát')}</strong>
                    <p style={{ fontSize: 12.5, margin: '4px 0 0' }}>
                      {selectedBuff?.desc || 'Gây suy yếu chỉ số & rút sinh lực đối phương.'}
                    </p>
                    {selectedBuff?.lifeTime && (
                      <small className="r-muted" style={{ display: 'block', marginTop: 4 }}>
                        Thời gian hiệu lực: {selectedBuff.lifeTime} lượt / hồi
                      </small>
                    )}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span>Liều lượng tiêu hao:</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <button className="btn btn-sm" disabled={safeDose <= 1} onClick={() => setDose((d) => Math.max(1, d - 1))}>-</button>
                      <b>{safeDose}</b>
                      <button className="btn btn-sm" disabled={safeDose >= maxDose} onClick={() => setDose((d) => Math.min(maxDose, d + 1))}>+</button>
                    </div>
                  </div>
                  <button
                    className="btn btn-accent"
                    style={{ marginTop: 'auto' }}
                    onClick={() =>
                      onApplyPoison({
                        item: selectedEntry.item,
                        dose: safeDose,
                        targetMode,
                        buff: selectedBuff,
                        potencyScale,
                      })
                    }
                  >
                    ☠ Hạ Độc ({safeDose} liều)
                  </button>
                </>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}

export const UISelectPoision = PoisonSelectModal;
