import type { CombatResult, CombatUnit, DamageEvent, EncounterDef, SkillDef } from '../combat/types';
import { CombatEngine, GRID_COLS, GRID_ROWS } from '../combat/combatEngine';
import { AudioManager } from '../core/audio';
import { getClipMeta } from '../world/animator';

function escaped(text: string): string {
  const el = document.createElement('span');
  el.textContent = text;
  return el.innerHTML.replaceAll('"', '&quot;');
}

export class CombatUI {
  private readonly overlay: HTMLElement;
  private readonly titleEl: HTMLElement;
  private readonly roundEl: HTMLElement;
  private readonly encounterSelect: HTMLSelectElement;
  private readonly turnStrip: HTMLElement;
  private readonly gridEl: HTMLElement;
  private readonly skillBar: HTMLElement;
  private readonly logEl: HTMLElement;
  private readonly heroStatsEl: HTMLElement;
  private readonly resultBanner: HTMLElement;
  private readonly resultTitle: HTMLElement;
  private readonly resultSub: HTMLElement;
  private readonly btnEndTurn: HTMLButtonElement;
  private readonly btnMute: HTMLButtonElement;

  private readonly engine = new CombatEngine();
  private skills: SkillDef[] = [];
  private encounters: EncounterDef[] = [];
  private hoveredCell: [number, number] | null = null;
  private busy = false;
  private animFrameTimer = 0;

  constructor(
    private readonly audio: AudioManager,
    private readonly getHeroStats: () => { maxHp: number; maxMp: number; atk: number; def: number; spd: number },
    private readonly onVictory: (result: CombatResult) => void,
    private readonly onClose: () => void,
  ) {
    this.overlay = document.getElementById('combat-overlay')!;
    this.titleEl = document.getElementById('cbt-title')!;
    this.roundEl = document.getElementById('cbt-round')!;
    this.encounterSelect = document.getElementById('cbt-encounter-select') as HTMLSelectElement;
    this.turnStrip = document.getElementById('cbt-turn-strip')!;
    this.gridEl = document.getElementById('cbt-grid')!;
    this.skillBar = document.getElementById('cbt-skills')!;
    this.logEl = document.getElementById('cbt-log')!;
    this.heroStatsEl = document.getElementById('cbt-hero-stats')!;
    this.resultBanner = document.getElementById('cbt-result')!;
    this.resultTitle = document.getElementById('cbt-result-title')!;
    this.resultSub = document.getElementById('cbt-result-sub')!;
    this.btnEndTurn = document.getElementById('cbt-end-turn') as HTMLButtonElement;
    this.btnMute = document.getElementById('cbt-mute') as HTMLButtonElement;

    document.getElementById('cbt-close')?.addEventListener('click', () => this.close());
    document.getElementById('cbt-restart')?.addEventListener('click', () => {
      const enc = this.encounters.find((e) => e.id === this.encounterSelect.value) ?? this.encounters[0];
      if (enc) this.startEncounter(enc);
    });
    this.btnEndTurn.addEventListener('click', () => void this.handleEndTurn());
    this.btnMute.addEventListener('click', () => {
      const muted = this.audio.toggleMute();
      this.btnMute.textContent = muted ? 'Âm: Tắt' : 'Âm: Bật';
    });
    this.encounterSelect.addEventListener('change', () => {
      const enc = this.encounters.find((e) => e.id === this.encounterSelect.value);
      if (enc) this.startEncounter(enc);
    });
  }

  get isOpen(): boolean {
    return !this.overlay.hidden;
  }

  setData(skills: SkillDef[], encounters: EncounterDef[]): void {
    this.skills = skills;
    this.encounters = encounters;
    this.audio.preload([
      ...skills.map((s) => s.sfx),
      'battleWin.wav',
      'battleFailed.wav',
    ]);
    this.encounterSelect.replaceChildren(
      ...encounters.map((e) => new Option(e.name, e.id)),
    );
  }

  open(encounterId?: string): void {
    const enc =
      this.encounters.find((e) => e.id === encounterId) ?? this.encounters[0];
    if (!enc) return;
    this.encounterSelect.value = enc.id;
    this.overlay.hidden = false;
    this.startEncounter(enc);
  }

  close(): void {
    window.clearInterval(this.animFrameTimer);
    this.overlay.hidden = true;
    this.busy = false;
    this.onClose();
  }

  handleHotkey(key: string): boolean {
    if (!this.isOpen || this.busy || this.engine.outcome !== 'ongoing') return false;
    const active = this.engine.activeUnit;
    if (!active || active.team !== 'player') return false;

    if (key === ' ') {
      void this.handleEndTurn();
      return true;
    }
    const idx = Number(key) - 1;
    if (idx >= 0 && idx < this.skills.length) {
      this.selectSkill(this.skills[idx].id);
      return true;
    }
    return false;
  }

