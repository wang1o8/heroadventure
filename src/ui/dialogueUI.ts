import type { DialogueChoice, NpcDef } from '../types';
import { getPortraitUrl } from '../core/portraitResolver';
import { RelationStore } from '../core/relations';

export interface DialogueCallbacks {
  onFavorChanged: (npc: NpcDef, delta: number, nextTotal: number) => void;
  onAction: (npc: NpcDef, action: 'gift' | 'consult' | 'spar' | 'invite' | 'steal') => void;
  onFlag: (flag: string) => void;
  onClose: () => void;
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

  get isOpen(): boolean {
    return !this.backdrop.hidden;
  }

  open(npc: NpcDef): void {
    this.activeNpc = npc;
    this.relations.markMet(npc.id);
    this.portrait.src = getPortraitUrl(npc.portraitId);
    this.nameEl.textContent = npc.name;
    this.titleEl.textContent = `${npc.title} · ${npc.faction}`;
    this.updateFavorBar(npc);
    this.ensureActionBar(npc);
    this.backdrop.hidden = false;
    this.showNode(npc.greetingNode);
  }

  private ensureActionBar(npc: NpcDef): void {
    let bar = document.getElementById('dlg-action-bar');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'dlg-action-bar';
      bar.style.display = 'flex';
      bar.style.flexWrap = 'wrap';
      bar.style.gap = '6px';
      bar.style.marginTop = '4px';
      this.choicesEl.parentElement?.appendChild(bar);
    }
    bar.replaceChildren();
    const actions: Array<{ id: 'gift' | 'consult' | 'spar' | 'invite' | 'steal'; label: string }> = [
      { id: 'gift', label: '🎁 Tặng quà (10 Bạc)' },
      { id: 'consult', label: '📖 Thỉnh giáo' },
      { id: 'spar', label: '⚔️ Luận bàn' },
      { id: 'invite', label: '🤝 Mời/Rời đội' },
      { id: 'steal', label: '🕶️ Điểm huyệt / Ám thủ' },
    ];
    for (const act of actions) {
      if (act.id==='invite' && npc.id.startsWith('resident_')) continue;
      const b = document.createElement('button');
      b.className = 'btn btn-sm';
      b.textContent = act.label;
      b.addEventListener('click', () => {
        this.callbacks.onAction(npc, act.id);
        if (act.id === 'spar') this.close();
        else this.updateFavorBar(npc);
      });
      bar.appendChild(b);
    }
  }

  close(): void {
    window.clearInterval(this.typewriterTimer);
    this.backdrop.hidden = true;
    this.activeNpc = null;
    this.callbacks.onClose();
  }

  private updateFavorBar(npc: NpcDef): void {
    const favor = this.relations.getFavor(npc.id);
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
    }, 18);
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
    const favor = this.relations.getFavor(npc.id);

    for (const c of choices) {
      const btn = document.createElement('button');
      btn.className = 'dlg-choice';
      const locked = c.minFavor !== undefined && favor < c.minFavor;

      const labelSpan = document.createElement('span');
      labelSpan.textContent = c.label;
      btn.appendChild(labelSpan);

      if (c.favorDelta) {
        const badge = document.createElement('small');
        badge.className = c.favorDelta > 0 ? 'delta-pos' : 'delta-neg';
        badge.textContent = c.favorDelta > 0 ? `+${c.favorDelta}` : `${c.favorDelta}`;
        btn.appendChild(badge);
      }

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
