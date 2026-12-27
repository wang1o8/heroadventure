import { confirmAction } from '../ui/confirmAction';
import { useMemo, useState } from 'react';
import type { RecipeCategoryDef, RecipeItemDef } from '../core/gameCatalogs';
import { RARITY_NAMES } from '../core/kungfuSystem';
import type { LifeSkillSystem } from '../core/lifeSkills';
import type { EquipSlot, InventoryEntry, ItemDef } from '../core/playerState';
import { ForgeSystem, MAX_FORGE_LEVEL } from '../core/shopSystem';

interface ShopModalProps {
  items: ItemDef[];
  inventory: InventoryEntry[];
  resolveItem: (id: string) => ItemDef | undefined;
  recipes: RecipeCategoryDef[];
  lifeSkills: LifeSkillSystem;
  silver: number;
  forge: ForgeSystem;
  initialTab?: 'buy' | 'sell' | 'forge' | 'craft';
  onBuy: (item: ItemDef) => void;
  onSell: (itemId: string) => void;
  onForge: (slot: EquipSlot, cost: number) => void;
  onCraft: (recipe: RecipeItemDef, skillId: string) => void;
  onClose: () => void;
}

const SLOTS: Array<{ slot: EquipSlot; label: string; icon: string }> = [
  { slot: 'weapon', label: 'Vũ khí', icon: './assets/ui/menu/equ1.png' },
  { slot: 'armor', label: 'Giáp trụ', icon: './assets/ui/menu/equ2.png' },
  { slot: 'accessory', label: 'Trang sức', icon: './assets/ui/menu/equ3.png' },
];

const CRAFT_SKILL_TO_LIFE: Record<string, string> = {
  forge_weapon: 'ls_weapon',
  forge_armor: 'ls_armor',
  cooking: 'ls_cook',
  alchemy: 'ls_alchemy',
  tool_craft: 'ls_tool',
};

function fold(s: string) {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/đ/g, 'd');
}

