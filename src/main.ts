import { NpcCalendar,quarterOfDay } from './world/npcCalendar';
import type { MotionSave } from './world/npcManager';
import './styles.css';
import './roaming.css';
import './menus.css';
import type { MapData, MapIndexEntry, NpcDef, OffsetMap, RoutesGraph } from './types';
import type { EncounterDef, SkillDef } from './combat/types';
import { AudioManager } from './core/audio';
import { CameraController } from './core/camera';
import { CollisionGrid } from './core/collision';
import { worldToGrid } from './core/isoMath';
import { findPath } from './core/pathfinding';
import { HeroProfileSystem } from './core/heroAttributes';
import { KungfuSystem } from './core/kungfuSystem';
import { LifeSkillSystem } from './core/lifeSkills';
import { PlayerState, type ItemDef, type QuestDef } from './core/playerState';
import { cellKey } from './core/isoMath';
import { getPortraitUrl, setPortraitIndex } from './core/portraitResolver';
import { RelationStore } from './core/relations';
import { putSaveSlot, type FullSaveSlot } from './core/saveDB';
import { ForgeSystem } from './core/shopSystem';
import { TimeSystem } from './core/timeSystem';
import { ScenarioVM, type StoryChapter } from './story/scenarioVM';
import { CharacterUI } from './ui/characterUI';
import { CombatUI } from './ui/combatUI';
import { DialogueUI } from './ui/dialogueUI';
import { RelationsUI } from './ui/relationsUI';
import { WorldMapUI } from './ui/worldMapUI';
import { setAnimationClips, setCharactersManifest, type AnimationClipsMap, type CharactersManifest } from './world/animator';
import { HeroController } from './world/hero';
import { NpcManager, type SpawnedNpc } from './world/npcManager';
import { IsoWorldRenderer } from './world/renderer';
import { mountReactShell } from './entry';
import type { IntroCue } from './react/IntroCutscene';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

const gameRoot = $('game-root');
const mapSelect = $<HTMLSelectElement>('map-select');
const coordBadge = $('coord-badge');
const fpsBadge = $('fps-badge');
const zoomBadge = $('zoom-badge');
const statusText = $('status-text');
const toastEl = $('toast');
const gatewayPrompt = $<HTMLButtonElement>('gateway-prompt');
const gatewayPromptText = $('gateway-prompt-text');
const minimapCanvas = $<HTMLCanvasElement>('minimap');
const minimapTitle = $('minimap-title');
const debugLegend = $('debug-legend');

const btnCharacter = $<HTMLButtonElement>('btn-character');
const btnCombat = $<HTMLButtonElement>('btn-combat');
const btnWorldMap = $<HTMLButtonElement>('btn-worldmap');
const btnRelations = $<HTMLButtonElement>('btn-relations');
const btnCollision = $<HTMLButtonElement>('btn-collision');
const btnGhost = $<HTMLButtonElement>('btn-ghost');
const btnFollow = $<HTMLButtonElement>('btn-follow');
const btnFit = $<HTMLButtonElement>('btn-fit');
const btnZoomIn = $<HTMLButtonElement>('btn-zoom-in');
const btnZoomOut = $<HTMLButtonElement>('btn-zoom-out');

const loadingOverlay = $('loading-overlay');
const loadingTitle = $('loading-title');
const loadingDetail = $('loading-detail');
const loadingBarFill = $('loading-bar-fill');

const hero = new HeroController();
const camera = new CameraController();
const renderer = new IsoWorldRenderer(hero);
const relations = new RelationStore();
const player = new PlayerState();
const heroProfile = new HeroProfileSystem();
const lifeSkills = new LifeSkillSystem();
const kungfu = new KungfuSystem();
const forge = new ForgeSystem();
const timeSystem = new TimeSystem();
const scenario = new ScenarioVM();
const npcManager = new NpcManager();
const audio = new AudioManager();

let allItems: ItemDef[] = [];

let offsets: OffsetMap = {};
let mapsIndex: MapIndexEntry[] = [];
let routes: RoutesGraph = {};
let allNpcs: NpcDef[] = [];
let calendar:NpcCalendar;
let loadingMap=false;
let lastSchedule='';
let resumeMotion:MotionSave={};
let accessible=new Set<number>();

function syncResidents():void {
  if(!currentMap || !collision || !calendar) return;
  const q=quarterOfDay(timeSystem.hour);
  const signature=[currentMap.id,q,...heroProfile.partyIds].join('/');
  if(signature===lastSchedule) return;
  lastSchedule=signature;
  allNpcs=calendar.directory(q);
  const available=new Set(accessible);
  available.delete(cellKey(hero.a,hero.b));
  npcManager.sync(currentMap.id,calendar.residents(currentMap.id,q,heroProfile.partyIds),collision,renderer.entityLayer,relations,available,resumeMotion);
  resumeMotion={};
  if(pendingTalkNpc && !npcManager.spawned.includes(pendingTalkNpc)) {
    pendingTalkNpc=null;
    hero.clearPath();
    showToast('Nhân vật đã đổi địa điểm theo lịch.');
  }
  statusText.textContent=currentMap.name+' · '+npcManager.spawned.length+' NPC · '+currentMap.gateways.length+' cổng';
}

let currentMap: MapData | null = null;
let collision: CollisionGrid | null = null;
let debugCollision = false;
let toastTimer = 0;
let pendingTalkNpc: SpawnedNpc | null = null;
let shellActive = true;

