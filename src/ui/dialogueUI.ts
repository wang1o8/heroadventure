import type { DialogueChoice, NpcDef } from '../types';
import { getPortraitUrl } from '../core/portraitResolver';
import { RelationStore } from '../core/relations';

export interface CarriageRouteOption {
  mapId: string;
  name: string;
  fare: number;
  hours: number;
  region: string;
  unlocked: boolean;
}

export type DialogueActionKind =
  | 'story'
  | 'trade'
  | 'barter'
  | 'gift'
  | 'consult'
  | 'spar'
  | 'attack'
  | 'pacify'
  | 'invite'
  | 'bonds'
  | 'faction'
  | 'auction'
  | 'gamble'
  | 'riddle'
  | 'competition'
  | 'pickpocket'
  | 'acupoint'
  | 'poison'
  | 'ambush';

export interface DialogueCallbacks {
  onFavorChanged: (npc: NpcDef, delta: number, nextTotal: number) => void;
  onAction: (npc: NpcDef, action: DialogueActionKind) => void;
  onFlag: (flag: string) => void;
  onClose: () => void;
  getNpcStoryCount?: (npc: NpcDef) => number;
  isMerchant?: (npc: NpcDef) => boolean;
  isCarriageDriver?: (npc: NpcDef) => boolean;
  canBarter?: (npc: NpcDef) => boolean;
  canBond?: (npc: NpcDef) => boolean;
  isFactionRep?: (npc: NpcDef) => boolean;
  isAuctionHost?: (npc: NpcDef) => boolean;
  isGambler?: (npc: NpcDef) => boolean;
  isRiddleHost?: (npc: NpcDef) => boolean;
  isCompetitionHost?: (npc: NpcDef) => boolean;
  isStealthActive?: () => boolean;
  getCarriageRoutes?: (npc: NpcDef) => CarriageRouteOption[];
  onCarriageTravel?: (route: CarriageRouteOption) => void;
}

export class DialogueUI {
  private readonly backdrop: HTMLElement;
  private readonly portrait: HTMLImageElement;
  private readonly nameEl: HTMLElement;
  private readonly titleEl: HTMLElement;
  private readonly rankEl: HTMLElement;
  private readonly favorFill: HTMLElement;
  private readonly favorText: HTMLElement;
  private readonly textEl: HTMLElement;
  private readonly choicesEl: HTMLElement;

  private activeNpc: NpcDef | null = null;
  private typewriterTimer = 0;
  private fullText = '';
  private typingDone = true;

  constructor(
    private readonly relations: RelationStore,
    private readonly callbacks: DialogueCallbacks,
  ) {
    this.backdrop = document.getElementById('dialogue-overlay')!;
    this.portrait = document.getElementById('dlg-portrait') as HTMLImageElement;
    this.nameEl = document.getElementById('dlg-name')!;
    this.titleEl = document.getElementById('dlg-title')!;
    this.rankEl = document.getElementById('dlg-rank')!;
    this.favorFill = document.getElementById('dlg-favor-fill')!;
    this.favorText = document.getElementById('dlg-favor-text')!;
    this.textEl = document.getElementById('dlg-text')!;
    this.choicesEl = document.getElementById('dlg-choices')!;

    this.textEl.addEventListener('click', () => this.finishTyping());
    document.getElementById('dlg-close')?.addEventListener('click', () => this.close());
  }

  quickAction(npc: NpcDef, action: 'pickpocket' | 'acupoint' | 'poison' | 'ambush'): void {
    if (!this.isOpen && !this.relations.isHostile(npc.id, npc.factionId, npc.initialFavor)) this.callbacks.onAction(npc, action);
  }

  get isOpen(): boolean {
    return !this.backdrop.hidden;
  }