  private startEncounter(enc: EncounterDef): void {
    this.busy = false;
    this.hoveredCell = null;
    this.resultBanner.hidden = true;
    this.engine.start(enc, this.getHeroStats());
    this.engine.selectedSkillId = this.skills[0]?.id ?? 'basic_slash';
    this.titleEl.textContent = enc.name;
    this.render();
    void this.maybeRunEnemyTurn();
  }

  private get selectedSkill(): SkillDef {
    return (
      this.skills.find((s) => s.id === this.engine.selectedSkillId) ?? this.skills[0]
    );
  }

  private selectSkill(skillId: string): void {
    const hero = this.engine.activeUnit;
    const skill = this.skills.find((s) => s.id === skillId);
    if (!hero || hero.team !== 'player' || !skill) return;
    if (hero.mp < skill.mpCost || (hero.cooldowns[skill.id] ?? 0) > 0) return;
    this.engine.selectedSkillId = skillId;
    this.render();
  }

  private async handleCellClick(gx: number, gy: number): Promise<void> {
    if (this.busy || this.engine.outcome !== 'ongoing') return;
    const active = this.engine.activeUnit;
    if (!active || active.team !== 'player') return;

    const unitAt = this.engine.getUnitAt(gx, gy);
    const skill = this.selectedSkill;

    // 1. Self buff / heal skill
    if (!this.engine.hasActed && (skill.type === 'buff' || skill.type === 'heal') && gx === active.gx && gy === active.gy) {
      await this.performSkill(active, skill, gx, gy);
      return;
    }

    // 2. Attack skill on valid target cell
    if (!this.engine.hasActed && skill.type === 'attack') {
      const targets = this.engine.getSkillTargetCells(active, skill);
      const inRange = targets.some(([tx, ty]) => tx === gx && ty === gy);
      if (inRange && (unitAt?.team === 'enemy' || skill.aoe > 0)) {
        await this.performSkill(active, skill, gx, gy);
        return;
      }
    }

    // 3. Move to reachable empty cell
    if (!this.engine.hasMoved && !unitAt) {
      const moved = this.engine.moveUnit(active, gx, gy);
      if (moved) this.render();
    }
  }

  private async performSkill(actor: CombatUnit, skill: SkillDef, tx: number, ty: number): Promise<void> {
    this.busy = true;
    this.audio.play(skill.sfx, 0.6);

    if (actor.team === 'player') {
      await this.playHeroAnim(actor, skill.anim);
    }

    const events = this.engine.useSkill(actor, skill, tx, ty);
    this.render();
    this.spawnVfx(tx, ty, skill.vfx);
    this.showFloatingEvents(events);
    if (events.some((e) => !e.isHeal && !e.isShield && e.amount > 0)) {
      this.shakeArena();
    }

    await this.delay(380);
    this.busy = false;
    this.checkEndBanner();
    this.render();

    if (this.engine.outcome === 'ongoing' && actor.team === 'player' && this.engine.hasActed) {
      await this.handleEndTurn();
    }
  }

  private async handleEndTurn(): Promise<void> {
    if (this.busy || this.engine.outcome !== 'ongoing') return;
    this.busy = true;
    const dotEvents = this.engine.endTurn();
    this.render();
    if (dotEvents.length) this.showFloatingEvents(dotEvents);
    this.checkEndBanner();
    this.busy = false;
    if (this.engine.outcome === 'ongoing') {
      await this.maybeRunEnemyTurn();
    }
  }

  private async maybeRunEnemyTurn(): Promise<void> {
    while (this.engine.outcome === 'ongoing' && this.engine.activeUnit?.team === 'enemy') {
      this.busy = true;
      this.render();
      await this.delay(450);

      const enemy = this.engine.activeUnit;
      if (!enemy) break;
      const { events } = this.engine.runEnemyAI(enemy);
      if (events.length > 0) {
        this.audio.play('skill101.wav', 0.5);
        this.shakeArena();
      }
      this.render();
      this.showFloatingEvents(events);
      this.checkEndBanner();

      if (this.engine.outcome !== 'ongoing') {
        this.busy = false;
        break;
      }

      await this.delay(550);
      const dotEvents = this.engine.endTurn();
      this.render();
      if (dotEvents.length) this.showFloatingEvents(dotEvents);
      this.checkEndBanner();
      this.busy = false;
    }
  }