const keys = new Set<string>();
let dragStart: { x: number; y: number; moved: boolean } | null = null;
let fpsFrames = 0;
let fpsAccum = 0;

function showToast(msg: string, duration = 2400): void {
  toastEl.textContent = msg;
  toastEl.hidden = false;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toastEl.hidden = true;
  }, duration);
}

const dialogueUI = new DialogueUI(relations, {
  onFlag: (flag) => {
    scenario.setFlag(flag);
    notifyReact();
  },
  onFavorChanged: (npc, delta, total) => {
    npcManager.refreshRelationColors(relations);
    const sign = delta > 0 ? `+${delta}` : `${delta}`;
    const rank = relations.getRank(total);
    showToast(`Hảo cảm ${npc.name} ${sign} (${total} · ${rank.label})`, 2600);
  },
  onAction: (npc, action) => {
    if (action === 'gift') {
      if (player.silver < 10) {
        showToast('Không đủ 10 Bạc để tặng quà!');
        return;
      }
      player.addSilver(-10);
      const next = relations.addFavor(npc.id, 12);
      heroProfile.addVirtue('etiquette', 2);
      npcManager.refreshRelationColors(relations);
      refreshPlayerBadge();
      showToast(`Tặng quà cho ${npc.name}: +12 Hảo cảm (${next}), +2 Lễ Tiết`);
    } else if (action === 'consult') {
      if (!heroProfile.spendStamina(10)) {
        showToast('Thể lực không đủ (cần 10) — mở Năng lực (N) để nghỉ ngơi!');
        return;
      }
      player.addExp(40);
      heroProfile.addVirtue('wisdom', 1);
      refreshPlayerBadge();
      notifyReact();
      showToast(`Thỉnh giáo ${npc.name}: +40 EXP, -10 Thể lực`);
    } else if (action === 'spar') {
      dialogueUI.close();
      combatUI.open('sword_master_duel');
    } else if (action === 'invite') {
      const favor = relations.getFavor(npc.id);
      if (favor < 25 && !heroProfile.partyIds.has(npc.id)) {
        showToast(`Cần Hảo cảm ≥ 25 với ${npc.name} để mời nhập đội (hiện ${favor}).`);
        return;
      }
      const res = heroProfile.toggleParty(npc.id);
      if (res === 'joined') showToast(`${npc.name} đã gia nhập đội ngũ!`);
      else if (res === 'left') showToast(`${npc.name} tạm rời đội ngũ.`);
      else showToast('Đội ngũ đã đầy (tối đa 5 đồng đội).');
      notifyReact();
    } else if (action === 'steal') {
      if (!heroProfile.spendStamina(5)) {
        showToast('Thể lực không đủ để Điểm huyệt / Ám thủ!');
        return;
      }
      heroProfile.addVirtue('benevolence', -5);
      const gain = 20 + Math.floor(Math.random() * 25);
      player.addSilver(gain);
      lifeSkills.train('ls_steal', 80);
      refreshPlayerBadge();
      notifyReact();
      showToast(`Điểm huyệt & Ám thủ ${npc.name}: +${gain} Bạc, -5 Nhân Đức`);
    }
  },
  onClose: () => {
    npcManager.stopTalking();
    keys.clear();
  },
});

const worldMapUI = new WorldMapUI({
  onTravel: (mapId) => {
    void openMap(mapId);
  },
  onWalkToGate: (a, b) => {
    if (!collision) return;
    const path = findPath(collision, hero.a, hero.b, a, b, hero.ghost);
    if (path.length > 0) {
      pendingTalkNpc = null;
      hero.setPath(path);
      if (!camera.following) camera.follow();
      showToast('Đang tìm đường tới cổng...', 1800);
    } else {
      showToast('Không có đường đi tới cổng', 1500);
    }
  },
});

const relationsUI = new RelationsUI(relations, (npc) => {
  if(heroProfile.partyIds.has(npc.id)) {
    heroProfile.toggleParty(npc.id);
    syncResidents();notifyReact();showToast(npc.name+' đã rời đội.');
    return;
  }
  if (currentMap?.id === npc.mapId) {
    walkAndTalk(npc);
  } else {
    void openMap(npc.mapId, [npc.a, npc.b + 1]);
  }
});

function refreshPlayerBadge(): void {
  const portrait = $<HTMLImageElement>('hero-face');
  portrait.src = getPortraitUrl(player.charId);
  portrait.alt = player.name;
  $('hud-name').textContent = player.name;
  const stats = getTotalHeroStats();
  $('hud-hp').textContent = 'HP ' + stats.maxHp;
  $('hud-mp').textContent = 'MP ' + stats.maxMp;
  $('hud-level').textContent = `Lv.${player.level}`;
}

const characterUI = new CharacterUI(player, {
  stats:getTotalHeroStats,
  onToast: (msg) => showToast(msg, 2800),
  onStatsChanged: () => refreshPlayerBadge(),
  onManualSave: () => {
    player.save(currentMap?.id, hero.a, hero.b);
  },
  onResetAll: () => {
    player.reset();
    scenario.reset();
    heroProfile.reset();
    lifeSkills.reset();
    kungfu.reset();
    forge.reset();
    timeSystem.day = 1;
    timeSystem.hour = 4;
    void hero.setAppearance(player.charId);
    lastSchedule='';syncResidents();
    relations.reset(allNpcs);
    npcManager.refreshRelationColors(relations);
    refreshPlayerBadge();
  },
});