  open(npc: NpcDef): void {
    this.activeNpc = npc;
    this.relations.markMet(npc.id);
    this.portrait.src = getPortraitUrl(npc.portraitId);
    this.nameEl.textContent = npc.name;
    const hostile = this.relations.isHostile(npc.id, npc.factionId, npc.initialFavor);
    const roleTag = hostile
      ? '⚔ Thù Địch'
      : this.callbacks.isCarriageDriver?.(npc)
        ? 'Xa Phu Dịch Trạm'
        : this.callbacks.isMerchant?.(npc)
          ? 'Thương Nhân'
          : npc.title;
    this.titleEl.textContent = npc.faction ? `${roleTag} · ${npc.faction}` : roleTag;
    this.updateFavorBar(npc);
    this.ensureActionBar(npc);
    this.backdrop.hidden = false;
    if (hostile) {
      this.choicesEl.replaceChildren();
      this.startTyping('Hừ! Ngươi còn dám vác mặt tới trước mặt ta sao?! Nộp 100 Bạc tạ lỗi hoặc đỡ chiêu!');
    } else if (this.callbacks.isStealthActive?.()) {
      this.choicesEl.replaceChildren();
      this.startTyping(`(Đang Tiềm hành tiếp cận ${npc.name} — chọn thao tác Ám hành bên dưới hoặc trò chuyện bình thường.)`);
      const talkBtn = document.createElement('button');
      talkBtn.className = 'dlg-choice';
      talkBtn.textContent = '💬 Lộ diện trò chuyện';
      talkBtn.addEventListener('click', () => this.showNode(npc.greetingNode));
      this.choicesEl.appendChild(talkBtn);
    } else {
      this.showNode(npc.greetingNode);
    }
  }

  private showCarriageMenu(npc: NpcDef): void {
    const routes = this.callbacks.getCarriageRoutes?.(npc) ?? [];
    this.startTyping('Thiếu hiệp muốn thuê xe ngựa đi nơi nào? Thuê xe ngựa không tốn Thể lực, chỉ trả tiền xe theo lộ trình.');
    this.choicesEl.replaceChildren();
    for (const r of routes) {
      const btn = document.createElement('button');
      btn.className = 'dlg-choice carriage-choice';
      const label = document.createElement('span');
      label.textContent = `🐎 ${r.name} (${r.region})`;
      btn.appendChild(label);
      const badge = document.createElement('small');
      badge.className = r.unlocked ? 'delta-pos' : 'delta-neg';
      badge.textContent = r.unlocked ? `${r.fare} Bạc · ${r.hours} canh giờ` : '🔒 Chưa mở lộ trình';
      btn.appendChild(badge);
      if (!r.unlocked) {
        btn.disabled = true;
      } else {
        btn.addEventListener('click', () => {
          this.close();
          this.callbacks.onCarriageTravel?.(r);
        });
      }
      this.choicesEl.appendChild(btn);
    }
    const back = document.createElement('button');
    back.className = 'dlg-choice';
    back.textContent = '← Quay lại trò chuyện';
    back.addEventListener('click', () => this.showNode(npc.greetingNode));
    this.choicesEl.appendChild(back);
  }

  private ensureActionBar(npc: NpcDef): void {
    let bar = document.getElementById('dlg-action-bar');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'dlg-action-bar';
      bar.style.display = 'flex';
      bar.style.flexWrap = 'wrap';
      bar.style.gap = '6px';
      bar.style.marginTop = '8px';
      this.choicesEl.parentElement?.appendChild(bar);
    }
    bar.replaceChildren();
    const orbit = document.createElement('div');
    orbit.className = 'npc-orbit';
    this.backdrop.querySelector('.npc-orbit')?.remove();
    this.backdrop.querySelector('.dlg-portrait-wrap')?.append(orbit);
    const radial = ['trade','gift','invite','consult','spar','barter','bonds'];
    const labels = ['Giao dịch','Tặng quà','Mời / Rời','Thỉnh giáo','Luận bàn','Trao đổi','Kết giao'];