  private checkEndBanner(): void {
    if (this.engine.outcome === 'ongoing') return;
    this.resultBanner.hidden = false;
    const enc = this.engine.encounter!;

    if (this.engine.outcome === 'victory') {
      this.audio.play('battleWin.wav', 0.65);
      this.resultTitle.textContent = 'ĐẠI THẮNG!';
      this.resultTitle.className = 'cbt-res-win';
      this.resultSub.textContent = `Nhận +${enc.rewardExp} Kinh nghiệm · +${enc.rewardSilver} Lượng bạc`;
      this.onVictory({
        status: 'victory',
        encounterId: enc.id,
        rewardExp: enc.rewardExp,
        rewardSilver: enc.rewardSilver,
        encounterName: enc.name,
      });
    } else {
      this.audio.play('battleFailed.wav', 0.65);
      this.resultTitle.textContent = 'THẤT BẠI';
      this.resultTitle.className = 'cbt-res-lose';
      this.resultSub.textContent = 'Thiếu hiệp hãy điều tức rồi thử lại!';
    }
  }

  private playHeroAnim(unit: CombatUnit, kind: 'attack' | 'skill' | 'hit' | 'die'): Promise<void> {
    return new Promise((resolve) => {
      const m = unit.sprite.match(/\/([ZB]?)(\d+(?:-\d+)?)(?:_|\.png)/i);
      const charId = m?.[2] ?? '100';
      const clip = getClipMeta(charId, 'Z', kind);
      const img = this.gridEl.querySelector(`[data-unit="${unit.id}"] img`) as HTMLImageElement | null;
      if (!img || !clip || clip.f.length === 0) {
        resolve();
        return;
      }
      const intervalMs = Math.max(40, Math.round(1000 / Math.max(4, clip.sr * 1.8)));
      let frame = 0;
      window.clearInterval(this.animFrameTimer);
      this.animFrameTimer = window.setInterval(() => {
        if (frame >= clip.f.length) {
          window.clearInterval(this.animFrameTimer);
          if (kind !== 'die') img.src = unit.sprite;
          resolve();
          return;
        }
        img.src = `./assets/sprites/${clip.f[frame]}`;
        frame++;
      }, intervalMs);
    });
  }

  private spawnVfx(gx: number, gy: number, vfx: SkillDef['vfx']): void {
    const cell = this.gridEl.querySelector(`[data-cell="${gx},${gy}"]`) as HTMLElement | null;
    if (!cell) return;
    const fx = document.createElement('div');
    fx.className = `cbt-vfx cbt-vfx-${vfx}`;
    const spriteMap: Record<SkillDef['vfx'], string> = {
      slash: './assets/vfx/fx_1.png',
      crimson: './assets/vfx/fx_2.png',
      wave: './assets/vfx/fx_4.png',
      shield: './assets/vfx/fx_5.png',
      heal: './assets/vfx/fx_6.png',
    };
    const img = document.createElement('img');
    img.src = spriteMap[vfx];
    img.alt = '';
    img.style.width = '100%';
    img.style.height = '100%';
    img.style.objectFit = 'contain';
    img.style.mixBlendMode = 'screen';
    fx.appendChild(img);
    cell.appendChild(fx);
    window.setTimeout(() => fx.remove(), 480);
  }

  private showFloatingEvents(events: DamageEvent[]): void {
    for (const e of events) {
      const cell = this.gridEl.querySelector(`[data-cell="${e.gx},${e.gy}"]`) as HTMLElement | null;
      if (!cell) continue;
      const pop = document.createElement('div');
      pop.className = 'cbt-float';
      if (e.isHeal) {
        pop.classList.add('heal');
        pop.textContent = `+${e.amount}`;
      } else if (e.isShield) {
        pop.classList.add('shield');
        pop.textContent = e.text ?? `+${e.amount}`;
      } else if (e.text) {
        pop.classList.add('dot');
        pop.textContent = e.text;
      } else {
        if (e.isCrit) pop.classList.add('crit');
        pop.textContent = e.isCrit ? `-${e.amount}!` : `-${e.amount}`;
      }
      cell.appendChild(pop);
      window.setTimeout(() => pop.remove(), 950);
    }
  }

  private shakeArena(): void {
    this.gridEl.classList.remove('shake');
    void this.gridEl.offsetWidth;
    this.gridEl.classList.add('shake');
  }

