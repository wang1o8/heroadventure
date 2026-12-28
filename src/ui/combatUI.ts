import { impactLayers } from '../combat/impactLayers';
import {
  buildBattleSetupFromBattleFieldData,
  loadAuxiliaryCombatCatalogs,
  loadCombatCatalogs,
  parseItemCombatAction,
  resolveBuffEffectsByUid,
} from '../combat/combatCatalogAdapter';
import { CombatEngine, GRID_COLS, GRID_ROWS, manhattan } from '../combat/combatEngine';
import type {
  BattleAuraInstance,
  BattleItemDef,
  BuffId,
  CombatObstacle,
  CombatResourcesProvider,
  CombatResult,
  CombatUnit,
  DamageEvent,
  EncounterDef,
  FacingDir,
  PassiveKungfuBonuses,
  RosterMemberSpec,
  SkillDef,
  SummonSpec,
  SwornComboMove,
  VfxManifest,
  VfxRole,
} from '../combat/types';
import { AudioManager } from '../core/audio';
import { getClipMeta, kungfuAction } from '../world/animator';
import type { CombatGridAnchor, CombatMapOverlay } from '../world/combatMapOverlay';

function escaped(text: string): string {
  const el = document.createElement('span');
  el.textContent = text;
  return el.innerHTML.replaceAll('"', '&quot;');
}

const FACING_ARROW: Record<FacingDir, string> = {
  E: '▸',
  W: '◂',
  N: '▴',
  S: '▾',
};

const SHAPE_LABEL: Record<string, string> = {
  single: 'Đơn',
  line: 'Đâm thẳng',
  cross: 'Chữ thập',
  fan: 'Quạt 3 ô',
  diamond: 'Vòng tròn',
};

const OBSTACLE_ICON: Record<NonNullable<CombatObstacle['kind']>, string> = {
  crate: '📦',
  barrel: '🛢️',
  barricade: '🪵',
  boulder: '🪨',
  pillar: '🏛️',
};

export type CombatCloseReason = 'victory' | 'defeat' | 'flee' | 'manual';
export type CombatActionTab = 'skills' | 'items' | 'hidwep' | 'summon' | 'combo';
export type { CombatResourcesProvider } from '../combat/types';

export interface PagodaOverrideOptions {
  scaledEnemies?: Array<{
    id: string;
    uid?: number;
    name: string;
    rawName?: string;
    isBoss?: boolean;
    hp: number;
    atk: number;
    def: number;
    spd: number;
    spriteId?: string;
  }>;
  playerBuffs?: Array<
    | { buffId: number; code?: string; target?: 'self' | 'enemy'; title?: string; desc?: string }
    | { name: string; kind: string; val: number }
  >;
  enemyBuffs?: Array<number | { name: string; kind: string; val: number }>;
}

export class CombatUI {
  private readonly overlay: HTMLElement;
  private readonly titleEl: HTMLElement;
  private readonly roundEl: HTMLElement;
  private readonly encounterSelect: HTMLSelectElement | null;
  private readonly turnStrip: HTMLElement;
  private readonly gridEl: HTMLElement | null;
  private readonly skillBar: HTMLElement;
  private readonly logEl: HTMLElement;
  private readonly heroStatsEl: HTMLElement;
  private readonly resultBanner: HTMLElement;
  private readonly resultTitle: HTMLElement;
  private readonly resultSub: HTMLElement;
  private readonly btnEndTurn: HTMLButtonElement;
  private readonly btnMute: HTMLButtonElement;

  readonly engine = new CombatEngine();
  private mapOverlay: CombatMapOverlay | null = null;
  private anchorProvider?: () => CombatGridAnchor;
  private baseSkills: SkillDef[] = [];
  private skills: SkillDef[] = [];
  private encounters: EncounterDef[] = [];
  private vfxManifest: VfxManifest | null = null;
  private hoveredCell: [number, number] | null = null;
  private busy = false;
  private outcomeReported = false;
  private autoBattle = false;
  private sessionGen = 0;
  private btnAuto: HTMLButtonElement | null = null;
  private btnFlee: HTMLButtonElement | null = null;
  private animFrameTimer = 0;
  private restoreMusic?: () => void;

  private actionTab: CombatActionTab = 'skills';
  private selectedItemId: string | null = null;
  private selectedHidWepId: string | null = null;
  private selectedComboId: string | null = null;
  private selectedFormationUnitId: string | null = null;
  private pendingBattleEndCb?: (
    res: CombatResult | { status: CombatCloseReason },
    meta?: { loots?: string[]; condIndex?: number; hidden?: boolean },
  ) => void;

  private actionTabBar: HTMLElement | null = null;
  private formationPanelEl: HTMLElement | null = null;

  private dynamicSkillsProvider?: () => SkillDef[];
  private partyAlliesProvider?: () => Array<{
    id: string;
    name: string;
    rawName?: string;
    sprite: string;
    maxHp: number;
    maxMp: number;
    atk: number;
    def: number;
    spd: number;
    auras?: BattleAuraInstance[];
    skills?: SkillDef[];
  }>;
  private resourcesProvider?: CombatResourcesProvider;

  constructor(
    private readonly audio: AudioManager,
    private readonly getHeroStats: () => {
      charId?: string;
      name?: string;
      maxHp: number;
      maxMp: number;
      atk: number;
      def: number;
      spd: number;
    },
    private readonly onVictory: (result: CombatResult) => void,
    private readonly onClose: (reason: CombatCloseReason) => void,
  ) {
    this.overlay = document.getElementById('combat-overlay')!;
    this.titleEl = document.getElementById('cbt-title')!;
    this.roundEl = document.getElementById('cbt-round')!;
    this.encounterSelect = document.getElementById('cbt-encounter-select') as HTMLSelectElement | null;
    this.turnStrip = document.getElementById('cbt-turn-strip')!;
    this.gridEl = document.getElementById('cbt-grid');
    this.skillBar = document.getElementById('cbt-skills')!;
    this.logEl = document.getElementById('cbt-log')!;
    this.heroStatsEl = document.getElementById('cbt-hero-stats')!;
    this.resultBanner = document.getElementById('cbt-result')!;
    this.resultTitle = document.getElementById('cbt-result-title')!;
    this.resultSub = document.getElementById('cbt-result-sub')!;
    this.btnEndTurn = document.getElementById('cbt-end-turn') as HTMLButtonElement;
    this.btnMute = document.getElementById('cbt-mute') as HTMLButtonElement;

    document.getElementById('cbt-finish')?.addEventListener('click', () => this.close());
    this.injectScopedStyles();
    this.injectActionTabs();
    this.injectFormationPanel();
    this.syncOverlayHudMode();

    this.engine.onConsumeItem = (itemId, qty) => {
      this.resourcesProvider?.onConsumeItem?.(itemId, qty);
    };

    document.getElementById('cbt-close')?.addEventListener('click', () => {
      const reason: CombatCloseReason =
        this.engine.outcome === 'victory'
          ? 'victory'
          : this.engine.outcome === 'defeat'
            ? 'defeat'
            : 'manual';
      this.close(reason);
    });
    document.getElementById('cbt-restart')?.addEventListener('click', () => {
      const enc = this.encounters.find((e) => e.id === this.encounterSelect?.value) ?? this.encounters[0];
      if (enc) this.startEncounter(enc);
    });
    this.btnEndTurn.addEventListener('click', () => void this.handleEndTurn());
    this.btnMute.addEventListener('click', () => {
      const muted = this.audio.toggleMute();
      this.btnMute.textContent = muted ? 'Âm: Tắt' : 'Âm: Bật';
    });

    const headActions = this.btnMute.parentElement;
    if (headActions && !document.getElementById('cbt-auto')) {
      const bAuto = document.createElement('button');
      bAuto.id = 'cbt-auto';
      bAuto.className = 'btn';
      bAuto.textContent = 'Tự đánh: Tắt';
      bAuto.addEventListener('click', () => {
        this.autoBattle = !this.autoBattle;
        bAuto.textContent = this.autoBattle ? 'Tự đánh: Bật' : 'Tự đánh: Tắt';
        bAuto.classList.toggle('btn-accent', this.autoBattle);
        if (this.autoBattle && !this.busy && this.engine.outcome === 'ongoing' && this.engine.phase === 'battle') {
          void this.maybeRunEnemyTurn();
        }
      });
      headActions.insertBefore(bAuto, this.btnMute);
      this.btnAuto = bAuto;
      const speed = document.createElement('button');
      speed.className = 'btn';
      speed.id = 'cbt-speed';
      speed.title = 'Tốc độ chuyển lượt';
      speed.textContent = '×1';
      speed.onclick = () => {
        this.turnSpeed = this.turnSpeed === 1 ? 2 : 1;
        speed.textContent = '×' + this.turnSpeed;
        speed.setAttribute('aria-pressed', String(this.turnSpeed === 2));
      };
      headActions.insertBefore(speed, bAuto);
      const report = this.overlay.querySelector<HTMLElement>('.combat-side');
      if (report) {
        const logToggle = document.createElement('button');
        logToggle.className = 'btn';
        logToggle.textContent = 'Chiến báo';
        logToggle.setAttribute('aria-expanded', 'false');
        report.hidden = true;
        logToggle.onclick = () => {
          report.hidden = !report.hidden;
          logToggle.setAttribute('aria-expanded', String(!report.hidden));
        };
        headActions.insertBefore(logToggle, speed);
      }
    }

    const footerActions = this.btnEndTurn.parentElement;
    if (footerActions && !document.getElementById('cbt-flee')) {
      const bFlee = document.createElement('button');
      bFlee.id = 'cbt-flee';
      bFlee.className = 'btn';
      bFlee.textContent = '🏃 Rút lui';
      bFlee.title = 'Thử khinh công rút lui khỏi trận đấu';
      bFlee.addEventListener('click', () => void this.handleFlee());
      footerActions.insertBefore(bFlee, this.btnEndTurn);
      this.btnFlee = bFlee;
    }

    this.encounterSelect?.addEventListener('change', () => {
      const enc = this.encounters.find((e) => e.id === this.encounterSelect?.value);
      if (enc) this.startEncounter(enc);
    });

    if (typeof fetch !== 'undefined' && typeof window !== 'undefined' && window.location?.protocol !== 'about:') {
      void fetch('./data/vfx_manifest.json')
        .then((r) => (r.ok ? r.json() : null))
        .then((m) => {
          if (m) this.vfxManifest = m as VfxManifest;
        })
        .catch(() => {});

      void loadCombatCatalogs('./data')
        .then(() => loadAuxiliaryCombatCatalogs('./data'))
        .catch(() => {});
    }
  }