function getTotalHeroStats() {
  const eff = player.getEffectiveStats();
  const kf = kungfu.getTotalBonus();
  const fg = forge.getTotalBonus();
  const pf = heroProfile.getCombatBonus();
  return {
    maxHp: eff.maxHp + kf.maxHp + fg.maxHp + pf.maxHp,
    maxMp: eff.maxMp + kf.maxMp + fg.maxMp + pf.maxMp,
    atk: eff.atk + kf.atk + fg.atk + pf.atk,
    def: eff.def + kf.def + fg.def + pf.def,
    spd: eff.spd + kf.spd + fg.spd + pf.spd,
  };
}

const progressKey = 'hero_wuxia_progress_v1';
function saveProgress(): void {
  try {
    localStorage.setItem(progressKey, JSON.stringify({
      npcMotion:npcManager.snapshot(), flags: [...scenario.flags], endings: [...scenario.endings],
      day: timeSystem.day, hour: timeSystem.hour,
      profile: { ...heroProfile, partyIds: [...heroProfile.partyIds] },
      lifeXp: lifeSkills.xp, kungfu: kungfu.levels, points: [...kungfu.unlockedAcupoints], forge: forge.levels,
    }));
  } catch { /* Browser storage can be unavailable. */ }
}

function loadProgress(): void {
  try {
    const raw = localStorage.getItem(progressKey);
    if (!raw) return;
    const data = JSON.parse(raw);
    resumeMotion=data.npcMotion??{};
    scenario.flags = new Set(data.flags);
    scenario.endings = new Set(data.endings);
    timeSystem.day = data.day;
    timeSystem.hour = data.hour;
    Object.assign(heroProfile, data.profile, { partyIds: new Set(data.profile.partyIds) });
    lifeSkills.xp = data.lifeXp;
    kungfu.levels = data.kungfu;
    kungfu.unlockedAcupoints = new Set(data.points);
    forge.levels = data.forge;
  } catch { /* Continue with the player record if the companion save is corrupt. */ }
}

function notifyReact(): void {
  if (currentMap) saveProgress();
  window.dispatchEvent(new CustomEvent('wuxia-state-updated'));
}

async function saveToIndexedSlot(slotId: number): Promise<void> {
  player.save(currentMap?.id, hero.a, hero.b);
  const slot: FullSaveSlot = {
    slotId,
    savedAt: new Date().toLocaleString('vi-VN'),
    heroName: player.name,
    mapId: currentMap?.id ?? player.lastMapId,
    mapName: currentMap?.name ?? 'Vô Danh Tiểu Thôn',
    level: player.level,
    silver: player.silver,
    day: timeSystem.day,
    shichenIndex: timeSystem.hour,
    npcMotion:npcManager.snapshot(),
    player: {
      name: player.name,
      charId: player.charId,
      traitName: player.traitName,
      level: player.level,
      exp: player.exp,
      silver: player.silver,
      baseStats: player.baseStats,
      equipment: player.equipment,
      inventory: player.inventory,
      completedConditions: Array.from(player.completedConditions),
      claimedQuests: Array.from(player.claimedQuests),
      lastMapId: currentMap?.id ?? player.lastMapId,
      lastA: Math.round(hero.a),
      lastB: Math.round(hero.b),
    },
    relations: relations.snapshot(),
    profile: structuredClone(heroProfile),
    lifeXp: { ...lifeSkills.xp },
    kungfu: { ...kungfu.levels },
    acupoints: Array.from(kungfu.unlockedAcupoints),
    forgeLevels: { ...forge.levels },
    storyFlags: Array.from(scenario.flags),
    endings: Array.from(scenario.endings),
  };
  await putSaveSlot(slot);
}

const combatUI = new CombatUI(
  audio,
  () => ({ ...getTotalHeroStats(), name: player.name, charId: player.charId }),
  (res) => {
    const levelsGained = player.addExp(res.rewardExp);
    player.addSilver(res.rewardSilver);
    player.markCondition('win_encounter', res.encounterId);
    scenario.setFlag(`won_${res.encounterId}`);
    if (res.encounterId === 'sword_master_duel') {
      scenario.unlockEnding('chapter1_swordmaster');
    }
    refreshPlayerBadge();
    notifyReact();
    let msg = `Thắng ${res.encounterName}! +${res.rewardExp} EXP · +${res.rewardSilver} bạc`;
    if (levelsGained > 0) msg += ` · LÊN CẤP ${player.level}!`;
    if (res.encounterId === 'sword_master_duel') msg += ' · ★ Mở khóa Kết cục Chương I!';
    showToast(msg, 3800);
  },
  () => {
    keys.clear();
  },
);

function isModalOpen(): boolean {
  return (
    shellActive ||
    dialogueUI.isOpen ||
    worldMapUI.isOpen ||
    relationsUI.isOpen ||
    combatUI.isOpen ||
    characterUI.isOpen
  );
}

function setLoading(show: boolean, title = '', detail = '', pct = 0): void {
  if (show) {
    loadingOverlay.classList.remove('hidden');
    if (title) loadingTitle.textContent = title;
    if (detail) loadingDetail.textContent = detail;
    loadingBarFill.style.width = `${pct}%`;
  } else {
    loadingBarFill.style.width = '100%';
    window.setTimeout(() => loadingOverlay.classList.add('hidden'), 180);
  }
}

function openNpcDialogue(npc: NpcDef): void {
  player.markCondition('talk_npc', npc.id);
  scenario.setFlag(`talked_${npc.id}`);
  if (npc.id === 'npc_ly_su_su' || npc.id === 'npc_hoa_thanh_thanh') scenario.setFlag('reunion_20200');
  npcManager.faceHero(npc.id, hero.x);
  notifyReact();
  dialogueUI.open(npc);
}