  private render(): void {
    const active = this.engine.activeUnit;
    const skill = this.selectedSkill;
    const isPlayerTurn = active?.team === 'player' && this.engine.outcome === 'ongoing';

    this.roundEl.textContent = `Hiệp ${this.engine.round}`;
    this.btnEndTurn.disabled = !isPlayerTurn || this.busy;

    // 1. Turn order strip
    this.turnStrip.replaceChildren();
    for (const id of this.engine.turnOrder) {
      const u = this.engine.units.find((x) => x.id === id && x.alive);
      if (!u) continue;
      const chip = document.createElement('div');
      chip.className = `turn-chip ${u.team}`;
      if (u.id === active?.id) chip.classList.add('active');
      chip.textContent = u.name;
      this.turnStrip.appendChild(chip);
    }

    // 2. Hero stats bar
    const hero = this.engine.units.find((u) => u.id === 'hero');
    if (hero) {
      const buffsHtml = hero.buffs
        .map((b) => `<span class="buff-pill buff-good">${b.name} (${b.remaining + 1})</span>`)
        .join('');
      this.heroStatsEl.innerHTML = `
        <span><strong>${escaped(hero.name)}</strong></span>
        <span class="stat-hp">HP ${hero.hp}/${hero.maxHp}</span>
        <span class="stat-mp">Nội lực ${hero.mp}/${hero.maxMp}</span>
        ${hero.shield > 0 ? `<span class="stat-shield">Giáp ${hero.shield}</span>` : ''}
        ${buffsHtml}
      `;
    }

    // 3. Tactical 7x5 Grid
    const moveSet = new Set<string>();
    const targetSet = new Set<string>();
    const aoeSet = new Set<string>();

    if (isPlayerTurn && active) {
      for (const [x, y] of this.engine.getReachableCells(active)) moveSet.add(`${x},${y}`);
      for (const [x, y] of this.engine.getSkillTargetCells(active, skill)) targetSet.add(`${x},${y}`);
      if (this.hoveredCell && targetSet.has(`${this.hoveredCell[0]},${this.hoveredCell[1]}`) && skill.aoe > 0) {
        for (const [x, y] of this.engine.getAoeCells(this.hoveredCell[0], this.hoveredCell[1], skill.aoe)) {
          aoeSet.add(`${x},${y}`);
        }
      }
    }

    this.gridEl.replaceChildren();
    for (let y = 0; y < GRID_ROWS; y++) {
      for (let x = 0; x < GRID_COLS; x++) {
        const key = `${x},${y}`;
        const cell = document.createElement('div');
        cell.className = 'cbt-cell';
        cell.dataset.cell = key;

        if (moveSet.has(key)) cell.classList.add('can-move');
        if (targetSet.has(key)) cell.classList.add(skill.type === 'attack' ? 'can-atk' : 'can-buff');
        if (aoeSet.has(key)) cell.classList.add('in-aoe');

        const unit = this.engine.getUnitAt(x, y);
        if (unit) {
          if (unit.id === active?.id) cell.classList.add('active-unit');
          const wrap = document.createElement('div');
          wrap.className = `cbt-unit ${unit.team}`;
          wrap.dataset.unit = unit.id;

          const hpPct = Math.round((unit.hp / unit.maxHp) * 100);
          const debuffs = unit.buffs
            .map((b) => `<span class="mini-buff ${b.id === 'atk_up' ? 'good' : 'bad'}">${b.name}</span>`)
            .join('');

          wrap.innerHTML = `
            <div class="unit-hp-bar">
              <div class="unit-hp-fill ${unit.team}" style="width:${hpPct}%"></div>
            </div>
            <img src="${unit.sprite}" alt="${escaped(unit.name)}" />
            <div class="unit-name">${escaped(unit.name)}</div>
            ${debuffs ? `<div class="unit-buffs">${debuffs}</div>` : ''}
          `;
          cell.appendChild(wrap);
        }

        cell.addEventListener('mouseenter', () => {
          if (this.hoveredCell?.[0] === x && this.hoveredCell?.[1] === y) return;
          this.hoveredCell = [x, y];
          if (skill.aoe > 0) this.render();
        });
        cell.addEventListener('click', () => void this.handleCellClick(x, y));

        this.gridEl.appendChild(cell);
      }
    }

    // 4. Skills bar
    this.skillBar.replaceChildren();
    this.skills.forEach((s, idx) => {
      const btn = document.createElement('button');
      btn.className = 'skill-btn';
      const cd = hero?.cooldowns[s.id] ?? 0;
      const noMp = (hero?.mp ?? 0) < s.mpCost;
      if (s.id === skill.id) btn.classList.add('selected');
      btn.disabled = !isPlayerTurn || this.engine.hasActed || cd > 0 || noMp || this.busy;
      btn.title = s.desc;
      btn.innerHTML = `
        <span class="sk-key">${idx + 1}</span>
        <strong>${s.name}</strong>
        <small>${s.mpCost > 0 ? `${s.mpCost} Nội lực` : 'Miễn phí'}${cd > 0 ? ` · Hồi ${cd}` : ''}</small>
      `;
      btn.addEventListener('click', () => this.selectSkill(s.id));
      this.skillBar.appendChild(btn);
    });

    // 5. Log
    this.logEl.replaceChildren(
      ...this.engine.logs.slice(0, 7).map((line) => {
        const div = document.createElement('div');
        div.textContent = line;
        return div;
      }),
    );
  }

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => window.setTimeout(resolve, ms));
  }
}
