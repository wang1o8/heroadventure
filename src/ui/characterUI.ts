import {getPortraitUrl} from '../core/portraitResolver';
import type { EquipSlot } from '../core/playerState';
import { PlayerState } from '../core/playerState';

const SLOT_LABELS: Record<EquipSlot, string> = {
  weapon: 'Vũ khí',
  armor: 'Giáp trụ',
  accessory: 'Trang sức',
};

export interface CharacterUICallbacks {
  stats:()=>ReturnType<PlayerState['getEffectiveStats']>;
  onToast: (msg: string) => void;
  onStatsChanged: () => void;
  onManualSave: () => void;
  onResetAll: () => void;
}

export class CharacterUI {
  private readonly overlay: HTMLElement;
  private readonly contentEl: HTMLElement;
  private activeTab: 'stats' | 'bag' | 'quests' = 'stats';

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
        this.render();
      });
    });

    document.getElementById('btn-save-game')?.addEventListener('click', () => {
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
    this.overlay.hidden = true;
  }

  toggle(tab?: 'stats' | 'bag' | 'quests'): void {
    if (this.isOpen) this.close();
    else this.open(tab);
  }

  render(): void {
    this.overlay.dataset.active=this.activeTab;
    this.overlay.querySelector('h2')!.textContent={stats:'Nhân vật và trang bị',bag:'Túi đồ',quests:'Nhiệm vụ'}[this.activeTab];
    this.overlay.querySelectorAll<HTMLButtonElement>('.char-tab').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === this.activeTab);
    });

    if (this.activeTab === 'stats') this.renderStats();
    else if (this.activeTab === 'bag') this.renderBag();
    else this.renderQuests();
  }

  private renderStats(): void {
    const eff = this.callbacks.stats();
    const expPct = Math.min(100, Math.round((this.player.exp / this.player.expToNext) * 100));

    this.contentEl.innerHTML = `
      <div class="char-grid">
        <div class="hero-sheet"><img alt=""><strong></strong><small></small></div>
        <div class="char-box">
          <h3>Thiếu Hiệp · Cấp ${this.player.level}</h3>
          <div class="exp-row">
            <span>EXP: ${this.player.exp} / ${this.player.expToNext}</span>
            <span class="silver-text">💰 ${this.player.silver} Bạc</span>
          </div>
          <div class="favor-bar" style="margin:6px 0 12px">
            <div class="favor-fill" style="width:${expPct}%;background:#f4cf76"></div>
          </div>
          <div class="stat-list">
            <div><span>Sinh lực tối đa (HP)</span><strong>${eff.maxHp}</strong></div>
            <div><span>Nội lực tối đa (MP)</span><strong>${eff.maxMp}</strong></div>
            <div><span>Công kích (ATK)</span><strong>${eff.atk}</strong></div>
            <div><span>Phòng ngự (DEF)</span><strong>${eff.def}</strong></div>
            <div><span>Tốc độ (SPD)</span><strong>${eff.spd}</strong></div>
          </div>
        </div>
        <div class="char-box">
          <h3>Trang bị hiện tại</h3>
          <div class="equip-list" id="char-equip-list"></div>
        </div>
      </div>
    `;

    const sheet=this.contentEl.querySelector('.hero-sheet')!;
    sheet.querySelector('img')!.src=getPortraitUrl(this.player.charId);
    sheet.querySelector('strong')!.textContent=this.player.name;
    sheet.querySelector('small')!.textContent=this.player.traitName;
    const eqEl = document.getElementById('char-equip-list')!;
    (['weapon', 'armor', 'accessory'] as EquipSlot[]).forEach((slot) => {
      const itemId = this.player.equipment[slot];
      const item = itemId ? this.player.getItem(itemId) : undefined;
      const row = document.createElement('div');
      row.className = `equip-row ${item ? `rar-${item.rarity}` : ''}`;
      if (item) {
        const bonusStr = Object.entries(item.bonus)
          .map(([k, v]) => `+${v} ${k.toUpperCase()}`)
          .join(' · ');
        row.innerHTML = `
          <div>
            <small class="slot-tag">${SLOT_LABELS[slot]}</small>
            <div><strong><img class="gear-icon" alt="" src="${item.image}"> ${item.name}</strong></div>
            <small class="bonus-text">${bonusStr}</small>
          </div>
          <button class="btn btn-sm">Tháo</button>
        `;
        row.querySelector('button')?.addEventListener('click', () => {
          this.player.unequipSlot(slot);
          this.callbacks.onStatsChanged();
          this.render();
        });
      } else {
        row.innerHTML = `<div><small class="slot-tag">${SLOT_LABELS[slot]}</small><div class="empty-slot">Trống</div></div>`;
      }
      eqEl.appendChild(row);
    });
  }

  private renderBag(): void {
    const wrap = document.createElement('div');
    wrap.className = 'bag-grid';

    if (this.player.inventory.length === 0) {
      wrap.innerHTML = '<p class="wm-empty">Túi đồ đang trống.</p>';
      this.contentEl.replaceChildren(wrap);
      return;
    }

    for (const entry of this.player.inventory) {
      const item = this.player.getItem(entry.itemId);
      if (!item) continue;
      const bonusStr = Object.entries(item.bonus)
        .map(([k, v]) => `+${v} ${k.toUpperCase()}`)
        .join(' · ');

      const card = document.createElement('div');
      card.className = `bag-card rar-${item.rarity}`;
      card.innerHTML = `
        <div class="bag-head">
          <span class="bag-icon"><img class="gear-icon" alt="" src="${item.image}"></span>
          <span class="bag-qty">×${entry.qty}</span>
        </div>
        <strong>${item.name}</strong>
        <p class="bag-desc">${item.desc}</p>
        <small class="bonus-text">${bonusStr}</small>
        <button class="btn btn-sm btn-accent">${item.type === 'consumable' ? 'Sử dụng' : 'Trang bị'}</button>
      `;
      card.querySelector('button')?.addEventListener('click', () => {
        if (item.type === 'consumable') {
          this.player.useConsumable(item.id);
          this.callbacks.onToast(`Đã dùng ${item.name} (${bonusStr})`);
        } else {
          this.player.equipItem(item.id);
          this.callbacks.onToast(`Đã trang bị ${item.name}`);
        }
        this.callbacks.onStatsChanged();
        this.render();
      });
      wrap.appendChild(card);
    }

    this.contentEl.replaceChildren(wrap);
  }

  private renderQuests(): void {
    const wrap = document.createElement('div');
    wrap.className = 'quest-list';

    for (const q of this.player.getAllQuests()) {
      const claimed = this.player.claimedQuests.has(q.id);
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