function walkAndTalk(npcDef: NpcDef): void {
  const spawned = npcManager.spawned.find((n) => n.def.id === npcDef.id);
  if (!spawned || !collision) return;
  const distSq = (hero.a - spawned.a) ** 2 + (hero.b - spawned.b) ** 2;
  if (distSq <= 6.2) {
    hero.clearPath();
    pendingTalkNpc = null;
    openNpcDialogue(spawned.def);
    return;
  }
  const path = findPath(collision, hero.a, hero.b, spawned.a, spawned.b, hero.ghost);
  if (path.length > 0) {
    // Stop adjacent to NPC
    if (path.length > 1) path.pop();
    pendingTalkNpc = spawned;
    hero.setPath(path);
    if (!camera.following) camera.follow();
  } else {
    showToast("Không có đường tới " + spawned.def.name);
  }
}

async function openMap(mapId: string, spawnPoint?: [number, number]): Promise<void> {
  if(loadingMap) return;
  loadingMap=true;
  const entry = mapsIndex.find((m) => m.id === mapId);
  setLoading(true, `Đang vào ${entry?.name ?? `Map ${mapId}`}`, 'Tải dữ liệu bản đồ JSON...', 5);

  try {
    const res = await fetch(`./data/maps/${mapId}.json`);
    if (!res.ok) {
      showToast(`Không tìm thấy dữ liệu map ${mapId} (HTTP ${res.status})`);
      return;
    }

    const mapData = (await res.json()) as MapData;
    npcManager.clear(renderer.entityLayer);
    currentMap = mapData;
    collision = new CollisionGrid(mapData);
    mapSelect.value = mapId;
    minimapTitle.textContent = mapData.name;
    hero.clearPath();
    pendingTalkNpc = null;

    await renderer.loadMap(mapData, offsets, collision, (pct, detail) => {
      setLoading(true, `Đang vào ${mapData.name}`, detail, pct);
    });


    let prefA = (collision.bounds.minA + collision.bounds.maxA) / 2;
    let prefB = (collision.bounds.minB + collision.bounds.maxB) / 2;
    if (spawnPoint) {
      [prefA, prefB] = spawnPoint;
    } else if (mapId === '1100') {
      prefA = 6;
      prefB = 16;
    } else if (mapId === '20200') {
      prefA = 106;
      prefB = 100;
    } else if (mapData.camera?.noScrolling && mapData.camera.anchorTile) {
      prefA = mapData.camera.anchorTile.x;
      prefB = mapData.camera.anchorTile.y;
    }

    const [sa, sb] = collision.findNearestWalkable(prefA, prefB);
    hero.place(sa, sb);
    accessible=collision.reachableFrom(sa,sb);
    lastSchedule='';
    syncResidents();
    scenario.setFlag(`visited_${mapId}`);
    player.save(mapId, sa, sb);
    notifyReact();

    camera.resize(renderer.app.screen.width, renderer.app.screen.height);
    camera.configure(mapData.camera, collision.bounds);
    camera.snapToTarget(hero.a, hero.b, hero.x, hero.y);

    const npcCount = npcManager.spawned.length;
    statusText.textContent = `${mapData.name} · ${mapData.rows.length.toLocaleString('vi')} đối tượng · ${npcCount} NPC · ${mapData.gateways.length} cổng · ${collision.blocks.size.toLocaleString('vi')} ô chặn`;
  } catch (err) {
    console.error('openMap failed:', mapId, err);
    showToast(`Lỗi khi mở map ${mapId}: ${String(err)}`, 4000);
  } finally {
    loadingMap=false;
    setLoading(false);
  }
}

function toggleCollisionDebug(): void {
  debugCollision = !debugCollision;
  renderer.setDebugCollision(debugCollision);
  debugLegend.hidden = !debugCollision;
  btnCollision.textContent = `Va chạm: ${debugCollision ? 'Bật' : 'Tắt'}`;
  btnCollision.classList.toggle('active', debugCollision);
}

function toggleGhost(): void {
  hero.ghost = !hero.ghost;
  btnGhost.textContent = `Xuyên vật: ${hero.ghost ? 'Bật' : 'Tắt'}`;
  btnGhost.classList.toggle('active', hero.ghost);
  if (!hero.ghost && collision && !collision.isWalkable(hero.a, hero.b)) {
    const [sa, sb] = collision.findNearestWalkable(hero.a, hero.b);
    hero.place(sa, sb);
    showToast('Đã đưa nhân vật về ô đi được gần nhất');
  }
}

function interact(): void {
  // Prioritize nearby NPC conversation, then Gateway transition
  if (npcManager.nearestNpc) {
    openNpcDialogue(npcManager.nearestNpc.def);
    return;
  }
  const gw = hero.nearestGateway;
  if (!gw) return;
  const targetExists = mapsIndex.some((m) => m.id === gw.targetMapId);
  if (targetExists) {
    void openMap(gw.targetMapId, [gw.targetX, gw.targetY]);
  } else if (currentMap) {
    // Gateways pointing to world-map hubs (e.g. 1000, 1002) or unexported regions open World Map
    worldMapUI.open(currentMap.id);
    showToast(`Cổng dẫn ra Đại Bản Đồ (${gw.targetMapId}) — chọn điểm đến!`, 2600);
  }
}