export function ShopModal({
  items,
  inventory,
  resolveItem,
  recipes,
  lifeSkills,
  silver,
  forge,
  initialTab = 'buy',
  onBuy,
  onSell,
  onForge,
  onCraft,
  onClose,
}: ShopModalProps) {
  const [tab, setTab] = useState<'buy' | 'sell' | 'forge' | 'craft'>(initialTab);
  const [craftCatId, setCraftCatId] = useState(recipes[0]?.id ?? 'forge_weapon');
  const [query, setQuery] = useState('');

  const fb = forge.getTotalBonus();
  const needle = fold(query.trim());

  const activeCraftCat = recipes.find((c) => c.id === craftCatId) ?? recipes[0];
  const craftSkillKey = CRAFT_SKILL_TO_LIFE[activeCraftCat?.id ?? 'forge_weapon'] ?? 'ls_weapon';
  const curCraftLv = lifeSkills.getLevel(craftSkillKey);

  const visibleRecipes = useMemo(() => {
    if (!activeCraftCat) return [];
    const list = activeCraftCat.recipes;
    if (!needle) return list.slice(0, 48);
    return list.filter((r) => fold(`${r.name} ${r.desc}`).includes(needle)).slice(0, 48);
  }, [activeCraftCat, needle]);

  const visibleBuy = useMemo(() => {
    if (!needle) return items;
    return items.filter((it) => fold(`${it.name} ${it.desc}`).includes(needle));
  }, [items, needle]);

  return (
    <div data-mode={tab} className="modal-backdrop panel-shop" onClick={onClose}>
      <div className="r-panel-card orig-menu-shell" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>Thương Quán · Lò Rèn · Công Xưởng</h2>
            <p className="modal-sub">
              Cường hóa hiện tại: +{fb.atk} ATK · +{fb.def} DEF · +{fb.maxHp} HP · +{fb.maxMp} MP · +{fb.spd} SPD
            </p>
          </div>
          <div className="r-panel-head-right">
            <span className="pill">💰 {silver} Bạc</span>
            <button className="btn btn-icon" onClick={onClose} aria-label="Đóng">×</button>
          </div>
        </div>

        <div className="rel-tools">
          <button className={`btn ${tab === 'buy' ? 'active' : ''}`} onClick={() => setTab('buy')}>
            Mua vật phẩm ({items.length})
          </button>
          <button className={`btn ${tab === 'sell' ? 'active' : ''}`} onClick={() => setTab('sell')}>
            Bán đồ trong túi ({inventory.length})
          </button>
          <button className={`btn ${tab === 'forge' ? 'active' : ''}`} onClick={() => setTab('forge')}>
            Lò rèn cường hóa
          </button>
          <button className={`btn ${tab === 'craft' ? 'active' : ''}`} onClick={() => setTab('craft')}>
            Chế tạo ({recipes.reduce((s, c) => s + c.recipes.length, 0)} công thức)
          </button>
          {(tab === 'buy' || tab === 'craft') && (
            <input
              type="search"
              placeholder="Tìm vật phẩm / công thức..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          )}
        </div>

        {tab === 'buy' && (
          <div className="book-grid">
            {visibleBuy.map((item) => {
              const tier = Math.max(0, Math.min(4, item.rarityTier ?? 1));
              return (
                <section key={item.id} className={`r-box orig-hb-item rar-tier-${tier}`}>
                  <div className={`orig-item-frame rar-tier-${tier}`}>
                    {item.image && <img src={item.image} alt="" loading="lazy" />}
                  </div>
                  <div className="orig-hb-body">
                    <div className="r-row-title">
                      <h3>{item.name}</h3>
                      <span className={`r-tag rar-badge-${tier}`}>{RARITY_NAMES[tier]}</span>
                    </div>
                    <p>{item.desc}</p>
                    {Object.entries(item.bonus).some(([, v]) => Boolean(v)) && (
                      <small style={{ color: '#9ee8b2', display: 'block', marginBottom: 4 }}>
                        {Object.entries(item.bonus)
                          .filter(([, v]) => Boolean(v))
                          .map(([k, v]) => `+${v} ${k.toUpperCase()}`)
                          .join(' · ')}
                      </small>
                    )}
                    <div className="orig-shop-foot">
                      <small>{item.price} Bạc</small>
                      <button
                        className="btn btn-sm btn-accent"
                        disabled={silver < item.price}
                        onClick={() => onBuy(item)}
                      >
                        Mua ngay
                      </button>
                    </div>
                  </div>
                </section>
              );
            })}
          </div>
        )}

        {tab === 'sell' && (
          inventory.length === 0 ? (
            <div className="orig-empty-state">
              <img src="./assets/ui/menu/Tip2.png" alt="" />
              <p>Hành trang hiện đang trống, không có vật phẩm để bán.</p>
            </div>
          ) : (
            <div className="book-grid">
              {inventory.map((entry) => {
                const item = resolveItem(entry.itemId);
                if (!item) return null;
                const sellVal = Math.max(5, Math.round(item.price * 0.6));
                const tier = Math.max(0, Math.min(4, item.rarityTier ?? 0));
                return (
                  <section key={entry.itemId} className={`r-box orig-hb-item rar-tier-${tier}`}>
                    <div className={`orig-item-frame rar-tier-${tier}`}>
                      {item.image && <img src={item.image} alt="" />}
                    </div>
                    <div className="orig-hb-body">
                      <div className="r-row-title">
                        <h3>{item.name}</h3>
                        <span className="r-tag">×{entry.qty}</span>
                      </div>
                      <p>{item.desc}</p>
                    {Object.entries(item.bonus).some(([, v]) => Boolean(v)) && (
                      <small style={{ color: '#9ee8b2', display: 'block', marginBottom: 4 }}>
                        {Object.entries(item.bonus)
                          .filter(([, v]) => Boolean(v))
                          .map(([k, v]) => `+${v} ${k.toUpperCase()}`)
                          .join(' · ')}
                      </small>
                    )}
                      <div className="orig-shop-foot">
                        <small>Thu mua: +{sellVal} Bạc</small>
                        <button className="btn btn-sm" onClick={() => onSell(entry.itemId)}>
                          Bán 1 cái
                        </button>
                      </div>
                    </div>
                  </section>
                );
              })}
            </div>
          )
        )}

        {tab === 'forge' && (
          <div className="r-stack">
            {SLOTS.map(({ slot, label, icon }) => {
              const lv = forge.getLevel(slot);
              const cost = forge.getUpgradeCost(slot);
              const maxed = lv >= MAX_FORGE_LEVEL;
              return (
                <div key={slot} className="r-box orig-forge-row">
                  <div className="orig-forge-left">
                    <img src={icon} alt={label} className="orig-forge-slot-img" />
                    <div>
                      <h3>{label} · Cấp cường hóa +{lv} / +{MAX_FORGE_LEVEL}</h3>
                      <p className="r-muted" style={{ fontSize: 12.5 }}>
                        Rèn đúc vĩnh viễn ô {label.toLowerCase()} — tăng thẳng vào chỉ số chiến đấu.
                      </p>
                      <div className="favor-bar" style={{ marginTop: 6, maxWidth: 320 }}>
                        <div className="favor-fill" style={{ width: `${(lv / MAX_FORGE_LEVEL) * 100}%`, background: '#e8a24a' }} />
                      </div>
                    </div>
                  </div>
                  <button
                    className="btn btn-crimson"
                    disabled={maxed || silver < cost}
                    onClick={() => onForge(slot, cost)}
                  >
                    {maxed ? 'Đã tối đa' : `Rèn (+${lv + 1}) · ${cost} Bạc`}
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {tab === 'craft' && activeCraftCat && (
          <>
            <div className="orig-subtabs" style={{ marginBottom: 12 }}>
              {recipes.map((cat) => (
                <button
                  key={cat.id}
                  className={`btn btn-sm ${cat.id === activeCraftCat.id ? 'active' : ''}`}
                  onClick={() => setCraftCatId(cat.id)}
                >
                  {cat.label} ({cat.recipes.length})
                </button>
              ))}
              <span className="pill">Cấp {activeCraftCat.label}: Lv.{curCraftLv}</span>
            </div>

            <div className="book-grid">
              {visibleRecipes.map((rec) => {
                const locked = curCraftLv < rec.needLevel;
                const rar = Math.max(0, Math.min(4, rec.rarity));
                return (
                  <section key={rec.id} className={`r-box orig-hb-item rar-tier-${rar}`}>
                    <div className={`orig-item-frame rar-tier-${rar}`}>
                      {rec.image && <img src={rec.image} alt="" loading="lazy" />}
                    </div>
                    <div className="orig-hb-body">
                      <div className="r-row-title">
                        <h3>{rec.name}</h3>
                        <span className={`r-tag rar-badge-${rar}`}>{RARITY_NAMES[rar]}</span>
                      </div>
                      <p>{rec.desc}</p>
                      {rec.ingredients.length > 0 && (
                        <small style={{ color: '#c4b18e' }}>
                          Nguyên liệu: {rec.ingredients.map((g) => `${g.name} ×${g.qty}`).join(', ')}
                        </small>
                      )}
                      <div className="orig-shop-foot">
                        <small>Cần Lv.{rec.needLevel} · Phí {rec.costSilver} Bạc</small>
                        <button
                          className="btn btn-sm btn-accent"
                          disabled={locked || silver < rec.costSilver}
                          onClick={() => confirmAction(`Dùng nguyên liệu và ${rec.costSilver} bạc để chế tạo ${rec.name}?`, () => onCraft(rec, craftSkillKey))}
                        >
                          {locked ? `Cần Lv.${rec.needLevel}` : 'Chế tạo'}
                        </button>
                      </div>
                    </div>
                  </section>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