    const hostile = this.relations.isHostile(npc.id, npc.factionId, npc.initialFavor);
    const stealth = Boolean(this.callbacks.isStealthActive?.());
    const storyCount = this.callbacks.getNpcStoryCount?.(npc) ?? 0;
    const isMerch = this.callbacks.isMerchant?.(npc) ?? false;
    const isCab = this.callbacks.isCarriageDriver?.(npc) ?? false;

    const addBtn = (id: DialogueActionKind, label: string, cls = 'btn btn-sm', closes = false) => {
      const b = document.createElement('button');
      b.className = cls;
      b.textContent = label;
      b.addEventListener('click', () => {
        if (closes) this.close();
        this.callbacks.onAction(npc, id);
        if (!closes) this.updateFavorBar(npc);
      });
      const index = radial.indexOf(id);
      if (index >= 0 && !stealth && !hostile) {
        b.title = label;
        b.textContent = labels[index];
        orbit.appendChild(b);
        Array.from(orbit.children).forEach((child,i) => {
          const angle = Math.PI * 2 * i / orbit.childElementCount;
          const style = (child as HTMLElement).style;
          style.left = (50 + 39 * Math.sin(angle)) + '%';
          style.top = (50 - 39 * Math.cos(angle)) + '%';
        });
      } else bar!.appendChild(b);
    };

    if (hostile) {
      addBtn('pacify', '🕊 Bồi thường hòa giải (100 Bạc)', 'btn btn-sm btn-accent', false);
      addBtn('attack', '🔥 Giao chiến ngay!', 'btn btn-sm btn-crimson', true);
      return;
    }

    if (stealth) {
      addBtn('pickpocket', '🖐 Móc túi (Ám thủ)', 'btn btn-sm btn-accent', true);
      addBtn('acupoint', '👆 Điểm huyệt', 'btn btn-sm btn-accent', true);
      addBtn('poison', '☠ Hạ độc', 'btn btn-sm', true);
      addBtn('ambush', '🗡 Đột kích (Đánh úp)', 'btn btn-sm btn-crimson', true);
    }

    if (storyCount > 0) {
      addBtn('story', `★ Sự kiện cốt truyện (${storyCount})`, 'btn btn-sm btn-accent', true);
    }

    if (isCab) {
      const b = document.createElement('button');
      b.className = 'btn btn-sm btn-accent';
      b.textContent = '🐎 Thuê Xe Ngựa';
      b.addEventListener('click', () => this.showCarriageMenu(npc));
      bar.appendChild(b);
    }

    if (isMerch) {
      addBtn('trade', '🛒 Giao dịch (Thương quán)', 'btn btn-sm btn-accent', true);
    }
    if (this.callbacks.canBarter?.(npc) ?? !npc.id.startsWith('resident_')) {
      addBtn('barter', '⚖ Đổi vật phẩm 1-1', 'btn btn-sm', true);
    }
    if (this.callbacks.isFactionRep?.(npc)) {
      addBtn('faction', '⛩ Môn Phái / Thế Lực', 'btn btn-sm btn-accent', true);
    }
    if (this.callbacks.isAuctionHost?.(npc)) {
      addBtn('auction', '🏛 Đấu Giá Hội', 'btn btn-sm btn-accent', true);
    }
    if (this.callbacks.isGambler?.(npc)) {
      addBtn('gamble', '🎲 Sòng Bạc Tài Xỉu', 'btn btn-sm btn-accent', true);
    }
    if (this.callbacks.isRiddleHost?.(npc)) {
      addBtn('riddle', '🏮 Đố Vui Hoa Đăng', 'btn btn-sm btn-accent', true);
    }
    if (this.callbacks.isCompetitionHost?.(npc)) {
      addBtn('competition', '🏆 Lôi Đài Tỷ Võ', 'btn btn-sm btn-accent', true);
    }