function bindEvents(): void {
  const tabs=$('game-tabs');
  let reactPanel='none';
  const paintTabs=()=>{
    const active=characterUI.isOpen ? $('char-overlay').dataset.active :
      relationsUI.isOpen ? 'relations' : worldMapUI.isOpen ? 'map' : reactPanel;
    tabs.hidden=!active || active==='none' || dialogueUI.isOpen || combatUI.isOpen;
    tabs.querySelectorAll<HTMLButtonElement>('button').forEach(btn=>{
      btn.setAttribute('aria-pressed',String(active===btn.dataset.menu));
    });
    tabs.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest',inline:'nearest'});
  };
  const observer=new MutationObserver(paintTabs);
  for(const id of ['char-overlay','relations-overlay','worldmap-overlay','dialogue-overlay','combat-overlay']) {
    observer.observe($(id),{attributes:true,attributeFilter:['hidden','data-active']});
  }
  window.addEventListener('wuxia-screen-change',e=>{
    reactPanel=(e as CustomEvent).detail.overlay??'none';
    paintTabs();
  });
  paintTabs();
  tabs.querySelectorAll<HTMLButtonElement>('button').forEach(btn=>btn.onclick=()=>{
    const key=btn.dataset.menu!;
    characterUI.close();relationsUI.close();worldMapUI.close();
    window.dispatchEvent(new CustomEvent('game-panel',{detail:['life','kungfu','shop','journal','save','appearance','achievements','handbook'].includes(key)?key:'none'}));
    if(key==='stats'||key==='bag'||key==='quests') characterUI.open(key);
    if(key==='relations') relationsUI.open(allNpcs);
    if(key==='map' && currentMap) worldMapUI.open(currentMap.id);
  });
  const cameraPanel = $<HTMLDetailsElement>('camera-panel');
  document.addEventListener('pointerdown', e => {
    if (!cameraPanel.contains(e.target as Node)) cameraPanel.open = false;
  });
  mapSelect.addEventListener('change', () => {
    $<HTMLDetailsElement>('camera-panel').open = false;
    mapSelect.blur();
    void openMap(mapSelect.value);
  });

  $('btn-bag').addEventListener('click', () => characterUI.open('bag'));
  $('hud-portrait').addEventListener('click', () => characterUI.open('stats'));
  $('mini-toggle').addEventListener('click', () => {
    const panel = $('minimap-wrap');
    panel.hidden = !panel.hidden;
    $('mini-toggle').setAttribute('aria-expanded', String(!panel.hidden));
  });
  btnCharacter.addEventListener('click', () => {
    dialogueUI.close();
    worldMapUI.close();
    relationsUI.close();
    combatUI.close();
    characterUI.toggle('stats');
  });
  btnCombat.addEventListener('click', () => {
    dialogueUI.close();
    worldMapUI.close();
    relationsUI.close();
    characterUI.close();
    combatUI.open();
  });
  btnWorldMap.addEventListener('click', () => {
    if (currentMap) worldMapUI.toggle(currentMap.id);
  });
  btnRelations.addEventListener('click', () => {
    relationsUI.toggle(allNpcs);
  });
  btnCollision.addEventListener('click', toggleCollisionDebug);
  btnGhost.addEventListener('click', toggleGhost);
  btnFollow.addEventListener('click', () => {
    camera.follow();
    camera.snapToTarget(hero.a, hero.b, hero.x, hero.y);
  });
  btnFit.addEventListener('click', () => camera.fitBounds());
  btnZoomIn.addEventListener('click', () => camera.zoomAt(1.35));
  btnZoomOut.addEventListener('click', () => camera.zoomAt(1 / 1.35));
  gatewayPrompt.addEventListener('click', interact);

  window.addEventListener('resize', () => {
    camera.resize(renderer.app.screen.width, renderer.app.screen.height);
  });

  window.addEventListener('keydown', (e) => {
    if (shellActive) return;
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
    const k = e.key.toLowerCase();

    if (k === 'escape') {
      $<HTMLDetailsElement>('camera-panel').open = false;
      $('minimap-wrap').hidden = true;
      $('mini-toggle').setAttribute('aria-expanded','false');
      dialogueUI.close();
      worldMapUI.close();
      relationsUI.close();
      combatUI.close();
      characterUI.close();
      return;
    }

    if (combatUI.isOpen) {
      if (combatUI.handleHotkey(k)) e.preventDefault();
      return;
    }

    if (k === 'i' && !dialogueUI.isOpen) {
      worldMapUI.close();
      relationsUI.close();
      characterUI.toggle();
      return;
    }

    if (k === 'b' && !dialogueUI.isOpen) {
      worldMapUI.close();
      relationsUI.close();
      characterUI.close();
      combatUI.open();
      return;
    }

    if (k === 'm' && !dialogueUI.isOpen && currentMap) {
      relationsUI.close();
      worldMapUI.toggle(currentMap.id);
      return;
    }
    if (k === 'p' && !dialogueUI.isOpen) {
      worldMapUI.close();
      relationsUI.toggle(allNpcs);
      return;
    }

    if (isModalOpen()) return;

    if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift'].includes(k)) {
      e.preventDefault();
      keys.add(k);
      pendingTalkNpc = null;
      if (!camera.following) {
        camera.follow();
      }
    }
    if (e.repeat) return;
    if (k === 'c') toggleCollisionDebug();
    if (k === 'g') toggleGhost();
    if (k === 'f') {
      camera.follow();
    }
    if (k === 'r') camera.fitBounds();
    if (k === 'e') interact();
  });

  window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  window.addEventListener('blur', () => keys.clear());

  gameRoot.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || isModalOpen()) return;
    dragStart = { x: e.clientX, y: e.clientY, moved: false };
    gameRoot.setPointerCapture(e.pointerId);
  });

  gameRoot.addEventListener('pointermove', (e) => {
    if (!dragStart) return;
    const dx = e.clientX - dragStart.x;
    const dy = e.clientY - dragStart.y;
    if (Math.hypot(dx, dy) > 6) dragStart.moved = true;
    if (dragStart.moved) {
      camera.panByScreenDelta(dx, dy);
      dragStart.x = e.clientX;
      dragStart.y = e.clientY;
    }
  });

  gameRoot.addEventListener('pointercancel', () => { dragStart = null; });
  gameRoot.addEventListener('pointerup', (e) => {
    if (!dragStart) return;
    const wasClick = !dragStart.moved;
    dragStart = null;
    if (!wasClick || !collision || isModalOpen()) return;

    const rect = gameRoot.getBoundingClientRect();
    const [wx, wy] = camera.screenToWorld(e.clientX - rect.left, e.clientY - rect.top);

    // Check if player clicked on an NPC
    const clickedNpc = npcManager.findAtWorldPos(wx, wy);
    if (clickedNpc) {
      walkAndTalk(clickedNpc.def);
      return;
    }

    pendingTalkNpc = null;
    const [ta, tb] = worldToGrid(wx, wy);
    const path = findPath(collision, hero.a, hero.b, ta, tb, hero.ghost);
    if (path.length > 0) {
      hero.setPath(path);
      if (!camera.following) camera.follow();
    } else {
      showToast('Không tìm được đường đi tới vị trí đó', 1400);
    }
  });

  gameRoot.addEventListener(
    'wheel',
    (e) => {
      if (isModalOpen()) return;
      e.preventDefault();
      const rect = gameRoot.getBoundingClientRect();
      const ox = e.clientX - rect.left - rect.width / 2;
      const oy = e.clientY - rect.top - rect.height / 2;
      camera.zoomAt(Math.exp(-e.deltaY * 0.0014), ox, oy);
    },
    { passive: false },
  );
}