  private injectScopedStyles(): void {
    if (document.getElementById('cbt-r3-styles')) return;
    const style = document.createElement('style');
    style.id = 'cbt-r3-styles';
    style.textContent = `
      .cbt-mode-tabs { display:flex; gap:6px; flex-wrap:wrap; margin-bottom:6px; }
      .cbt-mode-tab { padding:4px 10px; border-radius:6px; border:1px solid rgba(186,152,92,.32); background:#1d2622; color:#d8cfb8; font-size:12px; cursor:pointer; }
      .cbt-mode-tab.active { background:#523e1d; border-color:#f7dfa3; color:#f7dfa3; font-weight:700; }
      .cbt-mode-tab.combo-ready { border-color:#f7c85c; box-shadow:0 0 10px rgba(247,200,92,.35); color:#ffe59e; }
      .cbt-obstacle { display:flex; flex-direction:column; align-items:center; justify-content:center; width:100%; height:100%; padding:4px; pointer-events:none; }
      .cbt-obstacle-icon { font-size:24px; line-height:1; filter:drop-shadow(0 2px 4px rgba(0,0,0,.7)); }
      .cbt-obstacle-name { font-size:9.5px; color:#d6c7a5; text-align:center; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:92%; }
      .cbt-cell.formation-slot { background:rgba(68,140,104,.22); border:1px dashed rgba(134,232,179,.65); }
      .cbt-cell.formation-selected { box-shadow:inset 0 0 0 2px #ffe08a; background:rgba(244,207,118,.22); }
      .cbt-formation-panel { margin-bottom:10px; padding:10px 12px; border-radius:8px; background:rgba(18,25,22,.94); border:1px solid rgba(212,173,104,.45); display:flex; flex-direction:column; gap:8px; }
      .cbt-formation-roster { display:flex; gap:8px; flex-wrap:wrap; }
      .cbt-form-card { display:flex; align-items:center; gap:6px; padding:5px 9px; border-radius:6px; background:#232e29; border:1px solid rgba(186,152,92,.28); color:#efe6d1; font-size:12px; cursor:pointer; }
      .cbt-form-card.picked { background:#324a3c; border-color:#79e3a6; }
      .cbt-form-card.forced { border-color:#f4cf76; }
      .cbt-aura-tag { display:inline-block; padding:1px 6px; border-radius:999px; background:rgba(95,168,255,.18); border:1px solid rgba(120,190,255,.45); color:#a8dcff; font-size:10.5px; }
      #combat-overlay.combat-hud-layer { position:fixed; inset:0; background:transparent !important; backdrop-filter:none !important; pointer-events:none !important; display:flex; flex-direction:column; justify-content:space-between; padding:12px 16px; z-index:45; }
      #combat-overlay.combat-hud-layer[hidden] { display:none !important; }
      #combat-overlay.combat-hud-layer .combat-card { width:100%; height:100%; max-width:none; max-height:none; background:transparent !important; border:none !important; box-shadow:none !important; padding:0 !important; display:flex; flex-direction:column; justify-content:space-between; pointer-events:none !important; overflow:visible !important; }
      #combat-overlay.combat-hud-layer .combat-body { flex:1; display:flex; justify-content:flex-end; align-items:flex-start; pointer-events:none !important; min-height:0; }
      #combat-overlay.combat-hud-layer .combat-arena { flex:1; background:transparent !important; border:none !important; pointer-events:none !important; display:flex; flex-direction:column; align-items:center; justify-content:flex-start; }
      #combat-overlay.combat-hud-layer .combat-header,
      #combat-overlay.combat-hud-layer .cbt-turn-strip,
      #combat-overlay.combat-hud-layer .cbt-formation-panel,
      #combat-overlay.combat-hud-layer .combat-footer,
      #combat-overlay.combat-hud-layer .combat-side,
      #combat-overlay.combat-hud-layer .cbt-result,
      #combat-overlay.combat-hud-layer .cbt-mode-tabs { pointer-events:auto !important; background:rgba(16,22,19,0.84); border:1px solid rgba(212,173,104,0.42); border-radius:10px; backdrop-filter:blur(4px); }
      #combat-overlay.combat-hud-layer .combat-side { width:260px; max-height:210px; overflow:auto; padding:8px 10px; margin-top:8px; }
      #combat-overlay.combat-hud-layer .combat-header { padding:8px 14px; }
      #combat-overlay.combat-hud-layer .cbt-turn-strip { margin-top:6px; padding:6px 10px; align-self:center; }
      #combat-overlay.combat-hud-layer .combat-footer { padding:8px 14px; }
    `;
    document.head.appendChild(style);
  }

  private syncOverlayHudMode(): void {
    const useHudMode = this.mapOverlay !== null || this.gridEl === null;
    this.overlay.classList.toggle('combat-hud-layer', useHudMode);
    if (this.gridEl) {
      this.gridEl.hidden = this.mapOverlay !== null;
    }
  }