    addBtn('gift', '🎁 Tặng quà', 'btn btn-sm', true);
    addBtn('consult', '📜 Thỉnh giáo võ học', 'btn btn-sm', false);
    addBtn('spar', '⚔ Luận bàn', 'btn btn-sm', true);
    if (!npc.id.startsWith('resident_')) {
      addBtn('invite', '🤝 Mời/Rời đội', 'btn btn-sm', false);
    }
    if (this.callbacks.canBond?.(npc) ?? false) {
      addBtn('bonds', '💞 Kết Duyên / Kết Bái', 'btn btn-sm', true);
    }
    if (!stealth) {
      addBtn('pickpocket', '🖐 Móc túi', 'btn btn-sm', true);
      addBtn('poison', '☠ Hạ độc', 'btn btn-sm', true);
      addBtn('attack', '🔥 Tấn công', 'btn btn-sm btn-crimson', true);
    }
  }

  close(): void {
    window.clearInterval(this.typewriterTimer);
    this.backdrop.hidden = true;
    this.activeNpc = null;
    this.callbacks.onClose();
  }

  private updateFavorBar(npc: NpcDef): void {
    const favor = this.relations.getFavor(npc.id, npc.initialFavor);
    const rank = this.relations.getRank(favor);
    const pct = Math.round(((favor + 100) / 200) * 100);
    this.favorFill.style.width = `${pct}%`;
    this.favorFill.style.background = rank.color;
    this.favorText.textContent = `${favor} / 100`;
    this.rankEl.textContent = rank.label;
    this.rankEl.style.color = rank.color;
  }

  private showNode(nodeId: string): void {
    if (!this.activeNpc) return;
    const node = this.activeNpc.dialogues[nodeId];
    if (!node) {
      this.close();
      return;
    }
    this.renderChoices(node.choices);
    this.startTyping(node.text);
  }

  private startTyping(text: string): void {
    window.clearInterval(this.typewriterTimer);
    this.fullText = text;
    this.typingDone = false;
    this.textEl.textContent = '';

    let i = 0;
    this.typewriterTimer = window.setInterval(() => {
      i += 2;
      if (i >= this.fullText.length) {
        this.finishTyping();
      } else {
        this.textEl.textContent = this.fullText.slice(0, i);
      }
    }, 16);
  }

  private finishTyping(): void {
    if (this.typingDone) return;
    window.clearInterval(this.typewriterTimer);
    this.textEl.textContent = this.fullText;
    this.typingDone = true;
  }

  private renderChoices(choices: DialogueChoice[]): void {
    this.choicesEl.replaceChildren();
    if (!this.activeNpc) return;
    const npc = this.activeNpc;
    const favor = this.relations.getFavor(npc.id, npc.initialFavor);

    for (const c of choices) {
      const btn = document.createElement('button');
      btn.className = 'dlg-choice';
      const locked = c.minFavor !== undefined && favor < c.minFavor;

      const labelSpan = document.createElement('span');
      labelSpan.textContent = c.label;
      btn.appendChild(labelSpan);

      if (locked) {
        btn.disabled = true;
        btn.title = `Cần Hảo cảm ≥ ${c.minFavor}`;
      } else {
        btn.addEventListener('click', () => this.selectChoice(c));
      }

      this.choicesEl.appendChild(btn);
    }
  }

  private selectChoice(choice: DialogueChoice): void {
    if (!this.activeNpc) return;
    const npc = this.activeNpc;

    if (choice.favorDelta) {
      const next = this.relations.addFavor(npc.id, choice.favorDelta);
      this.updateFavorBar(npc);
      this.callbacks.onFavorChanged(npc, choice.favorDelta, next);
    }

    if (choice.setFlag) {
      this.relations.setFlag(choice.setFlag);
      this.callbacks.onFlag(choice.setFlag);
    }

    if (choice.next) {
      this.showNode(choice.next);
    } else {
      this.close();
    }
  }
}