async function bootstrap(): Promise<void> {
  try {
    setLoading(true, 'Khởi tạo PixiJS Engine...', 'Đang nạp cấu hình bản đồ, NPC & tuyến đường...', 5);
    await renderer.init(gameRoot);
    renderer.setMinimapCanvas(minimapCanvas);

    const [offRes, idxRes, routesRes, npcsRes, skillsRes, encRes, itemsRes, questsRes, i18nRes, introRes, animRes, clipsRes, scenRes, portIdxRes, openingRes, calendarRes,bookRes] = await Promise.all([
      fetch('./data/offsets.json'),
      fetch('./data/maps_index.json'),
      fetch('./data/routes.json'),
      fetch('./data/npcs.json'),
      fetch('./data/skills.json'),
      fetch('./data/encounters.json'),
      fetch('./data/items.json'),
      fetch('./data/quests.json'),
      fetch('./data/i18n/vi.json'),
      fetch('./data/intro_vi.json'),
      fetch('./data/characters_manifest.json'),
      fetch('./data/animation_clips_all.json'),
      fetch('./data/scenarios.json'),
      fetch('./data/portrait_by_name.json'),
      fetch('./data/opening.json'),
      fetch('./data/npc_calendar.json'),
      fetch('./data/handbook.json'),
    ]);

    offsets = (await offRes.json()) as OffsetMap;
    mapsIndex = (await idxRes.json()) as MapIndexEntry[];
    routes = (await routesRes.json()) as RoutesGraph;
    allNpcs = (await npcsRes.json()) as NpcDef[];
    const skills = (await skillsRes.json()) as SkillDef[];
    const encounters = (await encRes.json()) as EncounterDef[];
    allItems = (await itemsRes.json()) as ItemDef[];
    const quests = (await questsRes.json()) as QuestDef[];
    const i18nVi = (await i18nRes.json()) as Record<string, string>;
    const introCues = (await introRes.json()) as IntroCue[];
    const animManifest = (await animRes.json()) as CharactersManifest;
    const animClips = (await clipsRes.json()) as AnimationClipsMap;
    const chapters = (await scenRes.json()) as StoryChapter[];
    const portByName = (await portIdxRes.json()) as Record<string, string[]>;

    setCharactersManifest(animManifest);
    setAnimationClips(animClips);
    setPortraitIndex(portByName);
    scenario.setChapters(chapters);
    const hasSave = player.hasSavedGame();

    calendar=new NpcCalendar(await calendarRes.json(),allNpcs);
    allNpcs=calendar.directory(quarterOfDay(timeSystem.hour));
    relationsUI.setCalendar(calendar,()=>quarterOfDay(timeSystem.hour),()=>heroProfile.partyIds);
    relations.init(allNpcs);
    player.init(allItems, quests);
    if (hasSave) loadProgress();
    player.onSaved = saveProgress;
    window.addEventListener('pagehide', () => {
      if (currentMap && player.hasSavedGame()) player.save(currentMap.id, hero.a, hero.b);
    });
    refreshPlayerBadge();
    worldMapUI.setData(mapsIndex, routes);
    combatUI.setData(skills, encounters);

    mapSelect.replaceChildren(
      ...mapsIndex.map((m) => new Option(`${m.name} (${m.draw.toLocaleString('vi')})`, m.id)),
    );

    window.addEventListener('wuxia-screen-change', (ev) => {
      const detail = (ev as CustomEvent<{ screen: string; overlayOpen?: boolean } | string>).detail;
      if (typeof detail === 'string') {
        shellActive = detail !== 'playing';
      } else {
        shellActive = detail.screen !== 'playing' || Boolean(detail.overlayOpen);
      }
      if (shellActive) keys.clear();
    });

    bindEvents();
    setLoading(false);

    // Mount React flow: Title -> Character Create -> Intro (AfterCreatePlayer_vi.txt) -> Vô Danh Tiểu Thôn (1100)
    const gameTitle = i18nVi['16928714752'] || 'Đại Hiệp Lập Chí Truyện';
    mountReactShell({
      gameTitle,
      hasSave,
      introCues,
      opening: await openingRes.json(),
      calendar,book:await bookRes.json(),
      getLevel:()=>player.level,
      getLook:()=>player.charId,
      changeLook:id=>{
        player.charId=id;
        void hero.setAppearance(id);
        refreshPlayerBadge();
        player.save(currentMap?.id,hero.a,hero.b);
      },
      kungfu,
      forge,
      scenario,
      heroProfile,
      lifeSkills,
      getPartyNames: () =>
        Array.from(heroProfile.partyIds).map((id) => allNpcs.find((n) => n.id === id)?.name ?? id),
      getItems: () => allItems,
      getSilver: () => player.silver,
      isBusy: () => dialogueUI.isOpen || worldMapUI.isOpen || relationsUI.isOpen || combatUI.isOpen || characterUI.isOpen,
      getMuted: () => audio.muted,
      getTimeLabel: () => {
        const snap = timeSystem.getSnapshot();
        return {
          hour: timeSystem.hour, day: snap.day, name: snap.shichenName,
          label: `Ngày ${snap.day} · Giờ ${snap.shichenName}`,
          ambientColor: snap.ambientColor,
          ambientAlpha: snap.ambientAlpha,
        };
      },
      onStartNewGame: (profile, prologue) => {
        player.reset();
        relations.reset(allNpcs);
        kungfu.reset();
        forge.reset();
        scenario.reset();
        timeSystem.day = 1;
        timeSystem.hour = 4;
        resumeMotion={};
        heroProfile.reset();
        lifeSkills.reset();
        player.name = profile.name;
        player.charId = profile.charId;
        player.traitName = profile.traitName;
        player.baseStats.maxHp += profile.bonus.maxHp ?? 0;
        player.baseStats.maxMp += profile.bonus.maxMp ?? 0;
        player.baseStats.atk += profile.bonus.atk ?? 0;
        player.baseStats.def += profile.bonus.def ?? 0;
        player.baseStats.spd += profile.bonus.spd ?? 0;

        // Apply authentic Broken Temple prologue choices
        heroProfile.prologueAlly = prologue.ally;
        scenario.setFlag('prologue_temple_done');
        if (prologue.ally === 'luo') {
          heroProfile.addVirtue('benevolence', 10);
          heroProfile.addVirtue('righteousness', 10);
        } else {
          heroProfile.addVirtue('courage', 10);
          heroProfile.attrs.agility += 2;
        }
        if (prologue.manual === 'break_armor') {
          player.baseStats.atk += 6;
          heroProfile.addVirtue('courage', 2);
        } else if (prologue.manual === 'wave_step') {
          heroProfile.attrs.agility += 2;
          player.baseStats.maxMp += 30;
        } else {
          player.baseStats.maxHp += 45;
          heroProfile.addVirtue('benevolence', 5);
        }

        player.save('1100', 6, 16);
        refreshPlayerBadge();
        void hero.setAppearance(profile.charId);
        void openMap('1100', [6, 16]);
      },
      onContinueGame: () => {
        const targetMap = mapsIndex.some((m) => m.id === player.lastMapId) ? player.lastMapId : '1100';
        void hero.setAppearance(player.charId);
        void openMap(targetMap, [player.lastA, player.lastB]);
      },
      onTrainLifeSkill: (skill) => {
        if (!heroProfile.spendStamina(skill.staminaCost)) {
          showToast('Không đủ Thể lực — hãy Nghỉ ngơi!');
          return;
        }
        const res = lifeSkills.train(skill.id, 100);
        if (skill.silverReward) player.addSilver(skill.silverReward);
        refreshPlayerBadge();
        notifyReact();
        showToast(
          `Rèn luyện 【${skill.name}】 +100 EXP${skill.silverReward ? `, +${skill.silverReward} Bạc` : ''}${res.leveledUp ? ` · LÊN CẤP ${res.level}!` : ''}`,
        );
      },
      onUpgradeDao: (pathId) => {
        if (heroProfile.upgradeDao(pathId)) {
          showToast('Đã lĩnh ngộ tầng mới Võ Đạo!');
          notifyReact();
        }
      },
      onRest: () => {
        heroProfile.rest();
        timeSystem.advanceShichen(2);
        syncResidents();
        notifyReact();
        showToast('Đã nghỉ ngơi 2 canh giờ: Hồi đầy Thể lực & +25 Tâm tình!');
      },
      onUpgradeKungfu: (id, cost) => {
        if (player.silver < cost) return;
        if (kungfu.upgradeKungfu(id)) {
          player.addSilver(-cost);
          refreshPlayerBadge();
          showToast('Tu luyện võ công thành công!');
        }
      },
      onUnlockAcupoint: (id, cost) => {
        if (player.silver < cost) return;
        if (kungfu.unlockAcupoint(id)) {
          player.addSilver(-cost);
          refreshPlayerBadge();
          showToast('Đả thông kinh mạch thành công!');
        }
      },
      onBuyItem: (item) => {
        if (player.silver < item.price) return;
        player.addSilver(-item.price);
        player.addItem(item.id, 1);
        refreshPlayerBadge();
        showToast(`Đã mua ${item.name}!`);
      },
      onForgeSlot: (slot, cost) => {
        if (player.silver < cost) return;
        if (forge.upgrade(slot)) {
          player.addSilver(-cost);
          refreshPlayerBadge();
          showToast(`Cường hóa thành công +${forge.getLevel(slot)}!`);
        }
      },
      onTravel: (mapId) => {
        void openMap(mapId);
      },
      onStartBattle: (encounterId) => {
        dialogueUI.close();
        worldMapUI.close();
        relationsUI.close();
        characterUI.close();
        combatUI.open(encounterId);
      },
      onSaveSlot: async (slotId) => {
        try {
          await saveToIndexedSlot(slotId);
          showToast(`Đã lưu vào Ô #${slotId}!`);
        } catch { showToast('Không thể lưu. Hãy kiểm tra dung lượng trình duyệt.'); }
      },
      onLoadSlot: (slot) => {
        if (slot.player.name) player.name = slot.player.name;
        player.charId = !slot.player.charId || slot.player.charId === '126' ? '100' : slot.player.charId;
        player.level = slot.player.level;
        player.exp = slot.player.exp;
        player.silver = slot.player.silver;
        player.baseStats = { ...slot.player.baseStats };
        player.equipment = { ...slot.player.equipment };
        player.inventory = structuredClone(slot.player.inventory);
        player.completedConditions = new Set(slot.player.completedConditions);
        player.claimedQuests = new Set(slot.player.claimedQuests);
        relations.restore(slot.relations);
        heroProfile.reset();
        if (slot.profile) Object.assign(heroProfile, structuredClone(slot.profile), { partyIds: new Set(slot.profile.partyIds) });
        lifeSkills.xp = { ...slot.lifeXp };
        player.traitName = slot.player.traitName ?? '';
        kungfu.levels = { ...slot.kungfu };
        kungfu.unlockedAcupoints = new Set(slot.acupoints);
        forge.levels = { ...slot.forgeLevels };
        scenario.flags = new Set(slot.storyFlags);
        scenario.endings = new Set(slot.endings);
        timeSystem.day = slot.day;
        timeSystem.hour = slot.shichenIndex;
        resumeMotion=slot.npcMotion??{};
        refreshPlayerBadge();
        void hero
          .setAppearance(player.charId)
          .then(() => openMap(slot.mapId, [slot.player.lastA ?? 65, slot.player.lastB ?? 65]));
        showToast(`Đã tải Ô #${slot.slotId}: ${slot.heroName}`);
      },
      onToggleMute: () => {
        audio.toggleMute();
      },
    });

    renderer.app.ticker.add((ticker) => {
      if (loadingMap || !currentMap || !collision) return;
      const dt = Math.min(0.05, ticker.deltaMS / 1000);

      if (!isModalOpen()) {
        timeSystem.tick(dt);
        syncResidents();
        const has = (a: string, b: string) => (keys.has(a) || keys.has(b) ? 1 : 0);
        const dx = has('d', 'arrowright') - has('a', 'arrowleft');
        const dy = has('s', 'arrowdown') - has('w', 'arrowup');
        hero.update(dt, dx, dy, keys.has('shift'), collision, currentMap.gateways);

        // Auto-open dialogue when finished walking to a clicked NPC
        if (pendingTalkNpc && hero.path.length === 0) {
          const distSq = (hero.a - pendingTalkNpc.a) ** 2 + (hero.b - pendingTalkNpc.b) ** 2;
          if (distSq <= 7) {
            const target = pendingTalkNpc.def;
            pendingTalkNpc = null;
            openNpcDialogue(target);
          } else {
            pendingTalkNpc = null;
          }
        }
      }

      npcManager.update(isModalOpen()?0:dt,hero.a,hero.b,collision,quarterOfDay(timeSystem.hour),pendingTalkNpc);
      camera.update(dt, hero.a, hero.b, hero.x, hero.y);
      renderer.renderFrame(camera, currentMap.gateways, hero.path);

      // Update contextual E prompt (NPC first, then Gateway)
      if (!isModalOpen() && npcManager.nearestNpc) {
        gatewayPrompt.hidden = false;
        gatewayPromptText.textContent = `Trò chuyện · ${npcManager.nearestNpc.def.name}`;
      } else if (!isModalOpen() && hero.nearestGateway) {
        gatewayPrompt.hidden = false;
        const target = hero.nearestGateway.targetMapId;
        gatewayPromptText.textContent =
          target === '0' ? 'Cửa chưa nối đích' : `Vào Map ${target}`;
      } else {
        gatewayPrompt.hidden = true;
      }

      coordBadge.textContent = `Ô: ${Math.round(hero.a)}, ${Math.round(hero.b)}`;
      zoomBadge.textContent = `${Math.round(camera.zoom / camera.referenceZoom * 100)}%`;

      fpsFrames++;
      fpsAccum += ticker.deltaMS;
      if (fpsAccum >= 500) {
        fpsBadge.textContent = `${Math.round((fpsFrames * 1000) / fpsAccum)} FPS`;
        fpsFrames = 0;
        fpsAccum = 0;
      }
    });
  } catch (err) {
    console.error(err);
    setLoading(true, 'Lỗi khởi tạo', String(err), 100);
  }
}

void bootstrap();