  private injectActionTabs(): void {
    const footer = this.skillBar.closest('.combat-footer') ?? this.skillBar.parentElement?.parentElement;
    if (!footer || document.getElementById('cbt-mode-tabs')) return;
    const bar = document.createElement('div');
    bar.id = 'cbt-mode-tabs';
    bar.className = 'cbt-mode-tabs';
    const tabs: Array<{ id: CombatActionTab; label: string }> = [
      { id: 'skills', label: '⚔ Võ học' },
      { id: 'items', label: '🧪 Vật phẩm' },
      { id: 'hidwep', label: '🎯 Ám khí' },
      { id: 'summon', label: '🐾 Triệu hồi' },
      { id: 'combo', label: '🌟 Hợp kích' },
    ];
    for (const t of tabs) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cbt-mode-tab';
      btn.dataset.tab = t.id;
      btn.textContent = t.label;
      btn.addEventListener('click', () => {
        this.actionTab = t.id;
        this.selectedItemId = null;
        this.selectedHidWepId = null;
        this.selectedComboId = null;
        this.render();
      });
      bar.appendChild(btn);
    }
    const targetParent = this.skillBar.parentElement;
    if (targetParent && targetParent.parentElement === footer) {
      footer.insertBefore(bar, targetParent);
    } else {
      footer.insertBefore(bar, footer.firstChild);
    }
    this.actionTabBar = bar;
  }

  private injectFormationPanel(): void {
    if (document.getElementById('cbt-formation-panel')) return;
    const panel = document.createElement('div');
    panel.id = 'cbt-formation-panel';
    panel.className = 'cbt-formation-panel';
    panel.hidden = true;
    const arena = this.gridEl?.parentElement ?? this.overlay.querySelector('.combat-arena');
    if (arena && this.gridEl && this.gridEl.parentElement === arena) {
      arena.insertBefore(panel, this.gridEl);
    } else if (arena) {
      arena.insertBefore(panel, arena.firstChild);
    } else {
      const footer = this.overlay.querySelector('.combat-footer');
      if (footer?.parentElement) {
        footer.parentElement.insertBefore(panel, footer);
      } else {
        this.overlay.appendChild(panel);
      }
    }
    this.formationPanelEl = panel;
  }

  setOverlay(overlay: CombatMapOverlay | null): void {
    if (this.mapOverlay && this.mapOverlay !== overlay) {
      this.mapOverlay.exitCombat();
    }
    this.mapOverlay = overlay;
    this.syncOverlayHudMode();
  }

  setAnchorProvider(fn: () => CombatGridAnchor): void {
    this.anchorProvider = fn;
  }

  handleMapHover(gx: number, gy: number): void {
    if (!this.isOpen) return;
    if (this.hoveredCell?.[0] === gx && this.hoveredCell?.[1] === gy) return;
    this.hoveredCell = [gx, gy];
    this.render();
  }

  // A movement order never falls through to the selected skill, item or combo.
  handleMoveClick(gx: number, gy: number): boolean {
    if (!this.isOpen || this.busy || this.autoBattle || this.engine.phase !== 'battle') return false;
    const actor = this.engine.activeUnit;
    if (!actor || actor.team !== 'player' || (actor.isAllyNpc && !actor.controllable)) return false;
    if (!this.engine.moveUnit(actor, gx, gy)) return false;
    this.hoveredCell = null;
    this.render();
    return true;
  }

  async handleMapCellClick(gx: number, gy: number): Promise<void> {
    if (!this.isOpen) return;
    await this.handleCellClick(gx, gy);
  }

  setVfxManifest(manifest: VfxManifest): void {
    this.vfxManifest = manifest;
  }

  get isOpen(): boolean {
    return !this.overlay.hidden;
  }

  setData(skills: SkillDef[], encounters: EncounterDef[]): void {
    this.baseSkills = skills;
    this.skills = skills;
    this.encounters = encounters;
    this.audio.preload([
      ...skills.map((s) => s.sfx),
      'battleWin.wav',
      'battleFailed.wav',
    ]);
    this.encounterSelect?.replaceChildren(
      ...encounters.map((e) => new Option(e.name, e.id)),
    );
  }

  setDynamicProviders(
    getSkills: () => SkillDef[],
    getAllies: () => Array<{
      id: string;
      name: string;
      rawName?: string;
      sprite: string;
      maxHp: number;
      maxMp: number;
      atk: number;
      def: number;
      spd: number;
      auras?: BattleAuraInstance[];
      skills?: SkillDef[];
    }>,
  ): void {
    this.dynamicSkillsProvider = getSkills;
    this.partyAlliesProvider = getAllies;
  }

  setBattleResourcesProvider(provider: CombatResourcesProvider): void {
    this.resourcesProvider = provider;
  }

  open(encounterId?: string): void {
    const enc =
      this.encounters.find((e) => e.id === encounterId) ?? this.encounters[0];
    if (!enc) return;
    if (this.encounterSelect) this.encounterSelect.value = enc.id;
    this.overlay.hidden = false;
    this.pendingBattleEndCb = undefined;
    this.startEncounter(enc);
  }

  openCustomEncounter(enc: EncounterDef, ambush = false): void {
    this.overlay.hidden = false;
    this.pendingBattleEndCb = undefined;
    this.startEncounter(enc, ambush);
  }

  /**
   * Launch authentic BattleFieldData battle with pre-battle formation, auras, obstacles, pet deploy & sworn combos.
   */
  async openBattleField(
    battleId: string,
    roster?: RosterMemberSpec[],
    options: {
      ambush?: boolean;
      skipFormation?: boolean;
      playerLevel?: number;
      battleMusic?: string;
      storyTitle?: string;
      titleOverride?: string;
      storyEnemies?: string[];
      duel?: boolean;
      noRetreat?: boolean;
      pagodaOverride?: PagodaOverrideOptions;
      onBattleEnd?: (
        res: CombatResult | { status: CombatCloseReason },
        meta?: { loots?: string[]; condIndex?: number; hidden?: boolean },
      ) => void;
    } = {},
  ): Promise<void> {
    const gen = ++this.sessionGen;
    await loadCombatCatalogs('./data');
    await loadAuxiliaryCombatCatalogs('./data');
    if (gen !== this.sessionGen) return;

    const dynSkills = this.dynamicSkillsProvider?.();
    this.skills = dynSkills && dynSkills.length > 0 ? dynSkills : this.baseSkills;

    const heroStats = this.getHeroStats();
    const partyAllies = this.partyAlliesProvider?.() ?? [];
    const builtRoster: RosterMemberSpec[] = roster && roster.length > 0
      ? roster
      : [
          {
            id: 'hero',
            name: heroStats.name || 'Thiếu Hiệp',
            sprite: `./assets/sprites/Z${heroStats.charId ?? '100'}_stand1_01.png`,
            maxHp: heroStats.maxHp,
            maxMp: heroStats.maxMp,
            atk: heroStats.atk,
            def: heroStats.def,
            spd: heroStats.spd,
            isHero: true,
            isForced: true,
            auras: this.resourcesProvider?.getHeroAuras?.() ?? [],
            skills: this.skills,
          },
          ...partyAllies.map((a) => ({
            id: a.id,
            rawName: a.rawName,
            name: a.name,
            sprite: a.sprite,
            maxHp: a.maxHp,
            maxMp: a.maxMp,
            atk: a.atk,
            def: a.def,
            spd: a.spd,
            auras: a.auras ?? [],
            skills: a.skills,
          })),
        ];

    const rosterForBattle = options.duel ? builtRoster.filter(m => m.isHero) : builtRoster;
    const setup = buildBattleSetupFromBattleFieldData(battleId, rosterForBattle, {
      storyEnemies: options.storyEnemies,
      playerLevel: options.playerLevel ?? 1,
      activePet: this.resourcesProvider?.getActivePet?.() ?? null,
      extraHeroAuras: this.resourcesProvider?.getHeroAuras?.(),
      heroSkills: this.skills,
    });

    const passiveBonuses = this.heroBonuses();
    if (passiveBonuses) {
      const heroSpec = setup.selectionPool.find((m) => m.isHero) ?? setup.selectionPool[0];
      if (heroSpec) {
        this.applyPassiveBonusesToTarget(heroSpec, passiveBonuses);
      }
    }

    if (options.pagodaOverride?.scaledEnemies && options.pagodaOverride.scaledEnemies.length > 0) {
      const defaultEnemySlots: Array<[number, number]> = [[5, 2], [5, 1], [5, 3], [6, 1], [6, 3], [6, 2], [5, 0], [5, 4]];
      setup.encounter.enemies = options.pagodaOverride.scaledEnemies.map((se, idx) => {
        const existing = setup.encounter.enemies[idx];
        const slot = defaultEnemySlots[idx % defaultEnemySlots.length];
        const sprite = se.spriteId
          ? `./assets/sprites/Z${se.spriteId}_stand1_01.png`
          : (existing?.sprite ?? `./assets/sprites/Z${se.isBoss ? '104' : '103'}_stand1_01.png`);
        return {
          ...(existing ?? {
            id: se.id || `pagoda_e_${idx}`,
            moveRange: 3,
            attackRange: 1,
            gx: slot[0],
            gy: slot[1],
          }),
          id: existing?.id ?? se.id ?? `pagoda_e_${idx}`,
          rawName: se.rawName ?? existing?.rawName ?? se.id,
          name: se.name,
          sprite,
          maxHp: Math.max(1, Math.round(se.hp)),
          atk: Math.max(1, Math.round(se.atk)),
          def: Math.max(0, Math.round(se.def)),
          spd: Math.max(4, Math.round(se.spd)),
        };
      });
    }

    this.busy = false;
    this.outcomeReported = false;
    this.autoBattle = false;
    if (this.btnAuto) {
      this.btnAuto.textContent = 'Tự đánh: Tắt';
      this.btnAuto.classList.remove('btn-accent');
    }
    this.hoveredCell = null;
    this.actionTab = 'skills';
    this.selectedFormationUnitId = null;
    this.resultBanner.hidden = true;
    const resolvedTitle = options.titleOverride || options.storyTitle || setup.titleOverride;
    if (resolvedTitle) setup.encounter.name = resolvedTitle;
    if (options.noRetreat) setup.couldRetreat = setup.encounter.couldRetreat = false;
    this.pendingBattleEndCb = options.onBattleEnd;

    const anchor = this.anchorProvider?.() ?? { originA: 0, originB: 0, blockedCells: new Set<string>() };
    this.engine.setTerrainBlockedCells(anchor.blockedCells);
    this.restoreMusic = this.audio.beginBattleMusic?.(options.battleMusic ?? setup.bgm);
    this.engine.startBattleSetup(setup, {
      ambush: options.ambush,
      enterFormation: options.skipFormation ? false : undefined,
      swornAllyIds: this.resourcesProvider?.getSwornIds?.() ?? [],
    });

    if (passiveBonuses && !setup.selectionPool.some((m) => m.isHero)) {
      const heroUnit = this.engine.units.find((u) => u.id === 'hero');
      if (heroUnit) this.applyPassiveBonusesToTarget(heroUnit, passiveBonuses);
    }

    if (options.pagodaOverride) {
      this.applyPagodaOverrideBuffs(options.pagodaOverride);
    }
    this.engine.selectedSkillId = this.skills[0]?.id ?? 'basic_slash';
    this.titleEl.textContent = setup.encounter.name;
    this.overlay.hidden = false;
    this.syncOverlayHudMode();
    this.mapOverlay?.enterCombat(this.engine, anchor, this.vfxManifest);
    this.render();
    if (this.engine.phase === 'battle') {
      void this.maybeRunEnemyTurn();
    }
  }

  close(reason: CombatCloseReason = 'manual'): void {
    if (!this.isOpen) return;
    if (this.engine.outcome !== 'ongoing') {
      this.checkEndBanner();
      reason = this.engine.outcome === 'victory' ? 'victory' : 'defeat';
    }
    this.sessionGen++;
    window.clearInterval(this.animFrameTimer);
    this.mapOverlay?.exitCombat();
    this.restoreMusic?.();
    this.restoreMusic = undefined;
    this.overlay.hidden = true;
    this.busy = false;
    if (reason === 'flee' || reason === 'manual' || reason === 'defeat') {
      this.pendingBattleEndCb?.(
        { status: reason },
        {
          condIndex: this.engine.outcomeConditionIndex,
          hidden: this.engine.outcomeHidden,
        },
      );
      this.pendingBattleEndCb = undefined;
    }
    this.onClose(reason);
  }

  handleHotkey(key: string): boolean {
    if (this.isOpen && this.outcomeReported && key === 'enter') {
      this.close();
      return true;
    }
    if (!this.isOpen || this.busy || this.engine.outcome !== 'ongoing') return false;
    if (this.engine.phase === 'formation') {
      if (key === ' ') {
        this.confirmFormationStart();
        return true;
      }
      return false;
    }
    const active = this.engine.activeUnit;
    if (!active || active.team !== 'player') return false;

    if (key === ' ') {
      void this.handleEndTurn();
      return true;
    }
    const idx = Number(key) - 1;
    if (this.actionTab === 'skills' && idx >= 0 && idx < this.skills.length) {
      this.selectSkill(this.skills[idx].id);
      return true;
    }
    return false;
  }

  private startEncounter(enc: EncounterDef, ambush = false): void {
    this.sessionGen++;
    this.busy = false;
    this.outcomeReported = false;
    this.autoBattle = false;
    if (this.btnAuto) {
      this.btnAuto.textContent = 'Tự đánh: Tắt';
      this.btnAuto.classList.remove('btn-accent');
    }
    this.hoveredCell = null;
    this.actionTab = 'skills';
    this.selectedItemId = null;
    this.selectedHidWepId = null;
    this.selectedComboId = null;
    this.selectedFormationUnitId = null;
    this.resultBanner.hidden = true;
    const dyn = this.dynamicSkillsProvider?.();
    this.skills = dyn && dyn.length > 0 ? dyn : this.baseSkills;
    const allies = this.partyAlliesProvider?.() ?? [];
    const anchor = enc.worldSpawns?.anchor ?? this.anchorProvider?.() ?? { originA: 0, originB: 0, blockedCells: new Set<string>() };
    this.engine.setTerrainBlockedCells(anchor.blockedCells);
    this.engine.swornAllyIds = this.resourcesProvider?.getSwornIds?.() ?? [];
    this.restoreMusic = this.audio.beginBattleMusic?.();
    this.engine.start(enc, this.getHeroStats(), allies, ambush);

    // Attach hero auras, passive kungfu bonuses & active pet if provider exists
    const hero = this.engine.units.find((u) => u.id === 'hero');
    if (hero) {
      if (this.resourcesProvider?.getHeroAuras) {
        hero.auras = this.resourcesProvider.getHeroAuras();
        this.engine.recomputeAuras();
      }
      const passiveBonuses = this.heroBonuses();
      if (passiveBonuses) {
        this.applyPassiveBonusesToTarget(hero, passiveBonuses);
      }
    }
    const pet = this.resourcesProvider?.getActivePet?.();
    if (hero && pet) {
      this.engine.summonUnit(hero.id, { ...pet, kind: 'pet' });
    }

    this.engine.selectedSkillId = this.skills[0]?.id ?? 'basic_slash';
    this.titleEl.textContent = enc.name;
    this.syncOverlayHudMode();
    this.mapOverlay?.enterCombat(this.engine, anchor, this.vfxManifest);
    this.render();
    void this.maybeRunEnemyTurn();
  }

  private confirmFormationStart(): void {
    if (this.engine.phase !== 'formation') return;
    this.selectedFormationUnitId = null;
    this.engine.startBattle();
    this.audio.playUi('click');
    this.render();
    void this.maybeRunEnemyTurn();
  }

  private get selectedSkill(): SkillDef | undefined {
    return (
      this.skills.find((s) => s.id === this.engine.selectedSkillId) ?? this.skills[0]
    );
  }

  private getUsableBattleItems(): BattleItemDef[] {
    const bag = this.resourcesProvider?.getBagItems?.() ?? [];
    return bag.filter(
      (it) =>
        (it.qty ?? 1) > 0 &&
        it.useableInBattle !== false &&
        !it.isHiddenWeapon &&
        !it.hidWepKungfu &&
        (it.category === 'consumable' || it.type === 'consumable' || Boolean(it.consumeEffect?.length)),
    );
  }

  private getHiddenWeapons(): BattleItemDef[] {
    const bag = this.resourcesProvider?.getBagItems?.() ?? [];
    return bag.filter((it) => (it.qty ?? 1) > 0 && (it.isHiddenWeapon || Boolean(it.hidWepKungfu)));
  }

  private getSummonOptions(): SummonSpec[] {
    const out: SummonSpec[] = [];
    const activePet = this.resourcesProvider?.getActivePet?.();
    if (activePet && !this.engine.units.some((u) => u.alive && u.isPet && u.name === activePet.name)) {
      out.push({ ...activePet, kind: 'pet' });
    }
    const extra = this.resourcesProvider?.getSummonSpecs?.() ?? [];
    for (const s of extra) out.push(s);

    // Always allow Shadow Clone technique when MP >= 25 as tactical SummonHelper capability
    const active = this.engine.activeUnit;
    if (active && active.id === 'hero') {
      out.push({
        id: 'shadow_clone',
        name: `Phân Thân · ${active.name}`,
        sprite: active.sprite,
        maxHp: Math.round(active.maxHp * 0.45),
        maxMp: 40,
        atk: Math.round(active.atk * 0.65),
        def: Math.round(active.def * 0.7),
        spd: active.spd,
        kind: 'clone',
        durationTurns: 4,
      });
    }
    return out;
  }

  private heroBonuses(): Partial<PassiveKungfuBonuses> | undefined {
    const base = this.resourcesProvider?.getHeroPassiveBonuses?.();
    const meridians = this.resourcesProvider?.getMeridianBonuses?.();
    if (!meridians) return base;
    return {
      ...base,
      splashPct: Math.max(base?.splashPct ?? 0, meridians.splashPct ?? 0),
      damageSharePct: Math.max(base?.damageSharePct ?? 0, meridians.damageSharePct ?? 0),
    };
  }

  private applyPassiveBonusesToTarget(
    target: {
      atkFlat?: number;
      defFlat?: number;
      critBonus?: number;
      critMultBonus?: number;
      dualStrikeChance?: number;
      antiCrit?: number;
      damageSharePct?: number;
      splashPct?: number;
      counterBonus?: number;
      reflectImmune?: boolean;
      reflectPct?: number;
      mpCostPct?: number;
    },
    bonuses: Partial<PassiveKungfuBonuses>,
  ): void {
    const addFinite = (cur: number | undefined, delta: number | undefined): number | undefined => {
      if (typeof delta !== 'number' || !Number.isFinite(delta) || delta === 0) return cur;
      return (cur ?? 0) + delta;
    };
    target.atkFlat = addFinite(target.atkFlat, bonuses.atkFlat);
    target.defFlat = addFinite(target.defFlat, bonuses.defFlat);
    target.critBonus = addFinite(target.critBonus, bonuses.critBonus);
    target.critMultBonus = addFinite(target.critMultBonus, bonuses.critMultBonus);
    target.dualStrikeChance = addFinite(target.dualStrikeChance, bonuses.dualStrikeChance);
    target.antiCrit = addFinite(target.antiCrit, bonuses.antiCrit);
    target.damageSharePct = addFinite(target.damageSharePct, bonuses.damageSharePct);
    target.splashPct = addFinite(target.splashPct, bonuses.splashPct);
    target.counterBonus = addFinite(target.counterBonus, bonuses.counterBonus);
    if (bonuses.reflectImmune) target.reflectImmune = true;
    target.reflectPct = addFinite(target.reflectPct, bonuses.reflectPct);
    target.mpCostPct = addFinite(target.mpCostPct, bonuses.mpCostPct);
  }

  private mapPagodaBuffKind(kind: string): BuffId {
    const valid = new Set<BuffId>([
      'armor_break', 'bleed', 'poison', 'stun', 'silence', 'burn', 'freeze', 'internal_injury',
      'atk_up', 'def_up', 'spd_up', 'spd_down', 'blind', 'crit_up', 'reflect', 'anti_crit',
    ]);
    if (valid.has(kind as BuffId)) return kind as BuffId;
    const kl = kind.toLowerCase();
    if (kl.includes('def')) return 'def_up';
    if (kl.includes('spd_down') || kl.includes('slow')) return 'spd_down';
    if (kl.includes('spd')) return 'spd_up';
    if (kl.includes('crit')) return 'crit_up';
    if (kl.includes('reflect')) return 'reflect';
    if (kl.includes('break')) return 'armor_break';
    return 'atk_up';
  }

  private applyPagodaBuffUidToUnits(units: CombatUnit[], uid: number, fallbackName?: string): void {
    const eff = resolveBuffEffectsByUid(uid);
    for (const u of units) {
      if (!u.alive) continue;
      for (const b of eff.appliesBuffs) {
        this.engine.applyBuff(u, { ...b, turns: Math.max(b.turns, 99) });
      }
      if (eff.atkFlat !== 0) u.atkFlat = (u.atkFlat ?? 0) + eff.atkFlat;
      if (eff.defFlat !== 0) u.defFlat = (u.defFlat ?? 0) + eff.defFlat;
      if (eff.critPct !== 0) u.critBonus = (u.critBonus ?? 0) + eff.critPct;
      if (eff.critMultBonus !== 0) u.critMultBonus = (u.critMultBonus ?? 0) + eff.critMultBonus;
      if (eff.dualStrikeChance !== 0 && eff.raw?.positive !== false) {
        u.dualStrikeChance = (u.dualStrikeChance ?? 0) + eff.dualStrikeChance;
      }
      if (eff.antiCrit !== 0 && !eff.appliesBuffs.some((b) => b.id === 'anti_crit')) {
        u.antiCrit = (u.antiCrit ?? 0) + eff.antiCrit;
      }
      if (eff.reflectPct !== 0 && !eff.appliesBuffs.some((b) => b.id === 'reflect')) {
        u.reflectPct = (u.reflectPct ?? 0) + eff.reflectPct;
      }
      if (eff.mpCostPct !== 0) u.mpCostPct = (u.mpCostPct ?? 0) + eff.mpCostPct;
      if (eff.atbDelta !== 0) {
        u.atb = Math.max(-500, Math.min(1000, u.atb + eff.atbDelta));
      }
      if (eff.hpPct < 0) {
        u.hp = Math.max(1, Math.round(u.hp * Math.max(0.1, 1 + eff.hpPct)));
      }
      if (eff.atkPct < 0) {
        u.atk = Math.max(1, Math.round(u.atk * Math.max(0.25, 1 + eff.atkPct)));
      }
      if (eff.defPct < 0) {
        this.engine.applyBuff(u, {
          id: 'armor_break',
          name: eff.raw?.name || fallbackName || 'Phá Giáp',
          turns: 99,
          value: Math.abs(eff.defPct),
        });
      }
      const hadAnyEffect =
        eff.appliesBuffs.length > 0 ||
        eff.atkFlat !== 0 ||
        eff.defFlat !== 0 ||
        eff.critPct !== 0 ||
        eff.critMultBonus !== 0 ||
        eff.dualStrikeChance !== 0 ||
        eff.antiCrit !== 0 ||
        eff.reflectPct !== 0 ||
        eff.mpCostPct !== 0 ||
        eff.atbDelta !== 0 ||
        eff.hpPct !== 0 ||
        eff.atkPct !== 0 ||
        eff.defPct !== 0;
      if (!hadAnyEffect) {
        this.engine.applyBuff(u, {
          id: eff.raw?.positive === false ? 'spd_down' : 'atk_up',
          name: eff.raw?.name || fallbackName || `Tháp Ấn #${uid}`,
          turns: 99,
          value: 0.08,
        });
      }
    }
  }

  private applyPagodaOverrideBuffs(override: PagodaOverrideOptions): void {
    const players = this.engine.units.filter((u) => u.alive && u.team === 'player');
    const enemies = this.engine.units.filter((u) => u.alive && u.team === 'enemy');

    for (const pb of override.playerBuffs ?? []) {
      if ('buffId' in pb && typeof pb.buffId === 'number') {
        const targets = pb.target === 'enemy' ? enemies : players;
        this.applyPagodaBuffUidToUnits(targets, pb.buffId, pb.title);
      } else if ('kind' in pb && 'name' in pb) {
        const buffId = this.mapPagodaBuffKind(pb.kind);
        for (const u of players) {
          this.engine.applyBuff(u, { id: buffId, name: pb.name, turns: 99, value: pb.val });
        }
      }
    }

    for (const eb of override.enemyBuffs ?? []) {
      if (typeof eb === 'number') {
        this.applyPagodaBuffUidToUnits(enemies, eb);
      } else if (eb && typeof eb === 'object') {
        const buffId = this.mapPagodaBuffKind(eb.kind);
        for (const u of enemies) {
          this.engine.applyBuff(u, { id: buffId, name: eb.name, turns: 99, value: eb.val });
        }
      }
    }
  }

  private getEffectiveMpCost(unit: CombatUnit | null | undefined, skill: SkillDef): number {
    const rawCost = Math.max(0, Number.isFinite(skill.mpCost) ? skill.mpCost : 0);
    return Math.max(0, Math.round(rawCost * Math.max(0.1, 1 + (unit?.mpCostPct ?? 0))));
  }

  private isSkillSilenced(unit: CombatUnit, skill: SkillDef): boolean {
    if (skill.id === 'basic_slash' || skill.id === 'basic_strike') return false;
    if (!unit.buffs.some((b) => b.id === 'silence')) return false;
    return skill.mpCost > 0 || skill.cooldown > 0 || Boolean(skill.sourceKungfuId);
  }

  private selectSkill(skillId: string): void {
    const hero = this.engine.activeUnit;
    const skill = this.skills.find((s) => s.id === skillId);
    if (!hero || hero.team !== 'player' || !skill) return;
    if (this.isSkillSilenced(hero, skill)) return;
    if (hero.mp < this.getEffectiveMpCost(hero, skill) || (hero.cooldowns[skill.id] ?? 0) > 0) return;
    this.actionTab = 'skills';
    this.engine.selectedSkillId = skillId;
    this.render();
  }

  private async handleFlee(): Promise<void> {
    if (this.busy || this.engine.outcome !== 'ongoing') return;
    if (this.engine.phase === 'formation') {
      this.close('flee');
      return;
    }
    const active = this.engine.activeUnit;
    if (!active || active.team !== 'player') return;
    const res = this.engine.attemptFlee();
    if (res.ok) {
      this.audio.playUi('door');
      this.close('flee');
      return;
    }
    const gen = this.sessionGen;
    this.busy = true;
    try {
      this.render();
      await this.delay(450);
    } finally {
      if (gen === this.sessionGen) {
        this.busy = false;
      }
    }
    if (gen === this.sessionGen && this.isOpen) {
      await this.handleEndTurn();
    }
  }

  private async handleCellClick(gx: number, gy: number): Promise<void> {
    if (this.busy || this.engine.outcome !== 'ongoing') return;

    // Pre-battle formation placement / swap
    if (this.engine.phase === 'formation') {
      const unitAt = this.engine.getUnitAt(gx, gy);
      if (unitAt && unitAt.team === 'player' && !unitAt.isAllyNpc) {
        if (this.selectedFormationUnitId && this.selectedFormationUnitId !== unitAt.id) {
          this.engine.moveFormationUnit(this.selectedFormationUnitId, gx, gy);
          this.selectedFormationUnitId = null;
        } else {
          this.selectedFormationUnitId = this.selectedFormationUnitId === unitAt.id ? null : unitAt.id;
        }
        this.render();
        return;
      }
      if (!this.selectedFormationUnitId) {
        const movable = this.engine.units.filter((u) => u.alive && u.team === 'player' && !u.isAllyNpc);
        if (movable.length === 1) {
          this.engine.moveFormationUnit(movable[0].id, gx, gy);
          this.render();
          return;
        }
      }
      if (this.selectedFormationUnitId) {
        const moved = this.engine.moveFormationUnit(this.selectedFormationUnitId, gx, gy);
        if (moved) this.selectedFormationUnitId = null;
        this.render();
      }
      return;
    }

    const active = this.engine.activeUnit;
    if (!active || active.team !== 'player') return;

    const unitAt = this.engine.getUnitAt(gx, gy);
    const obsAt = this.engine.getObstacleAt(gx, gy);

    // Handle Consumable Item usage on self or ally
    if (this.actionTab === 'items' && this.selectedItemId && !this.engine.hasActed) {
      const item = this.getUsableBattleItems().find((i) => i.id === this.selectedItemId);
      if (item && (!unitAt || unitAt.team === 'player')) {
        await this.performBattleItem(active, item, gx, gy);
        return;
      }
    }

    // Handle Hidden Weapon throw
    if (this.actionTab === 'hidwep' && this.selectedHidWepId && !this.engine.hasActed) {
      const item = this.getHiddenWeapons().find((i) => i.id === this.selectedHidWepId);
      if (item) {
        const parsed = parseItemCombatAction(item);
        const dist = manhattan(active.gx, active.gy, gx, gy);
        if (dist >= 1 && dist <= parsed.range && (unitAt?.team === 'enemy' || obsAt || parsed.shape !== 'single')) {
          await this.performHiddenWeapon(active, item, gx, gy);
          return;
        }
      }
    }

    // Handle Sworn Combo execution
    if (this.actionTab === 'combo' && this.selectedComboId && !this.engine.hasActed) {
      const combo = this.engine.getAvailableSwornCombos().find((c) => c.comboId === this.selectedComboId);
      if (combo) {
        const dist = manhattan(active.gx, active.gy, gx, gy);
        if (dist >= 1 && dist <= combo.range) {
          await this.performSwornCombo(active, combo, gx, gy);
          return;
        }
      }
    }

    const skill = this.selectedSkill;

    // 1. Self buff / heal / summon skill
    if (
      this.actionTab === 'skills' &&
      skill &&
      !this.engine.hasActed &&
      (skill.type === 'summon' || skill.type === 'heal' || (skill.type === 'buff' && (skill.atbDelta ?? 0) >= 0)) &&
      gx === active.gx &&
      gy === active.gy
    ) {
      await this.performSkill(active, skill, gx, gy);
      return;
    }

    // 2. Attack / repel skill on valid target cell (including enemy or destructible obstacle!)
    if (
      this.actionTab === 'skills' &&
      skill &&
      !this.engine.hasActed &&
      (skill.type === 'attack' || (skill.type === 'buff' && (skill.atbDelta ?? 0) < 0))
    ) {
      const targets = this.engine.getSkillTargetCells(active, skill);
      const inRange = targets.some(([tx, ty]) => tx === gx && ty === gy);
      const isArea = (skill.shape && skill.shape !== 'single') || skill.aoe > 0;
      if (inRange && (unitAt?.team === 'enemy' || Boolean(obsAt) || isArea)) {
        await this.performSkill(active, skill, gx, gy);
        return;
      }
    }

    // 3. Move to reachable empty cell (not blocked by unit or obstacle)
    if (!this.engine.hasMoved && !unitAt && !obsAt) {
      const moved = this.engine.moveUnit(active, gx, gy);
      if (moved) this.render();
    }
  }

  private async performBattleItem(actor: CombatUnit, item: BattleItemDef, gx: number, gy: number): Promise<void> {
    const gen = this.sessionGen;
    this.busy = true;
    try {
      this.audio.playUi('consume');
      const res = this.engine.useBattleItem(actor, item, gx, gy);
      this.selectedItemId = null;
      this.actionTab = 'skills';
      this.render();
      if (res.ok) {
        if (this.mapOverlay) {
          void this.mapOverlay.playAttackEffect(actor.id, [[gx, gy]], 'heal', res.events);
        } else {
          this.spawnVfx(gx, gy, 'heal');
          this.showFloatingEvents(res.events);
        }
      }
      await this.delay(450);
    } finally {
      if (gen === this.sessionGen) {
        this.busy = false;
        this.checkEndBanner();
        this.render();
      }
    }
    if (gen === this.sessionGen && this.isOpen && this.engine.outcome === 'ongoing' && actor.team === 'player' && this.engine.hasActed) {
      await this.handleEndTurn();
    }
  }

  private async performHiddenWeapon(actor: CombatUnit, item: BattleItemDef, gx: number, gy: number): Promise<void> {
    const gen = this.sessionGen;
    this.busy = true;
    try {
      this.audio.play('skill102.wav', 0.6);
      await this.playUnitAnim(actor, 'attack');
      if (gen !== this.sessionGen || !this.isOpen) return;
      const mastery = this.resourcesProvider?.getHiddenWeaponMastery?.() ?? 0;
      const res = this.engine.useHiddenWeapon(actor, item, gx, gy, mastery);
      this.selectedHidWepId = null;
      this.actionTab = 'skills';
      this.render();
      if (res.ok) {
        const vfx = parseItemCombatAction(item).vfx;
        if (this.mapOverlay) {
          void this.mapOverlay.playAttackEffect(actor.id, res.hitCells, vfx, res.events);
        } else {
          for (const [fx, fy] of res.hitCells.slice(0, 6)) this.spawnVfx(fx, fy, vfx);
          this.showFloatingEvents(res.events);
        }
        if (res.events.some((e) => !e.isDodge && e.amount > 0)) this.shakeArena();
      }
      await this.delay(480);
    } finally {
      if (gen === this.sessionGen) {
        this.busy = false;
        this.checkEndBanner();
        this.render();
      }
    }
    if (gen === this.sessionGen && this.isOpen && this.engine.outcome === 'ongoing' && actor.team === 'player' && this.engine.hasActed) {
      await this.handleEndTurn();
    }
  }

  private async performSwornCombo(actor: CombatUnit, combo: SwornComboMove, gx: number, gy: number): Promise<void> {
    const gen = this.sessionGen;
    this.busy = true;
    try {
      this.audio.play('skill102.wav', 0.7);
      await this.playUnitAnim(actor, 'skill');
      if (gen !== this.sessionGen || !this.isOpen) return;
      const res = this.engine.useSwornCombo(actor.id, combo, gx, gy);
      this.selectedComboId = null;
      this.actionTab = 'skills';
      this.render();
      if (res.ok) {
        if (this.mapOverlay) {
          if (res.partnerUnitId) {
            const partner = this.engine.units.find((u) => u.id === res.partnerUnitId);
            if (partner) void this.mapOverlay.playAttackEffect(partner.id, [[partner.gx, partner.gy]], 'gold', []);
          }
          void this.mapOverlay.playAttackEffect(actor.id, res.hitCells, combo.vfx, res.events);
        } else {
          if (res.partnerUnitId) {
            const partner = this.engine.units.find((u) => u.id === res.partnerUnitId);
            if (partner) this.spawnVfx(partner.gx, partner.gy, 'gold');
          }
          for (const [fx, fy] of res.hitCells.slice(0, 6)) this.spawnVfx(fx, fy, combo.vfx);
          this.showFloatingEvents(res.events);
        }
        this.shakeArena();
      }
      await this.delay(540);
    } finally {
      if (gen === this.sessionGen) {
        this.busy = false;
        this.checkEndBanner();
        this.render();
      }
    }
    if (gen === this.sessionGen && this.isOpen && this.engine.outcome === 'ongoing' && actor.team === 'player' && this.engine.hasActed) {
      await this.handleEndTurn();
    }
  }

  private async presentImpacts(actor: CombatUnit, skill: SkillDef | undefined, role: VfxRole,
    cells: Array<[number, number]>, events: DamageEvent[]): Promise<void> {
    const gen = this.sessionGen;
    const active = () => gen === this.sessionGen && this.isOpen;
    const impact = async (source: CombatUnit, hits: DamageEvent[], tiles: Array<[number, number]>, fx: VfxRole) => {
      for (const layer of impactLayers(tiles, hits, fx)) {
        if (this.mapOverlay) void this.mapOverlay.playAttackEffect(source.id, layer.cells, layer.role, layer.events);
        else {
          for (const [x, y] of layer.cells) this.spawnVfx(x, y, layer.role);
          this.showFloatingEvents(layer.events);
        }
      }
      const struck = new Set(hits.filter(e => !e.isHeal && !e.isShield && !e.isDodge &&
        !e.isObstacleHit && e.amount > 0).map(e => e.unitId));
      if (struck.size) this.shakeArena();
      const reactions = this.engine.units.filter(u => struck.has(u.id) && u.alive);
      // The DOM renderer shares one frame timer. Pixi has one animator per unit.
      await Promise.all((this.mapOverlay ? reactions : reactions.slice(0, 1)).map(u => this.playUnitAnim(u, 'hit')));
    };
    await impact(actor, events.filter(e => !e.isFollowUp && !e.isCounter), cells, role);
    for (const ev of events) {
      if (!active()) return;
      if (!ev.isFollowUp && !ev.isCounter) continue;
      const source = ev.isCounter ? this.engine.units.find(u => u.id === ev.sourceUnitId) : actor;
      if (source) {
        this.audio.play(ev.isCounter ? 'skill101.wav' : skill?.sfx || 'skill101.wav', 0.5);
        await this.playUnitAnim(source, ev.isCounter ? 'attack' : skill?.anim ?? 'attack',
          ev.isCounter ? undefined : skill?.sourceKungfuId);
      }
      if (!active()) return;
      await impact(source ?? actor, [ev], [[ev.gx, ev.gy]], ev.vfxRole ?? role);
    }
  }

  private async performSkill(actor: CombatUnit, skill: SkillDef, tx: number, ty: number): Promise<void> {
    const gen = this.sessionGen;
    this.busy = true;
    try {
      this.audio.play(skill.sfx, 0.6);

      await this.playUnitAnim(actor, skill.anim, skill.sourceKungfuId);
      if (gen !== this.sessionGen || !this.isOpen) return;

      const { events, hitCells } = this.engine.useSkill(actor, skill, tx, ty);
      this.render();

      const cellsToFx = hitCells.length > 0 ? hitCells : [[tx, ty] as [number, number]];
      await this.presentImpacts(actor, skill, skill.vfx, cellsToFx, events);
      await this.delay(520);
    } finally {
      if (gen === this.sessionGen) {
        this.busy = false;
        this.checkEndBanner();
        this.render();
      }
    }

    if (gen === this.sessionGen && this.isOpen && this.engine.outcome === 'ongoing' && actor.team === 'player' && this.engine.hasActed) {
      await this.handleEndTurn();
    }
  }

  private async handleEndTurn(): Promise<void> {
    if (this.busy || this.engine.outcome !== 'ongoing' || this.engine.phase !== 'battle') return;
    const gen = this.sessionGen;
    this.busy = true;
    try {
      const dotEvents = this.engine.endTurn();
      if (dotEvents.length) this.showFloatingEvents(dotEvents);
      this.checkEndBanner();
    } finally {
      if (gen === this.sessionGen) {
        this.busy = false;
        this.render();
      }
    }
    if (gen === this.sessionGen && this.isOpen && this.engine.outcome === 'ongoing') {
      await this.maybeRunEnemyTurn();
    }
  }

  private async maybeRunEnemyTurn(): Promise<void> {
    const gen = this.sessionGen;
    try {
      while (gen === this.sessionGen && this.isOpen && this.engine.outcome === 'ongoing' && this.engine.phase === 'battle') {
        const unit = this.engine.activeUnit;
        if (!unit) {
          this.busy = true;
          this.render();
          const dotEvents = this.engine.endTurn();
          if (dotEvents.length) this.showFloatingEvents(dotEvents);
          this.checkEndBanner();
          this.busy = false;
          this.render();
          if (!this.engine.activeUnit && this.engine.outcome === 'ongoing') {
            break;
          }
          continue;
        }

        if (unit.team === 'player' && this.engine.hasActed) {
          this.busy = true;
          this.render();
          await this.delay(520);
          if (gen !== this.sessionGen || !this.isOpen) break;
          const dotEvents = this.engine.endTurn();
          if (dotEvents.length) this.showFloatingEvents(dotEvents);
          this.checkEndBanner();
          this.busy = false;
          this.render();
          continue;
        }

        if (unit.team === 'player') {
          if (!this.autoBattle && !unit.isAllyNpc) break;
          if (unit.isAllyNpc && unit.controllable) break;
          this.busy = true;
          this.render();
          await this.delay(300);
          if (gen !== this.sessionGen || !this.isOpen) break;
          if (this.engine.outcome !== 'ongoing' || this.engine.phase !== 'battle' || this.engine.activeUnit !== unit) {
            this.busy = false;
            continue;
          }
          const enemies = this.engine.units.filter((u) => u.alive && u.team === 'enemy');
          if (enemies.length === 0) {
            this.busy = false;
            this.render();
            break;
          }
          const target = enemies.sort(
            (a, b) =>
              Math.hypot(a.gx - unit.gx, a.gy - unit.gy) -
              Math.hypot(b.gx - unit.gx, b.gy - unit.gy),
          )[0];

          const unitSkills = unit.skills && unit.skills.length > 0 ? unit.skills : this.skills;
          const healSkill = unitSkills.find(
            (s) =>
              s.type === 'heal' &&
              unit.mp >= this.getEffectiveMpCost(unit, s) &&
              (unit.cooldowns[s.id] ?? 0) <= 0 &&
              !this.isSkillSilenced(unit, s),
          );
          if (healSkill && unit.hp < unit.maxHp * 0.45 && !this.engine.hasActed) {
            this.busy = false;
            await this.performSkill(unit, healSkill, unit.gx, unit.gy);
            return;
          }

          const usable = unitSkills.filter(
            (s) =>
              s.type === 'attack' &&
              unit.mp >= this.getEffectiveMpCost(unit, s) &&
              (unit.cooldowns[s.id] ?? 0) <= 0 &&
              !this.isSkillSilenced(unit, s),
          );
          const bestSkill = usable.length > 0
            ? [...usable].sort((a, b) => b.power - a.power)[0]
            : null;
          const desiredRange = bestSkill ? bestSkill.range : Math.max(1, unit.attackRange);
          const dist = Math.abs(target.gx - unit.gx) + Math.abs(target.gy - unit.gy);
          if (dist > desiredRange && !this.engine.hasMoved) {
            const cells = this.engine.getReachableCells(unit);
            if (cells.length > 0) {
              cells.sort(
                (a, b) =>
                  Math.abs(a[0] - target.gx) +
                  Math.abs(a[1] - target.gy) -
                  (Math.abs(b[0] - target.gx) + Math.abs(b[1] - target.gy)),
              );
              this.engine.moveUnit(unit, cells[0][0], cells[0][1]);
              this.render();
              await this.delay(220);
              if (gen !== this.sessionGen || !this.isOpen) break;
            }
          }
          const distAfter = Math.abs(target.gx - unit.gx) + Math.abs(target.gy - unit.gy);
          if (
            bestSkill &&
            distAfter <= bestSkill.range &&
            !this.engine.hasActed &&
            unit.mp >= this.getEffectiveMpCost(unit, bestSkill) &&
            (unit.cooldowns[bestSkill.id] ?? 0) <= 0
          ) {
            this.busy = false;
            await this.performSkill(unit, bestSkill, target.gx, target.gy);
            return;
          }
          const dotEvents = this.engine.endTurn();
          if (dotEvents.length) this.showFloatingEvents(dotEvents);
          this.checkEndBanner();
          this.busy = false;
          this.render();
          continue;
        }

        this.busy = true;
        this.render();
        await this.delay(380);
        if (gen !== this.sessionGen || !this.isOpen) break;

        const enemy = this.engine.activeUnit;
        if (!enemy) {
          this.busy = false;
          if (this.engine.outcome === 'ongoing' && this.engine.phase === 'battle') {
            continue;
          }
          break;
        }
        if (!this.engine.hasActed) {
          const { events, hitCells, vfxRole, skill } = this.engine.runEnemyAI(enemy);
          if (events.length > 0) {
            this.audio.play(skill?.sfx || 'skill101.wav', 0.5);
            await this.playUnitAnim(enemy, skill?.anim ?? 'attack', skill?.sourceKungfuId);
            if (gen !== this.sessionGen || !this.isOpen) break;
            this.render();
            await this.presentImpacts(enemy, skill, vfxRole, hitCells.slice(0, 4), events);
            if (gen !== this.sessionGen || !this.isOpen) break;
          } else {
            this.render();
            if (events.length > 0) this.showFloatingEvents(events);
          }
          this.checkEndBanner();
        }

        if (this.engine.outcome !== 'ongoing') {
          this.busy = false;
          this.render();
          break;
        }

        await this.delay(460);
        if (gen !== this.sessionGen || !this.isOpen) break;
        const dotEvents = this.engine.endTurn();
        if (dotEvents.length) this.showFloatingEvents(dotEvents);
        this.checkEndBanner();
        this.busy = false;
        this.render();
      }
    } finally {
      if (gen === this.sessionGen) {
        this.busy = false;
        if (this.isOpen) {
          this.checkEndBanner();
          this.render();
        }
      }
    }
  }

  private checkEndBanner(): void {
    if (this.engine.outcome === 'ongoing' || this.outcomeReported) return;
    this.outcomeReported = true;
    this.autoBattle = false;
    this.resultBanner.hidden = false;
    this.resultBanner.style.zIndex = '100';
    document.getElementById('cbt-finish')?.focus?.({ preventScroll: true });
    const enc = this.engine.encounter!;

    if (this.engine.outcome === 'victory') {
      this.audio.play('battleWin.wav', 0.65);
      const extraSilver = this.engine.brokenObstacleDrops.reduce((s, d) => s + (d.silver ?? 0), 0);
      const rolledLoots: string[] = [...(enc.loots ?? [])];
      if (enc.randomLoots && enc.randomLoots.length > 0 && (enc.randomLootChance ?? 0) > 0) {
        if (Math.random() < (enc.randomLootChance ?? 0)) {
          const picked = enc.randomLoots[Math.floor(Math.random() * enc.randomLoots.length)];
          const itemId = typeof picked === 'string' ? picked : picked?.id;
          const count = typeof picked === 'string' ? 1 : Math.max(1, picked?.count ?? 1);
          for (let c = 0; c < count; c++) {
            if (itemId) rolledLoots.push(itemId);
          }
        }
      }
      this.resultTitle.textContent = 'ĐẠI THẮNG!';
      this.resultTitle.className = 'cbt-res-win';
      this.resultSub.textContent = `Nhận +${enc.rewardExp} Kinh nghiệm · +${enc.rewardSilver + extraSilver} Lượng bạc`;
      const result: CombatResult = {
        status: 'victory',
        encounterId: enc.id,
        rewardExp: enc.rewardExp,
        rewardSilver: enc.rewardSilver + extraSilver,
        encounterName: enc.name,
        kfExpBonus: enc.kfExpBonus,
        loots: rolledLoots,
        condIndex: this.engine.outcomeConditionIndex,
        hidden: this.engine.outcomeHidden,
        brokenObstacleDrops: [...this.engine.brokenObstacleDrops],
      };
      this.onVictory(result);
      this.pendingBattleEndCb?.(result, {
        loots: rolledLoots,
        condIndex: this.engine.outcomeConditionIndex,
        hidden: this.engine.outcomeHidden,
      });
      this.pendingBattleEndCb = undefined;
    } else {
      this.audio.play('battleFailed.wav', 0.65);
      this.resultTitle.textContent = 'TRỌNG THƯƠNG BẠI TRẬN';
      this.resultTitle.className = 'cbt-res-lose';
      this.resultSub.textContent = 'Kết thúc trận để tiếp tục hành trình.';
      this.pendingBattleEndCb?.(
        { status: 'defeat' },
        {
          condIndex: this.engine.outcomeConditionIndex,
          hidden: this.engine.outcomeHidden,
        },
      );
      this.pendingBattleEndCb = undefined;
    }
  }

  private playUnitAnim(unit: CombatUnit, kind: 'attack' | 'skill' | 'hit' | 'die', kungfuId?: string): Promise<void> {
    const action = kungfuAction(kungfuId);
    if (this.mapOverlay) {
      return this.mapOverlay.playUnitAnim(unit.id, kind, action);
    }
    return new Promise((resolve) => {
      if (!this.gridEl) {
        resolve();
        return;
      }
      const m = unit.sprite.match(/\/([ZB]?)(\d+(?:-\d+)?)(?:_|\.png)/i);
      const charId = m?.[2] ?? '100';
      const clip = (action && getClipMeta(charId, 'Z', action)) ?? getClipMeta(charId, 'Z', kind) ?? getClipMeta(charId, 'Z', 'attack');
      const img = this.gridEl.querySelector(`[data-unit="${unit.id}"] img`) as HTMLImageElement | null;
      if (!img || !clip || clip.f.length === 0) {
        resolve();
        return;
      }
      const gen = this.sessionGen;
      const intervalMs = Math.max(36, Math.round(1000 / Math.max(4, clip.sr * 1.9)));
      let frame = 0;
      window.clearInterval(this.animFrameTimer);
      this.animFrameTimer = window.setInterval(() => {
        if (gen !== this.sessionGen) {
          window.clearInterval(this.animFrameTimer);
          resolve();
          return;
        }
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

  private spawnVfx(gx: number, gy: number, vfx: VfxRole): void {
    if (this.mapOverlay) {
      void this.mapOverlay.playAttackEffect('', [[gx, gy]], vfx, []);
      return;
    }
    if (!this.gridEl) return;
    const cell = this.gridEl.querySelector(`[data-cell="${gx},${gy}"]`) as HTMLElement | null;
    if (!cell) return;
    const roleKey = vfx === 'wave' ? 'qi_wave' : vfx;
    const seqId = this.vfxManifest?.roles[roleKey] ?? this.vfxManifest?.roles['slash'];
    const seq = seqId ? this.vfxManifest?.sequences[seqId] : null;
    const frames = seq?.frames ?? [];

    const fx = document.createElement('div');
    fx.className = `cbt-vfx cbt-vfx-${vfx}`;
    fx.style.position = 'absolute';
    fx.style.inset = '-32%';
    fx.style.pointerEvents = 'none';
    fx.style.zIndex = '25';
    fx.style.display = 'flex';
    fx.style.alignItems = 'center';
    fx.style.justifyContent = 'center';

    if (frames.length > 0) {
      const img = document.createElement('img');
      img.src = frames[0];
      img.alt = '';
      img.style.width = '100%';
      img.style.height = '100%';
      img.style.objectFit = 'contain';
      img.style.imageRendering = 'pixelated';
      img.style.filter = 'drop-shadow(0 0 8px rgba(255,215,120,0.45))';
      fx.appendChild(img);
      cell.appendChild(fx);

      let idx = 1;
      const timer = window.setInterval(() => {
        if (idx >= frames.length || !fx.isConnected) {
          window.clearInterval(timer);
          fx.remove();
          return;
        }
        img.src = frames[idx++];
      }, 46);
    } else {
      fx.style.background =
        'radial-gradient(circle, rgba(255,235,160,0.85) 0%, rgba(255,110,60,0.45) 45%, transparent 72%)';
      cell.appendChild(fx);
      window.setTimeout(() => fx.remove(), 420);
    }
  }

  private showFloatingEvents(events: DamageEvent[]): void {
    if (this.mapOverlay) {
      this.mapOverlay.showFloatingEvents(events);
      return;
    }
    if (!this.gridEl) return;
    events.forEach((e, i) => {
      const cell = this.gridEl?.querySelector(`[data-cell="${e.gx},${e.gy}"]`) as HTMLElement | null;
      if (!cell) return;
      const pop = document.createElement('div');
      pop.className = 'cbt-float';
      pop.style.transform = `translateY(${-i * 18}px)`;
      if (e.isHeal) {
        pop.classList.add('heal');
        pop.textContent = e.text ?? `+${e.amount} HP`;
      } else if (e.isShield) {
        pop.classList.add('shield');
        pop.textContent = e.text ?? `+${e.amount}`;
      } else if (e.isDodge) {
        pop.classList.add('shield');
        pop.textContent = 'NÉ TRÁNH!';
      } else if (e.isStun) {
        pop.classList.add('dot');
        pop.textContent = e.text ?? '💫 CHOÁNG!';
      } else if (e.isCounter) {
        pop.classList.add('crit');
        pop.textContent = e.text ?? `⚡ Phản kích -${e.amount}`;
      } else if (e.text) {
        pop.classList.add('dot');
        pop.textContent = e.text;
      } else {
        if (e.isCrit || e.isBackstab) pop.classList.add('crit');
        const prefix = e.isBackstab ? '⚡ Tập hậu ' : e.isBlock ? '🛡 Đỡ ' : '';
        pop.textContent = `${prefix}-${e.amount}${e.isCrit ? '!' : ''}`;
      }
      cell.appendChild(pop);
      window.setTimeout(() => pop.remove(), 1100);
    });
  }

  private shakeArena(): void {
    if (!this.gridEl) return;
    this.gridEl.classList.remove('shake');
    void this.gridEl.offsetWidth;
    this.gridEl.classList.add('shake');
  }

  private renderFormationPanel(): void {
    if (!this.formationPanelEl) return;
    if (this.engine.phase !== 'formation' || !this.engine.battleSetup) {
      this.formationPanelEl.hidden = true;
      return;
    }
    this.formationPanelEl.hidden = false;
    const setup = this.engine.battleSetup;
    const selectedSet = new Set(this.engine.selectedRosterIds);
    const combos = this.engine.getAvailableSwornCombos();

    const cardsHtml = setup.selectionPool
      .map((m) => {
        const picked = selectedSet.has(m.id);
        const forced = this.engine.forceMemberIds.includes(m.id);
        const auraTxt = m.auras && m.auras.length > 0 ? ` · ✦${m.auras.length}` : '';
        return `<button type="button" class="cbt-form-card${picked ? ' picked' : ''}${forced ? ' forced' : ''}" data-member="${escaped(m.id)}">
          <span>${forced ? '🔒' : picked ? '✔' : '+'}</span>
          <strong>${escaped(m.name)}</strong>
          <small>HP ${m.maxHp} · ATK ${m.atk}${auraTxt}</small>
        </button>`;
      })
      .join('');

    this.formationPanelEl.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">
        <div>
          <strong style="color:#f7dfa3">🛡️ Bố Trận Trước Chiến Đấu</strong>
          <small style="color:#b5aa90;margin-left:8px">Đã chọn ${this.engine.selectedRosterIds.length}/${this.engine.maxMembers} (tối thiểu ${this.engine.minSelect}) · Bấm vào nhân vật trên ô xanh để đổi vị trí</small>
        </div>
        <button type="button" id="cbt-start-battle-btn" class="btn btn-accent">⚔ Khai Chiến</button>
      </div>
      <div class="cbt-formation-roster">${cardsHtml}</div>
      ${combos.length > 0 ? `<div style="font-size:12px;color:#ffe08a">🌟 Hợp kích khả dụng: ${combos.map((c) => `<strong>${escaped(c.name)}</strong> (${escaped(c.actorNames.join(' + '))})`).join(' · ')}</div>` : ''}
    `;

    this.formationPanelEl.querySelectorAll<HTMLButtonElement>('[data-member]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.member!;
        this.engine.toggleFormationMember(id);
        this.render();
      });
    });
    this.formationPanelEl.querySelector('#cbt-start-battle-btn')?.addEventListener('click', () => {
      this.confirmFormationStart();
    });
  }

  private renderActionTabsAndBar(active: CombatUnit | null, isPlayerTurn: boolean): void {
    const combos = this.engine.getAvailableSwornCombos();
    if (this.actionTabBar) {
      this.actionTabBar.hidden = this.engine.phase === 'formation';
      this.actionTabBar.querySelectorAll<HTMLButtonElement>('.cbt-mode-tab').forEach((btn) => {
        const id = btn.dataset.tab as CombatActionTab;
        btn.classList.toggle('active', this.actionTab === id);
        if (id === 'combo') {
          btn.classList.toggle('combo-ready', combos.length > 0);
          btn.textContent = combos.length > 0 ? `🌟 Hợp kích (${combos.length})` : '🌟 Hợp kích';
        }
      });
    }

    this.skillBar.replaceChildren();
    if (this.engine.phase === 'formation') {
      const hint = document.createElement('div');
      hint.style.fontSize = '12.5px';
      hint.style.color = '#d8cfb8';
      hint.textContent = 'Chọn đồng đội tham chiến & sắp xếp vị trí trong vùng xanh, sau đó nhấn "Khai Chiến".';
      this.skillBar.appendChild(hint);
      return;
    }

    if (this.actionTab === 'skills') {
      const skill = this.selectedSkill;
      this.skills.forEach((s, idx) => {
        const btn = document.createElement('button');
        btn.className = 'skill-btn';
        const cd = active?.cooldowns[s.id] ?? 0;
        const effCost = this.getEffectiveMpCost(active, s);
        const noMp = (active?.mp ?? 0) < effCost;
        const silenced = active ? this.isSkillSilenced(active, s) : false;
        if (s.id === skill?.id) btn.classList.add('selected');
        btn.disabled = !isPlayerTurn || this.engine.hasActed || cd > 0 || noMp || silenced || this.busy;
        btn.title = silenced ? `${s.desc} (Bị Phong Chiêu)` : s.desc;
        const shapeTxt = s.type === 'attack' || (s.type === 'buff' && (s.atbDelta ?? 0) < 0)
          ? SHAPE_LABEL[s.shape ?? (s.aoe > 0 ? 'diamond' : 'single')]
          : s.type === 'summon'
            ? 'Triệu hồi'
            : 'Bản thân';
        btn.innerHTML = `
          <span class="sk-key">${idx + 1}</span>
          <strong>${escaped(s.name)}</strong>
          <small>${shapeTxt} · ${effCost > 0 ? `${effCost} Nội lực` : 'Miễn phí'}${cd > 0 ? ` · Hồi ${cd}` : ''}</small>
        `;
        btn.addEventListener('click', () => this.selectSkill(s.id));
        this.skillBar.appendChild(btn);
      });
      return;
    }

    if (this.actionTab === 'items') {
      const items = this.getUsableBattleItems();
      if (items.length === 0) {
        const empty = document.createElement('div');
        empty.style.fontSize = '12px';
        empty.style.color = '#b5aa90';
        empty.textContent = 'Không có đan dược / vật phẩm chiến đấu trong hành trang.';
        this.skillBar.appendChild(empty);
        return;
      }
      for (const it of items) {
        const parsed = parseItemCombatAction(it);
        const btn = document.createElement('button');
        btn.className = 'skill-btn';
        if (this.selectedItemId === it.id) btn.classList.add('selected');
        btn.disabled = !isPlayerTurn || this.engine.hasActed || this.busy;
        btn.title = it.desc || it.name;
        const effTxt = [
          parsed.healHp > 0 ? `+${parsed.healHp} HP` : '',
          parsed.restoreMp > 0 ? `+${parsed.restoreMp} MP` : '',
          parsed.cures.length > 0 ? 'Giải độc' : '',
        ].filter(Boolean).join(' · ') || 'Hỗ trợ';
        btn.innerHTML = `
          <strong>${escaped(it.name)} (×${it.qty ?? 1})</strong>
          <small>${effTxt}</small>
        `;
        btn.addEventListener('click', () => {
          if (!active) return;
          if (this.selectedItemId === it.id) {
            void this.performBattleItem(active, it, active.gx, active.gy);
          } else {
            this.selectedItemId = it.id;
            this.render();
          }
        });
        this.skillBar.appendChild(btn);
      }
      return;
    }

    if (this.actionTab === 'hidwep') {
      const hidWeps = this.getHiddenWeapons();
      if (hidWeps.length === 0) {
        const empty = document.createElement('div');
        empty.style.fontSize = '12px';
        empty.style.color = '#b5aa90';
        empty.textContent = 'Chưa có ám khí (Phi tiêu, Tụ tiễn, Vôi phấn...) trong hành trang.';
        this.skillBar.appendChild(empty);
        return;
      }
      for (const it of hidWeps) {
        const parsed = parseItemCombatAction(it);
        const btn = document.createElement('button');
        btn.className = 'skill-btn';
        if (this.selectedHidWepId === it.id) btn.classList.add('selected');
        btn.disabled = !isPlayerTurn || this.engine.hasActed || this.busy;
        btn.title = it.desc || it.name;
        btn.innerHTML = `
          <strong>🎯 ${escaped(it.name)} (×${it.qty ?? 1})</strong>
          <small>Tầm ${parsed.range} · ${SHAPE_LABEL[parsed.shape]} ${parsed.debuff ? `· ${parsed.debuff.name}` : ''}</small>
        `;
        btn.addEventListener('click', () => {
          this.selectedHidWepId = it.id;
          this.render();
        });
        this.skillBar.appendChild(btn);
      }
      return;
    }

    if (this.actionTab === 'summon') {
      const opts = this.getSummonOptions();
      if (opts.length === 0) {
        const empty = document.createElement('div');
        empty.style.fontSize = '12px';
        empty.style.color = '#b5aa90';
        empty.textContent = 'Không có thú cưng hoặc phân thân khả dụng để triệu hồi.';
        this.skillBar.appendChild(empty);
        return;
      }
      for (const spec of opts) {
        const btn = document.createElement('button');
        btn.className = 'skill-btn';
        btn.disabled = !isPlayerTurn || this.engine.hasActed || this.busy;
        btn.innerHTML = `
          <strong>🐾 ${escaped(spec.name)}</strong>
          <small>HP ${spec.maxHp} · ATK ${spec.atk}${spec.durationTurns ? ` · ${spec.durationTurns} lượt` : ''}</small>
        `;
        btn.addEventListener('click', () => {
          if (!active) return;
          const summoned = this.engine.summonUnit(active.id, spec);
          if (summoned) {
            this.engine.hasActed = true;
            this.audio.playUi('win');
            this.spawnVfx(summoned.gx, summoned.gy, 'gold');
            this.actionTab = 'skills';
            this.render();
            void this.handleEndTurn();
          }
        });
        this.skillBar.appendChild(btn);
      }
      return;
    }

    if (this.actionTab === 'combo') {
      if (combos.length === 0) {
        const empty = document.createElement('div');
        empty.style.fontSize = '12px';
        empty.style.color = '#b5aa90';
        empty.textContent = 'Cần 2 đồng đội Kết Nghĩa hoặc Tổ Hợp trong tầm 4 ô và đủ Nội lực để Hợp Kích.';
        this.skillBar.appendChild(empty);
        return;
      }
      for (const c of combos) {
        const btn = document.createElement('button');
        btn.className = 'skill-btn';
        if (this.selectedComboId === c.comboId) btn.classList.add('selected');
        const noMp = (active?.mp ?? 0) < c.mpCost;
        btn.disabled = !isPlayerTurn || this.engine.hasActed || noMp || this.busy;
        btn.title = c.desc;
        btn.innerHTML = `
          <strong>🌟 ${escaped(c.name)}</strong>
          <small>${escaped(c.actorNames.join(' + '))} · ${c.mpCost} Nội lực</small>
        `;
        btn.addEventListener('click', () => {
          this.selectedComboId = c.comboId;
          this.render();
        });
        this.skillBar.appendChild(btn);
      }
    }
  }

  private render(): void {
    const active = this.engine.activeUnit;
    const skill = this.selectedSkill;
    const isFormation = this.engine.phase === 'formation';
    const isPlayerTurn = !isFormation && active?.team === 'player' && this.engine.outcome === 'ongoing';

    this.roundEl.textContent = isFormation
      ? 'Chuẩn Bị Đội Hình'
      : `Hiệp ${this.engine.round} · Thanh Tập Khí`;
    if (isPlayerTurn && !this.engine.hasMoved && !this.autoBattle) {
      this.roundEl.textContent += ' · Chuột phải đi · Chuột trái dùng chiêu';
    }
    this.btnEndTurn.disabled = !isPlayerTurn || this.busy;
    if (this.btnFlee) {
      this.btnFlee.disabled = (!isFormation && (!isPlayerTurn || this.busy)) || !this.engine.couldRetreat;
      this.btnFlee.title = this.engine.couldRetreat
        ? 'Thử khinh công rút lui khỏi trận đấu'
        : 'Trận chiến này không thể rút lui';
    }

    this.renderFormationPanel();

    // 1. ATB / Tập khí Timeline Strip
    this.turnStrip.replaceChildren();
    for (const item of this.engine.getTimelinePreview(7)) {
      const { unit: u, pct, isCurrent } = item;
      const chip = document.createElement('div');
      chip.className = `turn-chip ${u.team}${isCurrent ? ' active' : ''}`;
      chip.innerHTML = `<span>${escaped(u.name)}</span> <small style="opacity:.82;margin-left:4px">${isCurrent ? '⚡100%' : `${pct}%`}</small>`;
      this.turnStrip.appendChild(chip);
    }

    // 2. Hero stats bar + Active Aura badges
    const hero = this.engine.units.find((u) => u.id === 'hero');
    if (hero) {
      const buffsHtml = hero.buffs
        .map(
          (b) =>
            `<span class="buff-pill ${b.id === 'atk_up' || b.id === 'def_up' || b.id === 'spd_up' || b.id === 'crit_up' ? 'buff-good' : 'buff-bad'}">${escaped(b.name)} (${b.remaining})</span>`,
        )
        .join('');
      const mod = hero.auraModifiers;
      const auraSummary = mod && (mod.atkPct || mod.defPct || mod.spdPct || mod.critPct)
        ? `<span class="cbt-aura-tag">✦ Hào quang: ${mod.atkPct ? `Công ${mod.atkPct > 0 ? '+' : ''}${Math.round(mod.atkPct * 100)}% ` : ''}${mod.defPct ? `Thủ ${mod.defPct > 0 ? '+' : ''}${Math.round(mod.defPct * 100)}% ` : ''}${mod.spdPct ? `Tốc ${mod.spdPct > 0 ? '+' : ''}${Math.round(mod.spdPct * 100)}%` : ''}</span>`
        : '';
      this.heroStatsEl.innerHTML = `
        <span><strong>${escaped(hero.name)}</strong></span>
        <span class="stat-hp">HP ${hero.hp}/${hero.maxHp}</span>
        <span class="stat-mp">Nội lực ${hero.mp}/${hero.maxMp}</span>
        ${hero.shield > 0 ? `<span class="stat-shield">Giáp ${hero.shield}</span>` : ''}
        <span style="opacity:.8;font-size:11px">⚡ Tập hậu sau lưng +25% ST</span>
        ${auraSummary}
        ${buffsHtml}
      `;
    }

    // 3. Tactical 7x5 Grid
    const moveSet = new Set<string>();
    const targetSet = new Set<string>();
    const aoeSet = new Set<string>();
    const formationSlotSet = new Set(
      isFormation ? this.engine.formationSlots.map(([fx, fy]) => `${fx},${fy}`) : [],
    );

    if (isPlayerTurn && active) {
      for (const [x, y] of this.engine.getReachableCells(active)) moveSet.add(`${x},${y}`);

      if (this.actionTab === 'skills' && skill) {
        for (const [x, y] of this.engine.getSkillTargetCells(active, skill)) targetSet.add(`${x},${y}`);
        if (this.hoveredCell && targetSet.has(`${this.hoveredCell[0]},${this.hoveredCell[1]}`)) {
          const affected = this.engine.getAffectedCells(active, this.hoveredCell[0], this.hoveredCell[1], skill);
          if (affected.length > 1) {
            for (const [x, y] of affected) aoeSet.add(`${x},${y}`);
          }
        }
      } else if (this.actionTab === 'hidwep' && this.selectedHidWepId && !this.engine.hasActed) {
        const hw = this.getHiddenWeapons().find((i) => i.id === this.selectedHidWepId);
        if (hw) {
          const parsed = parseItemCombatAction(hw);
          for (let x = 0; x < GRID_COLS; x++) {
            for (let y = 0; y < GRID_ROWS; y++) {
              const d = manhattan(active.gx, active.gy, x, y);
              if (d >= 1 && d <= parsed.range) targetSet.add(`${x},${y}`);
            }
          }
          if (this.hoveredCell && targetSet.has(`${this.hoveredCell[0]},${this.hoveredCell[1]}`)) {
            const affected = this.engine.getAffectedCells(active, this.hoveredCell[0], this.hoveredCell[1], {
              type: 'attack',
              shape: parsed.shape,
              aoe: parsed.aoe,
            });
            if (affected.length > 1) for (const [x, y] of affected) aoeSet.add(`${x},${y}`);
          }
        }
      } else if (this.actionTab === 'combo' && this.selectedComboId && !this.engine.hasActed) {
        const combo = this.engine.getAvailableSwornCombos().find((c) => c.comboId === this.selectedComboId);
        if (combo) {
          for (let x = 0; x < GRID_COLS; x++) {
            for (let y = 0; y < GRID_ROWS; y++) {
              const d = manhattan(active.gx, active.gy, x, y);
              if (d >= 1 && d <= combo.range) targetSet.add(`${x},${y}`);
            }
          }
          if (this.hoveredCell && targetSet.has(`${this.hoveredCell[0]},${this.hoveredCell[1]}`)) {
            const affected = this.engine.getAffectedCells(active, this.hoveredCell[0], this.hoveredCell[1], {
              type: 'attack',
              shape: combo.shape,
              aoe: combo.aoe,
            });
            for (const [x, y] of affected) aoeSet.add(`${x},${y}`);
          }
        }
      } else if (this.actionTab === 'items' && this.selectedItemId && !this.engine.hasActed) {
        for (const u of this.engine.units) {
          if (u.alive && u.team === 'player') targetSet.add(`${u.gx},${u.gy}`);
        }
      }
    }

    if (this.mapOverlay) {
      this.mapOverlay.syncState(
        this.engine,
        moveSet,
        targetSet,
        aoeSet,
        formationSlotSet,
        this.hoveredCell,
        this.selectedFormationUnitId,
      );
      if (this.gridEl) this.gridEl.hidden = true;
    } else if (this.gridEl) {
      this.gridEl.hidden = false;
      this.gridEl.replaceChildren();
      for (let y = 0; y < GRID_ROWS; y++) {
        for (let x = 0; x < GRID_COLS; x++) {
          const key = `${x},${y}`;
          const cell = document.createElement('div');
          cell.className = 'cbt-cell';
          cell.dataset.cell = key;

          if (formationSlotSet.has(key)) cell.classList.add('formation-slot');
          if (moveSet.has(key)) cell.classList.add('can-move');
          if (targetSet.has(key)) {
            const isSupport = this.actionTab === 'items' || (this.actionTab === 'skills' && Boolean(skill) && skill!.type !== 'attack');
            cell.classList.add(isSupport ? 'can-buff' : 'can-atk');
          }
          if (aoeSet.has(key)) cell.classList.add('in-aoe');

          const obs = this.engine.getObstacleAt(x, y);
          const unit = this.engine.getUnitAt(x, y);

          if (obs && !unit) {
            const hpPct = Math.round((obs.hp / obs.maxHp) * 100);
            const wrap = document.createElement('div');
            wrap.className = 'cbt-obstacle';
            wrap.dataset.obstacle = obs.id;
            wrap.innerHTML = `
              <div class="unit-hp-bar"><div class="unit-hp-fill" style="width:${hpPct}%;background:#d8a14a"></div></div>
              <div class="cbt-obstacle-icon">${OBSTACLE_ICON[obs.kind ?? 'crate']}</div>
              <div class="cbt-obstacle-name">${escaped(obs.name)}</div>
            `;
            cell.appendChild(wrap);
          }

          if (unit) {
            if (unit.id === active?.id) cell.classList.add('active-unit');
            if (isFormation && unit.id === this.selectedFormationUnitId) cell.classList.add('formation-selected');
            const wrap = document.createElement('div');
            wrap.className = `cbt-unit ${unit.team}`;
            wrap.dataset.unit = unit.id;

            const hpPct = Math.round((unit.hp / unit.maxHp) * 100);
            const atbPct = Math.min(100, Math.round((unit.atb / 1000) * 100));
            const flipCss = unit.facing === 'W' ? 'transform:scaleX(-1);' : '';
            const backstabHint =
              isPlayerTurn &&
              active &&
              unit.team === 'enemy' &&
              targetSet.has(key) &&
              this.engine.isBackstabPreview(active, x, y);

            const debuffs = unit.buffs
              .map((b) => `<span class="mini-buff ${b.id === 'atk_up' || b.id === 'def_up' || b.id === 'spd_up' || b.id === 'crit_up' ? 'good' : 'bad'}">${escaped(b.name)}</span>`)
              .join('');

            wrap.innerHTML = `
              <div class="unit-hp-bar">
                <div class="unit-hp-fill ${unit.team}" style="width:${hpPct}%"></div>
              </div>
              <div style="width:82%;height:3px;background:rgba(0,0,0,.55);border-radius:2px;margin:1px auto 2px;overflow:hidden">
                <div style="width:${atbPct}%;height:100%;background:#f4cf76"></div>
              </div>
              <img src="${unit.sprite}" alt="${escaped(unit.name)}" style="${flipCss}" />
              <div class="unit-name">${FACING_ARROW[unit.facing]} ${escaped(unit.name)}${unit.auras && unit.auras.length > 0 ? ' ✦' : ''}</div>
              ${backstabHint ? `<div class="unit-buffs"><span class="mini-buff good">⚡ Tập hậu +25%</span></div>` : ''}
              ${debuffs ? `<div class="unit-buffs">${debuffs}</div>` : ''}
            `;
            cell.appendChild(wrap);
          }

          cell.addEventListener('mouseenter', () => {
            if (this.hoveredCell?.[0] === x && this.hoveredCell?.[1] === y) return;
            this.hoveredCell = [x, y];
            if (
              (this.actionTab === 'skills' && skill && ((skill.shape && skill.shape !== 'single') || skill.aoe > 0)) ||
              (this.actionTab === 'hidwep' && this.selectedHidWepId) ||
              (this.actionTab === 'combo' && this.selectedComboId)
            ) {
              this.render();
            }
          });
          cell.addEventListener('contextmenu', (event) => {
            event.preventDefault();
            this.handleMoveClick(x, y);
          });
          cell.addEventListener('click', () => void this.handleCellClick(x, y));

          this.gridEl.appendChild(cell);
        }
      }
    }

    // 4. Action Tabs & Skills / Items / Hidden Weapons / Summons / Sworn Combos
    this.renderActionTabsAndBar(active ?? null, isPlayerTurn);

    // 5. Log
    this.logEl.replaceChildren(
      ...this.engine.logs.slice(0, 8).map((line) => {
        const div = document.createElement('div');
        div.textContent = line;
        return div;
      }),
    );
  }

  private turnSpeed = 1;

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => window.setTimeout(resolve, ms / this.turnSpeed));
  }
}
