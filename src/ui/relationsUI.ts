import { getPortraitUrl } from '../core/portraitResolver';
import { RelationStore } from '../core/relations';
import type { NpcDef } from '../types';
import { NpcCalendar, quarterLabel, slotAt } from '../world/npcCalendar';

export interface RelationsCallbacks {
  onVisitNpc: (npc: NpcDef) => void;
  onGiftNpc: (npc: NpcDef) => void;
  onToggleParty: (npc: NpcDef) => void;
  onBondNpc?: (npc: NpcDef) => void;
  onRestoreRelation?: (npc: NpcDef) => void;
  onOpenBondsModal?: () => void;
}

interface RegionGroup {
  id: string;
  label: string;
  match: (npc: NpcDef, locName: string, party: Set<string>, met: boolean, hasCal: boolean) => boolean;
}

const REGION_GROUPS: RegionGroup[] = [
  { id: 'all', label: 'Tất cả giang hồ', match: () => true },
  { id: 'party', label: '★ Đồng đội hiện tại', match: (n, _, p) => p.has(n.id) },
  { id: 'met', label: 'Đã tương ngộ', match: (_n, _l, _p, met) => met },
  { id: 'calendar', label: 'Có lịch hoạt động', match: (_n, _l, _p, _m, hasCal) => hasCal },
  { id: 'village', label: 'Vô Danh Tiểu Thôn', match: (n, l) => /^110\d/.test(n.mapId) || l.includes('Vô Danh') || l.includes('Vô danh') },
  { id: 'daliang', label: 'Đại Lương Thành', match: (n, l) => /^202\d\d/.test(n.mapId) || l.includes('Đại Lương') },
  { id: 'linan', label: 'Lâm An Thành', match: (n, l) => /^203\d\d/.test(n.mapId) || l.includes('Lâm An') },
  { id: 'chuxiang', label: 'Sở Tương Thành', match: (n, l) => /^201\d\d/.test(n.mapId) || l.includes('Sở Tương') },
  { id: 'sects', label: 'Môn Phái & Thế Lực', match: (_n, l) => /Môn|Tự|Quán|Các|Bang|Cốc|Tông|Đảo|Trại|Phủ|Viện/.test(l) },
];

export class RelationsUI {
  private overlay = document.getElementById('relations-overlay')!;
  private list = document.getElementById('rel-list')!;
  private factionList = document.getElementById('rel-faction-list')!;
  private bannerEl = document.getElementById('rel-right-banner')!;
  private search = document.getElementById('rel-search') as HTMLInputElement;
  private calendar!: NpcCalendar;
  private quarter!: () => number;
  private party!: () => Set<string>;
  private activeGroup = 'all';
  private roster: NpcDef[] = [];

  constructor(
    private relations: RelationStore,
    private callbacks: RelationsCallbacks,
  ) {
    document.getElementById('rel-close')!.onclick = () => this.close();
    this.overlay.onclick = (e) => {
      if (e.target === this.overlay) this.close();
    };
    this.search.oninput = () => this.render();
    this.search.onkeydown = (e) => {
      if (e.key === 'Escape') this.close();
    };
  }

  setCalendar(c: NpcCalendar, q: () => number, party: () => Set<string>) {
    this.calendar = c;
    this.quarter = q;
    this.party = party;
  }

  get isOpen() {
    return !this.overlay.hidden;
  }

  open(npcs: NpcDef[]) {
    this.roster = npcs;
    this.search.value = '';
    this.overlay.hidden = false;
    this.render();
  }

  close() {
    this.overlay.hidden = true;
  }

  toggle(npcs: NpcDef[]) {
    if (this.isOpen) this.close();
    else this.open(npcs);
  }

  private render() {
    const q = this.quarter();
    const party = this.party();
    const location = (id: string) => (Number(id) > 0 ? this.calendar.data.names[id] ?? id : 'Vắng mặt');
    const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/đ/g, 'd');
    const term = fold(this.search.value.trim());

    // Render left Faction / Region list (exact UIRelation/left)
    this.factionList.replaceChildren();
    for (const grp of REGION_GROUPS) {
      const cnt = this.roster.filter((n) =>
        grp.match(n, location(n.mapId), party, this.relations.hasMet(n.id), Boolean(n.uid && this.calendar.data.slots[n.uid])),
      ).length;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `orig-book-row ${this.activeGroup === grp.id ? 'active' : ''}`;
      btn.innerHTML = `<strong>${grp.label}</strong><small>${cnt} nhân vật</small>`;
      btn.onclick = () => {
        this.activeGroup = grp.id;
        this.render();
      };
      this.factionList.appendChild(btn);
    }

    const currentGrp = REGION_GROUPS.find((g) => g.id === this.activeGroup) ?? REGION_GROUPS[0];
    this.bannerEl.textContent = `${currentGrp.label} · Giờ ${quarterLabel(q)}`;

