import { useState } from 'react';
import type { HeroProfileSystem, PetDef, PetRuntimeState } from '../core/heroAttributes';
import { RARITY_NAMES } from '../core/kungfuSystem';
import type { InventoryEntry, ItemDef } from '../core/playerState';
import { getPortraitUrl } from '../core/portraitResolver';

export interface PetManageModalProps {
  heroProfile: HeroProfileSystem;
  pets: PetDef[];
  inventory: InventoryEntry[];
  resolveItem: (id: string) => ItemDef | undefined;
  silver: number;
  onAdoptPet?: (pet: PetDef) => void;
  onToggleCombatPet: (petId: string | null) => void;
  onToggleMountPet: (petId: string | null) => void;
  onFeedPet: (petId: string, item: ItemDef) => void;
  onEquipPet: (petId: string, itemId: string | undefined) => void;
  onHealPet: (petId: string, mode: 'silver' | 'medicine', item?: ItemDef) => void;
  onClose: () => void;
}

export function UIPetsFeedPanel({
  pet,
  state,
  inventory,
  resolveItem,
  onFeed,
}: {
  pet: PetDef;
  state: PetRuntimeState;
  inventory: InventoryEntry[];
  resolveItem: (id: string) => ItemDef | undefined;
  onFeed: (item: ItemDef) => void;
}) {
  const foodItems = inventory
    .map((entry) => ({ entry, item: resolveItem(entry.itemId) }))
    .filter((x): x is { entry: InventoryEntry; item: ItemDef } => Boolean(x.item && x.entry.qty > 0))
    .filter(({ item }) => {
      if (item.isPoison) return false;
      if (item.type === 'consumable' || item.category === 'consumable') return true;
      const favMatch = pet.favFoods.some((f) => item.name.toLowerCase().includes(f.toLowerCase()));
      return favMatch || item.favTags?.some((t) => /lương thực|thịt|ngũ cốc|thảo dược|trà|rượu|thức ăn/i.test(t));
    });

  return (
    <section className="r-box">
      <h3>UIPetsFeedPanel · Cho {pet.name} Ăn</h3>
      <p className="r-muted" style={{ marginBottom: 8 }}>
        Độ no: <b>{state.hunger}/100</b> · Trung thành: <b>{state.loyalty}/100</b> · Cấp <b>{state.level}</b> ({state.exp}/{state.level * 100} EXP)
      </p>
      {pet.favFoods.length > 0 && (
        <p className="r-muted" style={{ fontSize: 12.5, marginBottom: 10 }}>
          Thức ăn ưa thích (nhận ×2 trung thành & EXP): <strong>{pet.favFoods.join(', ')}</strong>
        </p>
      )}
      {foodItems.length === 0 ? (
        <p className="r-muted">Không có lương thực / vật phẩm phù hợp trong hành nang.</p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 280, overflowY: 'auto' }}>
          {foodItems.map(({ entry, item }) => {
            const isFav = pet.favFoods.some((f) => item.name.toLowerCase().includes(f.toLowerCase()));
            return (
              <div key={item.id} className={`r-row-card ${isFav ? 'done' : ''}`} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 10px' }}>
                <div>
                  <strong>{isFav ? '★ ' : ''}{item.name}</strong> <small className="r-muted">×{entry.qty}</small>
                  {isFav && <span className="r-tag" style={{ marginLeft: 8 }}>Ưa thích</span>}
                </div>
                <button className="btn btn-sm btn-accent" onClick={() => onFeed(item)}>
                  Cho ăn
                </button>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

export function UIPetsEquipPanel({
  pet,
  state,
  inventory,
  resolveItem,
  onEquip,
}: {
  pet: PetDef;
  state: PetRuntimeState;
  inventory: InventoryEntry[];
  resolveItem: (id: string) => ItemDef | undefined;
  onEquip: (itemId: string | undefined) => void;
}) {
  const currentGear = state.equipId ? resolveItem(state.equipId) : undefined;
  const gearItems = inventory
    .map((entry) => ({ entry, item: resolveItem(entry.itemId) }))
    .filter((x): x is { entry: InventoryEntry; item: ItemDef } => Boolean(x.item && x.entry.qty > 0))
    .filter(({ item }) => Boolean(item.isPetGear || item.petSlot || item.fullCategory === 'pet_gear' || item.slot === 'accessory'));

  return (
    <section className="r-box">
      <h3>UIPetsEquipPanel · Trang Bị Thú Cưng</h3>
      <div className="r-row-card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 10px', marginBottom: 10 }}>
        <div>
          <small className="r-muted" style={{ display: 'block' }}>Trang bị hiện tại của {pet.name}</small>
          <strong>{currentGear ? currentGear.name : 'Chưa trang bị thú cụ'}</strong>
        </div>
        {currentGear && (
          <button className="btn btn-sm" onClick={() => onEquip(undefined)}>Tháo ra</button>
        )}
      </div>
      {gearItems.length === 0 ? (
        <p className="r-muted">Chưa có trang bị thú cưng hoặc phụ kiện tương thích trong hành nang.</p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 260, overflowY: 'auto' }}>
          {gearItems.map(({ entry, item }) => (
            <div key={item.id} className="r-row-card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 10px' }}>
              <div>
                <strong>{item.name}</strong> <small className="r-muted">×{entry.qty}</small>
                <small className="r-muted" style={{ display: 'block' }}>{item.desc}</small>
              </div>
              <button className="btn btn-sm btn-accent" onClick={() => onEquip(item.id)}>
                Trang bị
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export function UIPetsHealPanel({
  pet,
  state,
  inventory,
  resolveItem,
  silver,
  onHeal,
}: {
  pet: PetDef;
  state: PetRuntimeState;
  inventory: InventoryEntry[];
  resolveItem: (id: string) => ItemDef | undefined;
  silver: number;
  onHeal: (mode: 'silver' | 'medicine', item?: ItemDef) => void;
}) {
  const missing = Math.max(0, state.maxHp - state.hp);
  const silverCost = Math.max(20, Math.round(missing * 0.6));
  const medItems = inventory
    .map((entry) => ({ entry, item: resolveItem(entry.itemId) }))
    .filter((x): x is { entry: InventoryEntry; item: ItemDef } => Boolean(x.item && x.entry.qty > 0))
    .filter(({ item }) => !item.isPoison && (item.type === 'consumable' || item.category === 'consumable'));

  return (
    <section className="r-box">
      <h3>UIPetsHealPanel · Chữa Thương Thú Cưng</h3>
      <p className="r-muted" style={{ marginBottom: 10 }}>
        Sinh lực {pet.name}: <b>{state.hp} / {state.maxHp}</b>
      </p>
      <div className="r-row-card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 10px', marginBottom: 10 }}>
        <div>
          <strong>Chữa trị nhanh bằng Bạc (Thú y)</strong>
          <small className="r-muted" style={{ display: 'block' }}>
            {missing <= 0 ? 'Thú cưng đang sung sức đầy máu' : `Hồi phục toàn bộ +${missing} HP`}
          </small>
        </div>
        <button
          className="btn btn-sm btn-accent"
          disabled={missing <= 0 || silver < silverCost}
          onClick={() => onHeal('silver')}
        >
          Chữa trị ({silverCost} Bạc)
        </button>
      </div>
      <h4 style={{ margin: '8px 0 6px', color: '#f2d590' }}>Dùng Đan Dược Trong Túi</h4>
      {medItems.length === 0 ? (
        <p className="r-muted">Không có đan dược hồi phục trong hành nang.</p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 210, overflowY: 'auto' }}>
          {medItems.map(({ entry, item }) => (
            <div key={item.id} className="r-row-card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 10px' }}>
              <div>
                <strong>{item.name}</strong> <small className="r-muted">×{entry.qty}</small>
              </div>
              <button
                className="btn btn-sm"
                disabled={missing <= 0}
                onClick={() => onHeal('medicine', item)}
              >
                Dùng thuốc
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export function PetManageModal({
  heroProfile,
  pets,
  inventory,
  resolveItem,
  silver,
  onAdoptPet,
  onToggleCombatPet,
  onToggleMountPet,
  onFeedPet,
  onEquipPet,
  onHealPet,
  onClose,
}: PetManageModalProps) {
  const ownedList = pets.filter((p) => heroProfile.ownedPets.has(p.id));
  const [selectedPetId, setSelectedPetId] = useState<string>(
    () => heroProfile.activePetId ?? heroProfile.mountedPetId ?? ownedList[0]?.id ?? pets[0]?.id ?? '',
  );
  const [panelTab, setPanelTab] = useState<'feed' | 'equip' | 'heal' | 'adopt'>(
    ownedList.length > 0 ? 'feed' : 'adopt',
  );

  const selectedPet = pets.find((p) => p.id === selectedPetId) ?? ownedList[0] ?? pets[0];
  const isOwned = selectedPet ? heroProfile.ownedPets.has(selectedPet.id) : false;
  const petState = selectedPet && isOwned ? heroProfile.getPetState(selectedPet.id) : null;
  const isCombat = selectedPet ? heroProfile.activePetId === selectedPet.id : false;
  const isMounted = selectedPet ? heroProfile.mountedPetId === selectedPet.id : false;

  return (
    <div className="modal-backdrop orig-dlc-modal" onClick={onClose}>
      <div className="r-panel-card orig-menu-shell" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>Quản Lý Thú Cưng & Tọa Kỵ</h2>
            <p className="modal-sub">
              Đã thuần phục: {ownedList.length}/{pets.length} · Xuất chiến: {heroProfile.getActivePet()?.name ?? 'Chưa chọn'} · Tọa kỵ: {heroProfile.getMountedPet()?.name ?? 'Chưa cưỡi'}
            </p>
          </div>
          <div className="r-panel-head-right">
            <span className="pill">💰 {silver} Bạc</span>
            <button className="btn btn-icon" onClick={onClose} aria-label="Đóng">×</button>
          </div>
        </div>

        <div className="rel-tools">
          <button className={`btn ${panelTab === 'feed' ? 'active' : ''}`} disabled={!isOwned} onClick={() => setPanelTab('feed')}>
            🍖 Cho ăn (UIPetsFeedPanel)
          </button>
          <button className={`btn ${panelTab === 'equip' ? 'active' : ''}`} disabled={!isOwned} onClick={() => setPanelTab('equip')}>
            🛡 Trang bị (UIPetsEquipPanel)
          </button>
          <button className={`btn ${panelTab === 'heal' ? 'active' : ''}`} disabled={!isOwned} onClick={() => setPanelTab('heal')}>
            💊 Chữa thương (UIPetsHealPanel)
          </button>
          <button className={`btn ${panelTab === 'adopt' ? 'active' : ''}`} onClick={() => setPanelTab('adopt')}>
            🐾 Danh sách Linh Thú ({pets.length})
          </button>
        </div>

        {panelTab === 'adopt' ? (
          <div className="book-grid">
            {pets.map((pet) => {
              const owned = heroProfile.ownedPets.has(pet.id);
              const combatOn = heroProfile.activePetId === pet.id;
              const mountOn = heroProfile.mountedPetId === pet.id;
              return (
                <section key={pet.id} className={`r-box orig-pet-card ${combatOn || mountOn ? 'complete' : ''}`}>
                  <div className="orig-pet-head">
                    <img className="orig-pet-avatar" src={getPortraitUrl(pet.portraitId)} alt={pet.name} />
                    <div>
                      <div className="r-row-title">
                        <h3>{pet.name}</h3>
                        <span className={`r-tag rar-badge-${pet.rarity}`}>{RARITY_NAMES[pet.rarity]}</span>
                      </div>
                      <small className="bonus-text">+{pet.speedBonus}% Tốc chạy · +{pet.atkBonus} ATK · +{pet.hpBonus} HP</small>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
                    {!owned ? (
                      <button
                        className="btn btn-sm btn-accent"
                        disabled={!onAdoptPet || silver < pet.cost}
                        onClick={() => {
                          onAdoptPet?.(pet);
                          setSelectedPetId(pet.id);
                        }}
                      >
                        Thuần phục ({pet.cost} Bạc)
                      </button>
                    ) : (
                      <>
                        <button className={`btn btn-sm ${combatOn ? '' : 'btn-accent'}`} onClick={() => onToggleCombatPet(combatOn ? null : pet.id)}>
                          {combatOn ? 'Thu hồi xuất chiến' : '⚔ Xuất chiến'}
                        </button>
                        <button className={`btn btn-sm ${mountOn ? 'active' : ''}`} onClick={() => onToggleMountPet(mountOn ? null : pet.id)}>
                          {mountOn ? '✓ Đang cưỡi' : '🐎 Cưỡi thú'}
                        </button>
                        <button className="btn btn-sm" onClick={() => { setSelectedPetId(pet.id); setPanelTab('feed'); }}>
                          Chăm sóc
                        </button>
                      </>
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: '280px 1fr', gap: 12 }}>
            <aside className="r-box" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <h3>Linh Thú Sở Hữu ({ownedList.length})</h3>
              {ownedList.map((p) => {
                const st = heroProfile.getPetState(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    className={`orig-role-card ${selectedPet?.id === p.id ? 'active' : ''}`}
                    onClick={() => setSelectedPetId(p.id)}
                  >
                    <div className="orig-role-avatar">
                      <img src={getPortraitUrl(p.portraitId)} alt={p.name} />
                    </div>
                    <div className="orig-role-meta">
                      <div className="orig-role-head">
                        <strong>{p.name}</strong>
                        <small>Lv.{st.level}</small>
                      </div>
                      <small className="orig-role-sub">HP {st.hp}/{st.maxHp} · No {st.hunger}%</small>
                    </div>
                  </button>
                );
              })}

              {selectedPet && isOwned && petState && (
                <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <button
                    className={`btn btn-sm ${isCombat ? '' : 'btn-accent'}`}
                    onClick={() => onToggleCombatPet(isCombat ? null : selectedPet.id)}
                  >
                    {isCombat ? '✓ Đang Xuất Chiến (Bỏ chọn)' : '⚔ Đặt Làm Thú Xuất Chiến'}
                  </button>
                  <button
                    className={`btn btn-sm ${isMounted ? 'active' : ''}`}
                    onClick={() => onToggleMountPet(isMounted ? null : selectedPet.id)}
                  >
                    {isMounted ? `✓ Đang Cưỡi (+${selectedPet.speedBonus}% Tốc)` : `🐎 Cưỡi Tọa Kỵ (+${selectedPet.speedBonus}% Tốc)`}
                  </button>
                </div>
              )}
            </aside>

            <div>
              {selectedPet && isOwned && petState ? (
                <>
                  {panelTab === 'feed' && (
                    <UIPetsFeedPanel
                      pet={selectedPet}
                      state={petState}
                      inventory={inventory}
                      resolveItem={resolveItem}
                      onFeed={(item) => onFeedPet(selectedPet.id, item)}
                    />
                  )}
                  {panelTab === 'equip' && (
                    <UIPetsEquipPanel
                      pet={selectedPet}
                      state={petState}
                      inventory={inventory}
                      resolveItem={resolveItem}
                      onEquip={(itemId) => onEquipPet(selectedPet.id, itemId)}
                    />
                  )}
                  {panelTab === 'heal' && (
                    <UIPetsHealPanel
                      pet={selectedPet}
                      state={petState}
                      inventory={inventory}
                      resolveItem={resolveItem}
                      silver={silver}
                      onHeal={(mode, item) => onHealPet(selectedPet.id, mode, item)}
                    />
                  )}
                </>
              ) : (
                <div className="r-box">
                  <p className="r-muted">Chưa thuần phục thú cưng nào. Hãy sang tab Danh sách Linh Thú để thuần phục!</p>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
