import {
  ATTRIBUTE_LABELS,
  VIRTUE_LABELS,
  WEAPON_MASTERY_LABELS,
  type FiveAttributes,
  type HeroProfileSystem,
  type SixVirtues,
  type TraitDef,
  type WeaponMasteries,
} from '../core/heroAttributes';
import { RARITY_NAMES } from '../core/kungfuSystem';
import type { BagCategory, EquipSlot } from '../core/playerState';
import { PlayerState } from '../core/playerState';
import { confirmAction } from './confirmAction';
import { getPortraitUrl } from '../core/portraitResolver';
import type { PartyMemberSummary } from '../react/PartySidebar';

const SLOT_META: Array<{ slot: EquipSlot; label: string; frame: string }> = [
  { slot: 'weapon', label: 'Vũ khí', frame: './assets/ui/menu/equ1.png' },
  { slot: 'armor', label: 'Giáp trụ', frame: './assets/ui/menu/equ2.png' },
  { slot: 'accessory', label: 'Trang sức', frame: './assets/ui/menu/equ3.png' },
];

const BAG_TABS: Array<{ id: BagCategory; label: string }> = [
  { id: 'all', label: 'Tất cả' },
  { id: 'equipment', label: 'Trang bị' },
  { id: 'consumable', label: 'Tiêu hao phẩm' },
  { id: 'book', label: 'Bí tịch' },
  { id: 'material', label: 'Vật liệu' },
  { id: 'map', label: 'Địa đồ' },
  { id: 'other', label: 'Cái khác' },
];

export interface CharacterUICallbacks {
  manuals: import('../core/manualLearning').ManualActions;
  stats: () => ReturnType<PlayerState['getEffectiveStats']>;
  profile: HeroProfileSystem;
  getPartySummary: () => PartyMemberSummary[];
  getTraits: () => TraitDef[];
  onPlaySfx: (kind: 'click' | 'tab' | 'close' | 'equip' | 'consume') => void;
  onToast: (msg: string) => void;
  appraise: (itemId: string) => void;
  onStatsChanged: () => void;
  onManualSave: () => void;
  onResetAll: () => void;
  onOpenAppearance?: () => void;
  onOpenPets?: () => void;
}

export class CharacterUI {
  private readonly overlay: HTMLElement;
  private readonly contentEl: HTMLElement;
  private activeTab: 'stats' | 'bag' | 'quests' = 'stats';
  private bagCategory: BagCategory = 'all';
  private selectedBagItemId: string | null = null;

