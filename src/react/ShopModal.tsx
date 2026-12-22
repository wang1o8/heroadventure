import type { EquipSlot, ItemDef } from '../core/playerState';
import { ForgeSystem, MAX_FORGE_LEVEL } from '../core/shopSystem';

interface ShopModalProps {
  items: ItemDef[];
  silver: number;
  forge: ForgeSystem;
  onBuy: (item: ItemDef) => void;
  onForge: (slot: EquipSlot, cost: number) => void;
  onClose: () => void;
}

const SLOTS: Array<{ slot: EquipSlot; label: string }> = [
  { slot: 'weapon', label: 'Vũ khí' },
  { slot: 'armor', label: 'Giáp trụ' },
  { slot: 'accessory', label: 'Trang sức' },
];

export function ShopModal({ items, silver, forge, onBuy, onForge, onClose }: ShopModalProps) {
  const fb = forge.getTotalBonus();

  return (
    <div className="modal-backdrop panel-shop" onClick={onClose}>
      <div className="r-panel-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>Thương Quán & Lò Rèn</h2>
            <p className="modal-sub">
              Cường hóa hiện tại: +{fb.atk} ATK · +{fb.def} DEF · +{fb.maxHp} HP · +{fb.maxMp} MP · +{fb.spd} SPD
            </p>
          </div>
          <div className="r-panel-head-right">
            <span className="pill">💰 {silver} Bạc</span>
            <button className="btn btn-icon" onClick={onClose}>×</button>
          </div>
        </div>

        <div className="r-two-col">
          <section className="r-box">
            <h3>Vật phẩm đang bày bán</h3>
            <div className="r-stack">
              {items.map((item) => (
                <div key={item.id} className={`r-row-card rar-${item.rarity}`}>
                  <div>
                    <strong><img className="gear-icon" alt="" src={item.image}/> {item.name}</strong>
                    <div className="r-muted" style={{ fontSize: 11.5 }}>{item.desc}</div>
                  </div>
                  <button
                    className="btn btn-sm btn-accent"
                    disabled={silver < item.price}
                    onClick={() => onBuy(item)}
                  >
                    Mua ({item.price})
                  </button>
                </div>
              ))}
            </div>
          </section>

          <section className="r-box">
            <h3>Lò Rèn Cường Hóa</h3>
            <div className="r-stack">
              {SLOTS.map(({ slot, label }) => {
                const lv = forge.getLevel(slot);
                const cost = forge.getUpgradeCost(slot);
                const maxed = lv >= MAX_FORGE_LEVEL;
                return (
                  <div key={slot} className="r-row-card">
                    <div>
                      <strong>{label} +{lv}</strong>
                      <div className="r-muted" style={{ fontSize: 11.5 }}>
                        Cường hóa vĩnh viễn ô {label.toLowerCase()} (tối đa +{MAX_FORGE_LEVEL}).
                      </div>
                    </div>
                    <button
                      className="btn btn-sm btn-crimson"
                      disabled={maxed || silver < cost}
                      onClick={() => onForge(slot, cost)}
                    >
                      {maxed ? 'Tối đa' : `Rèn (${cost})`}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
