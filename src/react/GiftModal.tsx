import { useMemo } from 'react';
import { computeGiftFavorGain, getNpcPreferences } from '../core/npcGifts';
import type { InventoryEntry, ItemDef } from '../core/playerState';
import { getPortraitUrl } from '../core/portraitResolver';
import type { NpcDef } from '../types';

interface GiftModalProps {
  npc: NpcDef;
  favor: number;
  rankLabel: string;
  rankColor: string;
  inventory: InventoryEntry[];
  resolveItem: (id: string) => ItemDef | undefined;
  onGiveItem: (npc: NpcDef, item: ItemDef, favorGain: number, affinity: 'love' | 'like' | 'normal') => void;
  onClose: () => void;
}

export function GiftModal({
  npc,
  favor,
  rankLabel,
  rankColor,
  inventory,
  resolveItem,
  onGiveItem,
  onClose,
}: GiftModalProps) {
  const prefs = useMemo(() => getNpcPreferences(npc), [npc]);

  const giftable = useMemo(() => {
    const out: Array<{ entry: InventoryEntry; item: ItemDef; affinity: 'love' | 'like' | 'normal'; gain: number }> = [];
    for (const entry of inventory) {
      if (entry.qty <= 0) continue;
      const item = resolveItem(entry.itemId);
      if (!item) continue;
      const affinity = prefs.check(item);
      const gain = computeGiftFavorGain(item, affinity);
      out.push({ entry, item, affinity, gain });
    }
    const order = { love: 0, like: 1, normal: 2 };
    out.sort((a, b) => order[a.affinity] - order[b.affinity] || b.gain - a.gain);
    return out;
  }, [inventory, resolveItem, prefs]);

  const pct = Math.round(((favor + 100) / 200) * 100);

  return (
    <div data-guide="Gift" className="modal-backdrop" onClick={onClose}>
      <div className="r-panel-card r-compact-modal" style={{ maxWidth: 680 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <img
              src={getPortraitUrl(npc.portraitId)}
              alt={npc.name}
              style={{ width: 58, height: 58, objectFit: 'cover', borderRadius: 6, border: '2px solid #b58d4e' }}
            />
            <div>
              <h2>🎁 Tặng Quà · {npc.name}</h2>
              <p className="modal-sub">
                Sở thích: <strong style={{ color: '#ffe088' }}>{prefs.tags.join(' · ')}</strong>
              </p>
            </div>
          </div>
          <button className="btn btn-icon" onClick={onClose} aria-label="Đóng">×</button>
        </div>

        <div className="r-box" style={{ marginBottom: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
            <span style={{ color: rankColor, fontWeight: 700 }}>{rankLabel}</span>
            <strong>{favor} / 100</strong>
          </div>
          <div className="favor-bar">
            <div className="favor-fill" style={{ width: `${pct}%`, background: rankColor }} />
          </div>
        </div>

        <div className="r-stack" style={{ maxHeight: 360, overflowY: 'auto' }}>
          {giftable.length === 0 ? (
            <p className="r-muted" style={{ padding: 14, textAlign: 'center' }}>
              Hành nang hiện chưa có vật phẩm để tặng — hãy thu thập (đào khoáng, hái thuốc, câu cá) hoặc mua thêm tại Thương quán!
            </p>
          ) : (
            giftable.map(({ entry, item, affinity, gain }) => (
              <div key={entry.itemId} className="r-row-card">
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  {item.image ? (
                    <img src={item.image} alt={item.name} style={{ width: 38, height: 38, objectFit: 'contain' }} />
                  ) : (
                    <span style={{ fontSize: 22 }}>{item.icon}</span>
                  )}
                  <div>
                    <strong>{item.name} <small className="r-muted">×{entry.qty}</small></strong>
                    <div style={{ fontSize: 12 }}>
                      <span
                        className="r-tag"
                        style={{
                          color: affinity === 'love' ? '#ffe078' : affinity === 'like' ? '#7de3a6' : '#c9baa0',
                          marginRight: 6,
                        }}
                      >
                        {affinity === 'love' ? `★ Yêu thích (+${gain})` : affinity === 'like' ? `♥ Thích (+${gain})` : `○ Bình thường (+${gain})`}
                      </span>
                      <span className="r-muted">{item.desc.slice(0, 62)}</span>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-sm btn-accent"
                  onClick={() => onGiveItem(npc, item, gain, affinity)}
                >
                  Tặng ×1
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