  constructor(
    private readonly player: PlayerState,
    private readonly callbacks: CharacterUICallbacks,
  ) {
    this.overlay = document.getElementById('char-overlay')!;
    this.contentEl = document.getElementById('char-content')!;

    document.getElementById('char-close')?.addEventListener('click', () => this.close());
    this.overlay.addEventListener('click', (e) => {
      if (e.target === this.overlay) this.close();
    });

    this.overlay.querySelectorAll<HTMLButtonElement>('.char-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeTab = btn.dataset.tab as 'stats' | 'bag' | 'quests';
        this.callbacks.onPlaySfx('tab');
        this.render();
      });
    });

    document.getElementById('btn-save-game')?.addEventListener('click', () => {
      this.callbacks.onPlaySfx('click');
      this.callbacks.onManualSave();
      this.callbacks.onToast('Đã lưu tiến trình vào trình duyệt!');
    });

    document.getElementById('btn-reset-save')?.addEventListener('click', () => {
      if (!window.confirm('Bạn có chắc muốn đặt lại toàn bộ dữ liệu nhân vật và hảo cảm?')) return;
      this.callbacks.onResetAll();
      this.render();
      this.callbacks.onToast('Đã đặt lại dữ liệu lưu.');
    });
  }

  get isOpen(): boolean {
    return !this.overlay.hidden;
  }

  open(tab?: 'stats' | 'bag' | 'quests'): void {
    if (tab) this.activeTab = tab;
    this.render();
    this.overlay.hidden = false;
  }

  close(): void {
    if (!this.overlay.hidden) this.callbacks.onPlaySfx('close');
    this.overlay.hidden = true;
  }

  toggle(tab?: 'stats' | 'bag' | 'quests'): void {
    if (this.isOpen) this.close();
    else this.open(tab);
  }

  render(): void {
    this.overlay.dataset.active = this.activeTab;
    this.overlay.querySelector('h2')!.textContent = {
      stats: 'Nhân Vật & Trang Bị',
      bag: 'Hành Nang Túi Đồ',
      quests: 'Nhiệm Vụ Giang Hồ',
    }[this.activeTab];
    this.overlay.querySelectorAll<HTMLButtonElement>('.char-tab').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === this.activeTab);
    });

    if (this.activeTab === 'stats') this.renderStats();
    else if (this.activeTab === 'bag') this.renderBag();
    else this.renderQuests();
  }

  private buildRoleSidebarHtml(): string {
    const members = this.callbacks.getPartySummary();
    const activePet = this.callbacks.profile.getActivePet();
    const cards = members
      .map(
        (m, idx) => `
      <div class="orig-role-card ${idx === 0 ? 'active' : ''}">
        <div class="orig-role-avatar"><img src="${getPortraitUrl(m.portraitId)}" alt=""></div>
        <div class="orig-role-meta">
          <div class="orig-role-head"><strong>${m.name}</strong><small>Lv.${m.level}</small></div>
          <div class="orig-role-bar hp"><span>HP ${m.hp}</span></div>
          <div class="orig-role-bar mp"><span>MP ${m.mp}</span></div>
        </div>
      </div>`,
      )
      .join('');

    const petHtml = activePet
      ? `<div class="orig-role-pet">
          <img src="${getPortraitUrl(activePet.portraitId)}" alt="">
          <div><small>Thú cưng xuất chiến</small><strong>${activePet.name}</strong></div>
        </div>`
      : '';

    return `
      <aside class="orig-role-sidebar">
        <div class="orig-role-title">Hiệp khách của ta</div>
        <div class="orig-role-list">
          ${cards}
          ${petHtml}
          ${Array.from({length: Math.max(0, 6 - members.length)}, () => `<div class="orig-role-empty">
            <img src="./assets/ui/menu/Tip3.png" alt="">
            <span>Vị trí trống</span>
          </div>`).join('')}
        </div>
      </aside>
    `;
  }

  private renderStats(): void {
    const eff = this.callbacks.stats();
    const profile = this.callbacks.profile;
    const expPct = Math.min(100, Math.round((this.player.exp / this.player.expToNext) * 100));
    const traits = this.callbacks.getTraits();
    const displayTraits = traits.filter((t) => t.playerUse).slice(0, 6);

    this.contentEl.innerHTML = `
      <div class="orig-tri-layout role-layout">
        ${this.buildRoleSidebarHtml()}

        <div class="char-box orig-role-center">
          <div class="orig-role-top">
            <div class="orig-hero-portrait-box">
              <img class="orig-hero-portrait" src="${getPortraitUrl(this.player.charId)}" alt="">
              <strong id="char-hero-name"></strong>
              <small id="char-hero-trait"></small>
              <span class="r-tag">Nội tính: ${profile.innerNature}</span>
              <button type="button" class="btn btn-sm" id="char-open-appearance" style="margin-top:6px;width:100%">🎭 Dịch dung</button>
              <button type="button" class="btn btn-sm btn-accent" id="char-open-pets" style="margin-top:4px;width:100%">🐾 Quản lý Thú Cưng</button>
            </div>

            <div class="orig-role-vitals">
              <div class="exp-row">
                <strong>Cấp ${this.player.level} · EXP ${this.player.exp}/${this.player.expToNext}</strong>
                <span class="silver-text">💰 ${this.player.silver} Bạc</span>
              </div>
              <div class="favor-bar" style="margin:6px 0 10px">
                <div class="favor-fill" style="width:${expPct}%;background:#f4cf76"></div>
              </div>
              <div class="orig-equip-slots" id="char-equip-list"></div>
              <div class="orig-combat-stats">
                <div><span>Sinh lực</span><strong>${eff.maxHp}</strong></div>
                <div><span>Nội lực</span><strong>${eff.maxMp}</strong></div>
                <div><span>Công kích</span><strong>${eff.atk}</strong></div>
                <div><span>Phòng ngự</span><strong>${eff.def}</strong></div>
                <div><span>Tập khí / SPD</span><strong>${eff.spd}</strong></div>
                <div><span>Bạo kích</span><strong>${8 + profile.attrs.luck}%</strong></div>
              </div>
            </div>
          </div>

          <div class="orig-wudui-box">
            <div class="orig-wudui-head">
              <h3>Ngũ Đại Thuộc Tính</h3>
              <span class="pill">Điểm tiềm năng: ${profile.freeAttrPoints}</span>
            </div>
            <div class="orig-wudui-grid" id="char-wudui-grid"></div>
          </div>
        </div>

        <aside class="orig-role-right">
          <div class="orig-right-banner">Phẩm Cách & Trạng Thái</div>
          <div class="orig-role-right-scroll">
            <div class="orig-section-block">
              <h4>Phẩm Cách Lục Duy (-100 → +100)</h4>
              <div class="orig-virtue-list">
                ${(Object.keys(VIRTUE_LABELS) as Array<keyof SixVirtues>)
                  .map((k) => {
                    const meta = VIRTUE_LABELS[k];
                    const val = profile.virtues[k];
                    const pct = Math.round(((val + 100) / 200) * 100);
                    return `
                      <div class="orig-virtue-row">
                        <div class="orig-virtue-head">
                          <span>${meta.label}</span>
                          <small title="${val >= 80 ? meta.posTrait : val <= -80 ? meta.negTrait : meta.label}">${val}</small>
                        </div>
                        <div class="favor-bar">
                          <div class="favor-fill" style="width:${pct}%;background:${val >= 0 ? '#6fc799' : '#e05a4f'}"></div>
                        </div>
                      </div>`;
                  })
                  .join('')}
              </div>
            </div>

            <div class="orig-section-block">
              <h4>Binh Khí Tinh Thông</h4>
              <div class="orig-mastery-grid">
                ${(Object.keys(WEAPON_MASTERY_LABELS) as Array<keyof WeaponMasteries>)
                  .map(
                    (k) => `<div class="orig-mastery-cell"><span>${WEAPON_MASTERY_LABELS[k]}</span><strong>${profile.weaponMasteries[k]}</strong></div>`,
                  )
                  .join('')}
              </div>
            </div>

            <div class="orig-section-block">
              <h4>Đặc Tính Thiên Phú</h4>
              <div class="orig-trait-pills">
                <span class="orig-trait-pill active" title="Thiên phú khởi tạo">${this.player.traitName || 'Kiếm Đạo Kỳ Tài'}</span>
                ${displayTraits
                  .map(
                    (t) => `<span class="orig-trait-pill" title="${t.desc.replace(/"/g, '&quot;')}">${t.name}</span>`,
                  )
                  .join('')}
              </div>
            </div>
          </div>
        </aside>
      </div>
    `;

    this.contentEl.querySelector('#char-hero-name')!.textContent = this.player.name;
    this.contentEl.querySelector('#char-hero-trait')!.textContent = this.player.traitName;
    this.contentEl.querySelector('#char-open-appearance')?.addEventListener('click', () => {
      this.close();
      this.callbacks.onOpenAppearance?.();
    });
    this.contentEl.querySelector('#char-open-pets')?.addEventListener('click', () => {
      this.close();
      this.callbacks.onOpenPets?.();
    });

    // Populate authentic 3 square equipment slots
    const eqEl = this.contentEl.querySelector('#char-equip-list')!;
    for (const { slot, label, frame } of SLOT_META) {
      const itemId = this.player.equipment[slot];
      const item = itemId ? this.player.getItem(itemId) : undefined;
      const tier = item ? Math.max(0, Math.min(4, item.rarityTier ?? 1)) : 0;
      const card = document.createElement('div');
      card.className = `orig-equip-slot ${item ? `filled rar-tier-${tier}` : ''}`;
      if (item) {
        const bonusStr = Object.entries(item.bonus)
          .map(([k, v]) => `+${v} ${k.toUpperCase()}`)
          .join(' · ');
        card.innerHTML = `
          <div class="orig-eq-thumb rar-tier-${tier}">
            <img src="${item.image || frame}" alt="${item.name}">
          </div>
          <div class="orig-eq-meta">
            <small>${label}</small>
            <strong>${item.name}</strong>
            <span class="bonus-text">${bonusStr}</span>
          </div>
          <button class="btn btn-sm">Tháo</button>
        `;
        card.querySelector('button')?.addEventListener('click', () => {
          this.player.unequipSlot(slot);
          this.callbacks.onPlaySfx('equip');
          this.callbacks.onStatsChanged();
          this.render();
        });
      } else {
        card.innerHTML = `
          <div class="orig-eq-thumb empty"><img src="${frame}" alt="${label}"></div>
          <div class="orig-eq-meta"><small>${label}</small><span class="empty-slot">Chưa trang bị</span></div>
        `;
      }
      eqEl.appendChild(card);
    }

    // Populate Ngũ duy with point allocation buttons (ZzPointEditGroup)
    const wdEl = this.contentEl.querySelector('#char-wudui-grid')!;
    for (const k of Object.keys(ATTRIBUTE_LABELS) as Array<keyof FiveAttributes>) {
      const meta = ATTRIBUTE_LABELS[k];
      const val = profile.attrs[k];
      const row = document.createElement('div');
      row.className = 'orig-wudui-row';
      row.title = meta.tip;
      row.innerHTML = `
        <span>${meta.label}</span>
        <strong>${val}</strong>
        <button class="btn btn-sm orig-attr-add" ${profile.freeAttrPoints <= 0 ? 'disabled' : ''}>+</button>
      `;
      row.querySelector('button')?.addEventListener('click', () => {
        if (profile.allocateAttr(k)) {
          this.callbacks.onPlaySfx('click');
          this.callbacks.onStatsChanged();
          this.callbacks.onToast(`Đã cộng +1 ${meta.label}!`);
          this.render();
        }
      });
      wdEl.appendChild(row);
    }
  }

  private gearFilter: EquipSlot | 'all' = 'all';

  private renderBag(): void {
    const profile = this.callbacks.profile;
    const filtered = this.player.inventory.filter((entry) => {
      if (this.bagCategory === 'all') return true;
      const item = this.player.getItem(entry.itemId);
      if (!item) return false;
      const cat = item.category ?? (item.type === 'equipment' ? 'equipment' : item.type === 'consumable' ? 'consumable' : 'other');
      return cat === this.bagCategory &&
        (cat !== 'equipment' || this.gearFilter === 'all' || item.slot === this.gearFilter);
    });

    if (!this.selectedBagItemId || !filtered.some((e) => e.itemId === this.selectedBagItemId)) {
      this.selectedBagItemId = filtered[0]?.itemId ?? null;
    }

    const selEntry = filtered.find((e) => e.itemId === this.selectedBagItemId);
    const selItem = selEntry ? this.player.getItem(selEntry.itemId) : undefined;

    this.contentEl.innerHTML = `
      <div class="orig-bag-shell">
        ${this.buildRoleSidebarHtml()}

        <div class="char-box orig-pack-main">
          <div class="orig-pack-topbar">
            <div class="orig-pack-tabs" id="bag-cat-tabs">
              ${BAG_TABS.map(
                (t) => `<button class="btn btn-sm ${this.bagCategory === t.id ? 'active' : ''}" data-cat="${t.id}">${t.label}</button>`,
              ).join('')}
            </div>
            <button class="btn btn-sm orig-sort-btn" id="bag-sort-btn" title="Sắp xếp túi đồ">
              <img src="./assets/ui/menu/button_bag8.png" alt=""> Sắp xếp
            </button>
          </div>

          ${this.bagCategory === 'equipment' ? `<div class="gear-filters">
            ${[{slot:'all',label:'Tất cả'}, ...SLOT_META].map(t =>
              `<button data-gear="${t.slot}" aria-pressed="${this.gearFilter === t.slot}">${t.label}</button>`).join('')}
          </div>` : ''}
          <div class="orig-pack-split">
            <div class="orig-pack-grid-wrap">
              <div class="orig-pack-grid" id="bag-slot-grid"></div>
            </div>

            <aside class="orig-pack-inspector" id="bag-inspector"></aside>
          </div>

          <div class="orig-pack-footer">
            <span>Thể lực: <b>${profile.stamina}/${profile.maxStamina}</b></span>
            <span>Tâm tình: <b>${profile.mood}/${profile.maxMood}</b></span>
            <span>Danh vọng: <b>${profile.fame}</b></span>
            <span>💰 Bạc: <b>${this.player.silver}</b></span>
            <span>Vật phẩm: <b>${this.player.inventory.length}</b> ô</span>
          </div>
        </div>
      </div>
    `;

    this.contentEl.querySelectorAll<HTMLButtonElement>('#bag-cat-tabs button').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.bagCategory = btn.dataset.cat as BagCategory;
        this.callbacks.onPlaySfx('tab');
        this.renderBag();
      });
    });

    this.contentEl.querySelectorAll<HTMLButtonElement>('[data-gear]').forEach(btn => {
      btn.onclick = () => {
        this.gearFilter = btn.dataset.gear as EquipSlot | 'all';
        this.renderBag();
      };
    });
    this.contentEl.querySelector('#bag-sort-btn')?.addEventListener('click', () => {
      this.player.sortInventory();
      this.callbacks.onPlaySfx('click');
      this.callbacks.onToast('Đã sắp xếp túi đồ theo phẩm chất!');
      this.renderBag();
    });

    const grid = this.contentEl.querySelector('#bag-slot-grid')!;
    if (filtered.length === 0) {
      grid.innerHTML = `
        <div class="orig-empty-state" style="grid-column:1/-1">
          <img src="./assets/ui/menu/Tip2.png" alt="">
          <p>Đại hiệp, mục này trong hành nang hiện chưa có vật phẩm!</p>
        </div>
      `;
    } else {
      for (const entry of filtered) {
        const item = this.player.getItem(entry.itemId);
        if (!item) continue;
        const tier = Math.max(0, Math.min(4, item.rarityTier ?? 1));
        const active = entry.itemId === this.selectedBagItemId;
        const slotBtn = document.createElement('button');
        slotBtn.type = 'button';
        slotBtn.className = `orig-pack-slot rar-tier-${tier} ${active ? 'selected' : ''}`;
        slotBtn.setAttribute('aria-label', `${item.name} × ${entry.qty}`);
        slotBtn.title = `${item.name} (×${entry.qty})`;
        slotBtn.innerHTML = `
          <div class="orig-item-frame rar-tier-${tier}">
            ${item.image ? `<img src="${item.image}" alt="${item.name}">` : `<span>${item.icon}</span>`}
            <span class="orig-slot-qty">×${entry.qty}</span>
          </div>
          <span class="orig-slot-name">${item.name}</span>
        `;
        slotBtn.addEventListener('click', () => {
          this.selectedBagItemId = entry.itemId;
          this.callbacks.onPlaySfx('click');
          this.renderBag();
        });
        grid.appendChild(slotBtn);
      }
    }

    for (let i = filtered.length; i < 96; i++) {
      const empty = document.createElement('span');
      empty.className = 'empty-pack-slot';
      empty.setAttribute('aria-hidden', 'true');
      grid.appendChild(empty);
    }
    const inspector = this.contentEl.querySelector('#bag-inspector')!;
    if (!selItem || !selEntry) {
      inspector.innerHTML = `
        <div class="orig-empty-state">
          <img src="./assets/ui/menu/Tip2.png" alt="">
          <p>Ái chà! Nghèo chỉ còn lại một thân chính khí — chọn một vật phẩm để xem chi tiết.</p>
        </div>
      `;
    } else {
      const tier = Math.max(0, Math.min(4, selItem.rarityTier ?? 1));
      const bonusStr = Object.entries(selItem.bonus)
        .filter(([, v]) => (v ?? 0) !== 0)
        .map(([k, v]) => `+${v} ${k.toUpperCase()}`)
        .join(' · ');
      const sellVal = Math.max(5, Math.round(selItem.price * 0.6));
      const manual = this.callbacks.manuals.inspect(selItem.id);
      const canAppraise = selItem.favTags?.some(t => ['Thư họa','Sách vở','Cổ vật','Trang sức','Thảo dược'].includes(t));
      const canUse = selItem.type === 'consumable' && selItem.useableInRoaming !== false && !selItem.isHiddenWeapon && !selItem.isPoison;
      const canEquip = selItem.type === 'equipment' && !!selItem.slot && !selItem.isPetGear;
      const heroEquipStats: Record<string, number> = {
        STR: profile.attrs.strength,
        CON: profile.attrs.constitution,
        DEX: profile.attrs.agility,
        INT: profile.attrs.intelligence,
        LUK: profile.attrs.luck,
        FIST: profile.weaponMasteries.fist,
        SWD: profile.weaponMasteries.sword,
        BLD: profile.weaponMasteries.blade,
        LW: profile.weaponMasteries.spear,
        SW: profile.weaponMasteries.short,
        'Nhạc khí': profile.weaponMasteries.music,
      };
      const equipCheck = canEquip ? this.player.canEquipItem(selItem.id, heroEquipStats) : { ok: false, missing: [] };

      inspector.innerHTML = `
        <div class="orig-insp-head">
          <div class="orig-item-frame large rar-tier-${tier}">
            ${selItem.image ? `<img src="${selItem.image}" alt="${selItem.name}">` : `<span>${selItem.icon}</span>`}
          </div>
          <div>
            <span class="r-tag rar-badge-${tier}">${RARITY_NAMES[tier]} cấp</span>
            <h3>${selItem.name}</h3>
            <small class="r-muted">Số lượng: ${selEntry.qty} · Giá trị: ${selItem.price} Bạc</small>
          </div>
        </div>
        <p class="orig-insp-desc">${selItem.desc}</p>
        ${bonusStr ? `<div class="orig-insp-bonus"><strong>Thuộc tính:</strong> <span class="bonus-text">${bonusStr}</span></div>` : ''}
        ${canEquip && !equipCheck.ok ? `<div class="orig-insp-bonus" style="color:#ff8a80"><strong>Yêu cầu chưa đạt:</strong> ${equipCheck.missing.join(' · ')}</div>` : ''}
        <div class="orig-insp-actions">
          ${canAppraise ? '<button class="btn" id="insp-appraise">Giám định</button>' : ''}
          ${manual ? `<button class="btn btn-accent" id="insp-learn" ${manual.ready ? '' : 'disabled'}>${manual.label}</button>` : ''}
      ${canUse ? `<button class="btn btn-accent" id="insp-use">Sử dụng</button>` : ''}
          ${canEquip ? `<button class="btn btn-accent" id="insp-equip" ${equipCheck.ok ? '' : 'disabled'}>Trang bị</button>` : ''}
          <button class="btn" id="insp-sell">Bán nhanh (+${sellVal} Bạc)</button>
        </div>
      `;

      inspector.querySelector('#insp-appraise')?.addEventListener('click', () => {
        this.close();
        this.callbacks.appraise(selItem.id);
      });
      inspector.querySelector('#insp-learn')?.addEventListener('click', () => {
      confirmAction(`Dùng một bí tịch để ${this.player.name} học ${manual?.skill.name}?`, () => {
        this.callbacks.manuals.learn(selItem.id);
        this.renderBag();
      });
    });
    inspector.querySelector('#insp-use')?.addEventListener('click', () => {
        if (this.player.useConsumable(selItem.id)) {
          this.callbacks.onPlaySfx('consume');
          this.callbacks.onToast(`Đã dùng ${selItem.name}${bonusStr ? ` (${bonusStr})` : ''}!`);
          this.callbacks.onStatsChanged();
          this.renderBag();
        }
      });

      inspector.querySelector('#insp-equip')?.addEventListener('click', () => confirmAction(
        `Trang bị ${selItem.name} cho ${this.player.name}?`, () => {
        if (this.player.equipItem(selItem.id, heroEquipStats)) {
          this.callbacks.onPlaySfx('equip');
          this.callbacks.onToast(`Đã trang bị ${selItem.name}!`);
          this.callbacks.onStatsChanged();
          this.renderBag();
        }
      }));

      inspector.querySelector('#insp-sell')?.addEventListener('click', () => {
        const res = this.player.sellItem(selItem.id);
        if (res.sold) {
          this.callbacks.onPlaySfx('click');
          this.callbacks.onToast(`Đã bán ${res.name} thu về +${res.gain} Bạc!`);
          this.callbacks.onStatsChanged();
          this.renderBag();
        }
      });
    }
  }

  private renderQuests(): void {
    const wrap = document.createElement('div');
    wrap.className = 'quest-list';

    for (const q of this.player.getAllQuests()) {
      const claimed = this.player.claimedQuests.has(q.id);
      if (!claimed && !this.player.isQuestAccepted(q.id)) continue;
      const ready = this.player.isQuestReady(q);
      const rewardItem = q.rewardItemId ? this.player.getItem(q.rewardItemId) : undefined;

      const card = document.createElement('div');
      card.className = `quest-card ${claimed ? 'claimed' : ready ? 'ready' : ''}`;
      card.innerHTML = `
        <div class="quest-info">
          <div class="quest-head">
            <strong>${q.title}</strong>
            <span class="quest-badge">${claimed ? 'Đã hoàn thành' : ready ? 'Có thể nhận thưởng' : 'Đang thực hiện'}</span>
          </div>
          <p>${q.desc}</p>
          <small class="quest-reward">Thưởng: +${q.rewardExp} EXP · +${q.rewardSilver} Bạc${rewardItem ? ` · ${rewardItem.name}` : ''}</small>
        </div>
        ${ready ? '<button class="btn btn-sm btn-accent">Nhận thưởng</button>' : ''}
      `;
      if (ready) {
        card.querySelector('button')?.addEventListener('click', () => {
          const res = this.player.claimQuest(q.id);
          if (res) {
            let msg = `Hoàn thành 【${q.title}】! +${res.exp} EXP, +${res.silver} Bạc`;
            if (res.itemName) msg += `, nhận ${res.itemName}`;
            if (res.levelsGained > 0) msg += ` · LÊN CẤP ${this.player.level}!`;
            this.callbacks.onToast(msg);
            this.callbacks.onStatsChanged();
            this.render();
          }
        });
      }
      wrap.appendChild(card);
    }

    this.contentEl.replaceChildren(wrap);
  }
}