    const rows = this.roster
      .filter((n) => {
        const loc = location(n.mapId);
        const met = this.relations.hasMet(n.id);
        const hasCal = Boolean(n.uid && this.calendar.data.slots[n.uid]);
        if (!currentGrp.match(n, loc, party, met, hasCal)) return false;
        if (!term) return true;
        return fold([n.name, n.title, n.uid, n.mapId, loc].join(' ')).includes(term);
      })
      .sort(
        (a, b) =>
          Number(party.has(b.id)) - Number(party.has(a.id)) ||
          Number(this.relations.hasMet(b.id)) - Number(this.relations.hasMet(a.id)) ||
          this.relations.getFavor(b.id) - this.relations.getFavor(a.id),
      );

    document.getElementById('rel-count')!.textContent = `${rows.length} nhân vật`;
    this.list.replaceChildren();
    this.list.scrollTop = 0;

    if (!rows.length) {
      this.list.innerHTML = `
        <div class="orig-empty-state" style="grid-column:1/-1">
          <img src="./assets/ui/menu/Tip2.png" alt="">
          <p>Không tìm thấy nhân vật phù hợp trong thế lực này.</p>
        </div>
      `;
      return;
    }

    for (const n of rows.slice(0, 90)) {
      const card = document.createElement('article');
      card.className = 'rel-card';
      const inParty = party.has(n.id);
      const favor = this.relations.getFavor(n.id);
      const rank = this.relations.getRank(favor);
      card.innerHTML = `
        <img class="rel-avatar" loading="lazy" alt="">
        <div class="rel-info">
          <div class="rel-head"><strong></strong><span class="rel-rank"></span></div>
          <div class="rel-sub"></div>
          <div class="favor-bar"><div class="favor-fill"></div></div>
          <div class="rel-foot">
            <span class="rel-met"></span>
            <div class="rel-actions">
              <button class="btn btn-sm rel-gift" title="Tặng quà (-10 Bạc, +12 Hảo cảm)">Tặng quà</button>
              <button class="btn btn-sm rel-party"></button>
              ${this.relations.isHostile(n.id) ? '<button class="btn btn-sm rel-restore" title="Tẩy oán / Hòa giải">Hòa giải</button>' : favor >= 40 ? '<button class="btn btn-sm rel-bond" title="Kết duyên / Kết bái">Kết duyên</button>' : ''}
              <button class="btn btn-sm btn-accent rel-visit"></button>
            </div>
          </div>
        </div>
      `;
      card.querySelector<HTMLImageElement>('img')!.src = getPortraitUrl(n.portraitId);
      card.querySelector('strong')!.textContent = n.name;
      card.querySelector('.rel-rank')!.textContent = `${rank.label} · ${favor}`;
      card.querySelector('.rel-sub')!.textContent = inParty ? '★ Đang trong đội' : location(n.mapId);
      const fill = card.querySelector<HTMLElement>('.favor-fill')!;
      fill.style.background = rank.color;
      fill.style.width = `${(favor + 100) / 2}%`;
      card.querySelector('.rel-met')!.textContent = this.relations.hasMet(n.id) ? 'Đã gặp' : 'Chưa gặp';

      const giftBtn = card.querySelector<HTMLButtonElement>('.rel-gift')!;
      giftBtn.onclick = () => {
        this.callbacks.onGiftNpc(n);
        this.render();
      };

      const partyBtn = card.querySelector<HTMLButtonElement>('.rel-party')!;
      partyBtn.textContent = inParty ? 'Rời đội' : 'Mời đội';
      partyBtn.disabled = !inParty && favor < 25;
      partyBtn.title = !inParty && favor < 25 ? 'Cần Hảo cảm ≥ 25 để mời nhập đội' : '';
      partyBtn.onclick = () => {
        this.callbacks.onToggleParty(n);
        this.render();
      };

      const visitBtn = card.querySelector<HTMLButtonElement>('.rel-visit')!;
      visitBtn.disabled = Number(n.mapId) <= 0;
      visitBtn.textContent = visitBtn.disabled ? 'Vắng mặt' : 'Tìm gặp';
      visitBtn.onclick = () => {
        this.close();
        this.callbacks.onVisitNpc(n);
      };

      const restoreBtn = card.querySelector<HTMLButtonElement>('.rel-restore');
      if (restoreBtn) {
        restoreBtn.onclick = () => {
          this.callbacks.onRestoreRelation?.(n);
          this.render();
        };
      }
      const bondBtn = card.querySelector<HTMLButtonElement>('.rel-bond');
      if (bondBtn) {
        bondBtn.onclick = () => {
          this.close();
          this.callbacks.onBondNpc?.(n);
        };
      }

      const slots = n.uid ? this.calendar.data.slots[n.uid] : undefined;
      if (slots) {
        const details = document.createElement('details');
        details.open = this.activeGroup === 'calendar' || Boolean(term);
        details.innerHTML = '<summary>Lịch hoạt động</summary>';
        for (const s of slots) {
          const row = document.createElement('p');
          row.textContent = `${quarterLabel(s.start)} – ${quarterLabel(s.end)} · ${location(s.mapId)}`;
          if (s === slotAt(slots, q)) row.className = 'current-slot';
          details.append(row);
        }
        card.querySelector('.rel-info')!.append(details);
      }
      this.list.append(card);
    }
  }
}
