import { useEffect, useRef, useState } from 'react';
import type { DlcId, DlcSystem } from '../core/dlcSystem';
import type {
  BountyDef,
  FiefBuildingDef,
  GameCatalogs,
  RecipeItemDef,
  VideoCutsceneDef,
} from '../core/gameCatalogs';
import type { FiefSharedData, FiefExtendedConfig, SharedEquipEntry, SharedKungfuEntry } from '../core/fiefSharedData';
import type { GamepadAction, GamepadController } from '../core/gamepadController';
import type { HeroProfileSystem, PetDef } from '../core/heroAttributes';
import type { AcupointNodeDef, KungfuDef, KungfuSystem } from '../core/kungfuSystem';
import type { LifeSkillDef, LifeSkillSystem } from '../core/lifeSkills';
import type { EquipSlot, InventoryEntry, ItemDef, PlayerState, QuestDef } from '../core/playerState';
import type { FullSaveSlot } from '../core/saveDB';
import type { ForgeSystem } from '../core/shopSystem';
import type { ScenarioVM } from '../story/scenarioVM';
import type { MasterStoryGraph, StoryEngine } from '../story/storyEngine';
import type { AuctionManager } from '../systems/auctionSystem';
import type { UIBonds, SwornManager } from '../systems/bondSystem';
import type { BountyHunterManager, BountyTaskRecord, BountyTurnInResult } from '../systems/bountySystem';
import type { DynamicKungfuManager } from '../systems/craftAdvancedSystem';
import type { FactionManager } from '../systems/factionSystem';
import type { PagodaBuffCard, PagodaDifficulty, PagodaManager } from '../systems/pagodaSystem';
import type { CloudSaveManager, ModManager, TutorialManager } from '../systems/platformSystems';
import type { NpcCalendar } from '../world/npcCalendar';
import type { NpcDef } from '../types';
import { ArchiveModal, type Handbook } from './ArchiveModal';
import { AuctionModal } from './AuctionModal';
import { BondSwornModal, type BondCandidate, type HostileTarget } from './BondSwornModal';
import { BountyBoardModal } from './BountyBoardModal';
import { CharacterCreate, type CreatedProfile } from './CharacterCreate';
import { CompetitionModal } from './CompetitionModal';
import { CustomKungfuTailorModal } from './CustomKungfuTailorModal';
import { FactionTradeModal } from './FactionTradeModal';
import { FiefModal, type FiefKungfuCandidate, type FiefPartyCandidate } from './FiefModal';
import { GamblingModal } from './GamblingModal';
import { GameEndingModal } from './GameEndingModal';
import { GatheringModal, type GatheringResult, type GatheringSession } from './GatheringModal';
import { GiftModal } from './GiftModal';
import { HudOverlay, type HeroStance, type HudPromptTarget, type HudTraitBadge } from './HudOverlay';
import { IntroCutscene, type IntroCue } from './IntroCutscene';
import { JournalModal } from './JournalModal';
import { KungfuModal } from './KungfuModal';
import { LifeSkillsModal } from './LifeSkillsModal';
import { LockpickModal } from './LockpickModal';
import { MeridianModal } from './MeridianModal';
import { MiningModal } from './MiningModal';
import { NewsModal } from './NewsModal';
import { PagodaModal } from './PagodaModal';
import type { PartyMemberSummary } from './PartySidebar';
import { PetManageModal } from './PetManageModal';
import { CloudSaveModal, JoyStickBattleControl, ModManagerModal, TutorialModal } from './PlatformModals';
import { PoisonSelectModal, type BuffDataEntry, type PoisonTargetInfo } from './PoisonSelectModal';
import { RiddleModal } from './RiddleModal';
import { SaveModal } from './SaveModal';
import { ShopModal } from './ShopModal';
import { SleepModal } from './SleepModal';
import { StealModal, type StealAttemptResult, type StealTargetNpc } from './StealModal';
import { StoryEventModal, type StoryActionCallbacks } from './StoryEventModal';
import { TitleScreen } from './TitleScreen';
import { VideoCutsceneModal, type VideoCutsceneItem } from './VideoCutsceneModal';
import type { WorldInteractable } from '../world/worldInteractables';
import './react.css';

export type GameScreen = 'title' | 'create' | 'intro' | 'playing';
export type ReactOverlay =
  | 'none'
  | 'kungfu'
  | 'meridian'
  | 'shop'
  | 'craft'
  | 'fief'
  | 'journal'
  | 'save'
  | 'life'
  | 'appearance'
  | 'achievements'
  | 'handbook'
  | 'news'
  | 'faction'
  | 'bonds'
  | 'pets'
  | 'pagoda'
  | 'auction'
  | 'gambling'
  | 'riddle'
  | 'mining'
  | 'competition'
  | 'custom_kungfu'
  | 'bounty_board'
  | 'mods'
  | 'tutorial'
  | 'cloud_save';

export interface ModalOpenContext {
  auctionVenueId?: string;
  auctionMapId?: string;
  gamblingMode?: 'sicbo' | 'paigow';
  riddleGroup?: string;
  riddleNpcId?: number;
  riddleCount?: number;
  miningNodeId?: string;
  bondTab?: 'bonds' | 'sworn' | 'restore';
  appraisalItemId?: string;
  factionTab?: 'faction' | 'faction_shop' | 'barter' | 'authenticate';
  barterNpc?: {
    npcName: string;
    favor: number;
    favTags: string[];
    npcItems: Array<{ item: ItemDef; qty: number }>;
  };
  competitionId?: string;
  customTab?: 'kungfu' | 'tailor';
  bountyCityMapId?: string;
  tutorialGroup?: string;
  tutorialEntryId?: string;
  saveTab?: 'save' | 'load' | 'settings';
  onStoryAuctionDone?: (outcome: 'win' | 'break' | 'compereDead' | 'stealed' | 'lose' | 'uiOut') => void;
  onStorySicBoDone?: (winner: 'player' | 'banker') => void;
  onStoryRiddlesDone?: (won: boolean) => void;
  storyBondCandidate?: { id: string; name: string; favor: number };
  onStoryBondsDone?: () => void;
  onStoryRestoreDone?: (paid: boolean) => void;
}

export type AdminQuickAction =
  | 'all_maps'
  | 'all_kungfu'
  | 'all_meridians'
  | 'add_silver'
  | 'add_dao'
  | 'unlock_fief'
  | 'goto_village';

export interface GameShellBridge {
  calendar: NpcCalendar;
  book: Handbook;
  catalogs: GameCatalogs;
  dlcSystem: DlcSystem;
  storyEngine: StoryEngine;
  isAdmin: () => boolean;
  isFiefUnlocked: () => boolean;
  isStealth: () => boolean;
  onToggleStealth: () => void;
  getNpcFavor: (npcId: string) => { favor: number; label: string; color: string };
  onSleepHours: (hours: number) => void;
  onLockpickResult: (chest: WorldInteractable, success: boolean) => void;
  onGiveGiftItem: (npc: NpcDef, item: ItemDef, favorGain: number, affinity: 'love' | 'like' | 'normal') => void;
  getCurrentMapId: () => string;
  getPlayerName: () => string;
  getLevel: () => number;
  getLook: () => string;
  changeLook: (id: string) => void;
  gameTitle: string;
  hasSave: boolean;
  introCues: IntroCue[];
  opening: { key: string; speaker: number; text: string }[];
  kungfu: KungfuSystem;
  forge: ForgeSystem;
  scenario: ScenarioVM;
  heroProfile: HeroProfileSystem;
  lifeSkills: LifeSkillSystem;
  getPartySummary: () => PartyMemberSummary[];
  getItems: () => ItemDef[];
  getInventory: () => InventoryEntry[];
  resolveItem: (id: string) => ItemDef | undefined;
  getQuests: () => QuestDef[];
  isQuestReady: (q: QuestDef) => boolean;
  isQuestClaimed: (id: string) => boolean;
  getSilver: () => number;
  isBusy: () => boolean;
  getMuted: () => boolean;
  getBgmVolume: () => number;
  getSfxVolume: () => number;
  getTimeLabel: () => { hour: number; day: number; name: string; label: string; ambientColor: string; ambientAlpha: number };
  onStartNewGame: (profile: CreatedProfile) => void;
  onContinueGame: () => void;
  onCultivateKungfu: (id: string) => void;
  onAdminLearnKungfu: (id: string) => void;
  manuals: import('../core/manualLearning').ManualActions;
  onAdminUnlockAllKungfu: () => void;
  onSetActiveCultivate: (id: string) => void;
  onSetMainInternal: (id: string) => void;
  onToggleEquipExternal: (id: string) => void;
  onUnlockAcupointNode: (node: AcupointNodeDef) => void;
  onUnlockAllMeridiansAdmin: () => void;
  onResetMeridians: () => void;
  onBuyItem: (item: ItemDef) => void;
  onSellItem: (itemId: string) => void;
  onForgeSlot: (slot: EquipSlot, cost: number) => void;
  onCraftRecipe: (recipe: RecipeItemDef, skillId: string) => void;
  onPerformLifeActivity: (skill: LifeSkillDef) => void;
  onClaimQuest: (questId: string) => void;
  onCompleteBounty: (bounty: BountyDef) => void;
  onAdoptPet: (pet: PetDef) => void;
  onSelectPet: (petId: string | null) => void;
  onUpgradeFief: (b: FiefBuildingDef, cost: number) => void;
  onHarvestFief: () => void;
  onToggleDlc: (id: DlcId) => void;
  onRest: () => void;
  onTravel: (mapId: string) => void;
  onStartBattle: (encounterId: string) => void;
  onPlayStoryGraph: (storyId: string) => void;
  onStoryClosed: (storyId: string) => void;
  onStoryActions: StoryActionCallbacks;
  onAdminAction: (action: AdminQuickAction) => void;
  onSaveSlot: (slotId: number) => Promise<void>;
  onLoadSlot: (slot: FullSaveSlot) => void;
  onToggleMute: () => void;
  onSetBgmVolume: (v: number) => void;
  onSetSfxVolume: (v: number) => void;
  onPlayUiSfx: (kind: 'click' | 'tab' | 'close') => void;
  // R1-R5 Extended Subsystems
  playerState: PlayerState;
  bountyManager: BountyHunterManager;
  fiefSharedData: FiefSharedData;
  getFiefExtended: () => FiefExtendedConfig | null;
  getFiefSharedEnabled: () => boolean;
  getFiefPartyCandidates: () => FiefPartyCandidate[];
  getLearnedKungfuCandidates: () => FiefKungfuCandidate[];
  factionManager: FactionManager;
  uiBonds: UIBonds;
  swornManager: SwornManager;
  pagodaManager: PagodaManager;
  auctionManager: AuctionManager;
  dynamicKungfuManager: DynamicKungfuManager;
  modManager: ModManager;
  tutorialManager: TutorialManager;
  cloudSaveManager: CloudSaveManager;
  gamepadController: GamepadController;
  getBuffsByName: () => Record<string, BuffDataEntry>;
  getBondCandidates: () => BondCandidate[];
  getHostileTargets: () => HostileTarget[];
  getNewsEntries: () => Array<{ id: string; day: number; text: string }>;
  addDynamicNews: (text: string) => void;
  isMeditating: () => boolean;
  onToggleMeditate: () => void;
  onPagodaBattle: (payload: {
    battleId: string;
    floor: number;
    difficulty: PagodaDifficulty;
    bossBuffIds: number[];
    playerBuffs: PagodaBuffCard[];
    onBattleComplete: (won: boolean) => void;
  }) => void;
  onCompetitionBattle: (payload: {
    competitionId: string;
    round: number;
    opponentName: string;
    isHiddenBoss: boolean;
    onBattleComplete: (won: boolean) => void;
  }) => void;
  onRegisterCustomKungfu: (def: KungfuDef) => void;
  onApplyRelationDelta: (targetId: string, newValue: number) => void;
  onStealResult: (npc: StealTargetNpc, res: StealAttemptResult) => void;
  onApplyPoison: (
    target: PoisonTargetInfo,
    payload: {
      item: ItemDef;
      dose: number;
      targetMode: 'npc' | 'food_water';
      buff: BuffDataEntry | null;
      potencyScale: number;
    },
  ) => void;
  onGamblingCheatCaught: (bankerName: string) => void;
  onRiddleRewards: (silver: number, rep: number) => void;
  onMiningYield: (itemId: string, qty: number, xp: number) => void;
  onMiningClosed?: () => void;
  onToggleMountPet: (petId: string | null) => void;
  onFeedPet: (petId: string, item: ItemDef) => void;
  onEquipPet: (petId: string, itemId: string | undefined) => void;
  onHealPet: (petId: string, mode: 'silver' | 'medicine', item?: ItemDef) => void;
  onDepositFiefEquip: (item: ItemDef) => void;
  onWithdrawFiefEquip: (entry: SharedEquipEntry) => void;
  onDepositFiefKungfu: (kf: FiefKungfuCandidate) => void;
  onWithdrawFiefKungfu: (entry: SharedKungfuEntry) => void;
  onCaretakerRewardSilver: (amount: number, desc: string) => void;
  onBountyAccepted: (task: BountyTaskRecord) => void;
  onBountyTurnedIn: (task: BountyTaskRecord, result: BountyTurnInResult) => void;
  onAddSilver: (delta: number) => void;
  onDeductSilver: (amount: number) => boolean;
  onSpendStamina: (amount: number) => boolean;
  onGrantItem: (itemId: string, qty?: number) => void;
  onConsumeItem: (itemId: string, qty: number) => boolean;
  hasItem: (itemId: string, qty: number) => boolean;
  resolveItemByName: (rawName: string) => ItemDef | undefined;
  getFullSavePayload: () => unknown;
  onRestoreSnapshotPayload: (json: string) => void;
  onGamepadAction: (action: GamepadAction) => void;
  onContinueAfterEnding: () => void;
  onReturnToTitle: () => void;
  onToast: (msg: string) => void;
  openCharacterPanel: (tab: 'stats' | 'bag') => void;
  openRelationsPanel: () => void;
  openWorldMap: () => void;
  getStance: () => HeroStance;
  onStanceChange: (stance: HeroStance) => void;
  getHudPromptTarget: () => HudPromptTarget | null;
  onInteractNearest: () => void;
  getActiveTraitBadges: () => HudTraitBadge[];
  onCompleteGathering: (node: WorldInteractable, result: GatheringResult) => void;
}

export function GameShell({ bridge }: { bridge: GameShellBridge }) {
  const [screen, setScreen] = useState<GameScreen>('title');
  const [pendingProfile, setPendingProfile] = useState<CreatedProfile | null>(null);
  const [overlay, setOverlay] = useState<ReactOverlay>('none');
  const [modalCtx, setModalCtx] = useState<ModalOpenContext>({});
  const [titleModal, setTitleModal] = useState<'none' | 'save' | 'achievements' | 'handbook' | 'mods' | 'cloud_save'>('none');
  const [activeVideo, setActiveVideo] = useState<VideoCutsceneItem | null>(null);
  const [activeStory, setActiveStory] = useState<{ graph: MasterStoryGraph; initialNodeId?: string | null } | null>(null);
  const [endingState, setEndingState] = useState<{ endingId: string; isFatal?: boolean } | null>(null);
  const [sleepBedLabel, setSleepBedLabel] = useState<string | null>(null);
  const [activeChest, setActiveChest] = useState<WorldInteractable | null>(null);
  const [giftNpc, setGiftNpc] = useState<NpcDef | null>(null);
  const [stealTarget, setStealTarget] = useState<{
    npc: StealTargetNpc;
    stealSkillLevel: number;
    isBehind: boolean;
    isStealth: boolean;
    perception: number;
  } | null>(null);
  const [poisonTarget, setPoisonTarget] = useState<PoisonTargetInfo | null>(null);
  const [gatheringSession, setGatheringSession] = useState<{ session: GatheringSession; node: WorldInteractable } | null>(null);
  const [showJoystick, setShowJoystick] = useState(false);
  const [, setTick] = useState(0);
  const storyRiddleWonRef = useRef<boolean | null>(null);
  const storyGamblingWonRef = useRef<'player' | 'banker'>('banker');

  const openOverlay = (next: ReactOverlay, ctx: ModalOpenContext = {}) => {
    bridge.onPlayUiSfx(next === 'none' ? 'close' : 'tab');
    if (next === 'riddle') storyRiddleWonRef.current = null;
    if (next === 'gambling') storyGamblingWonRef.current = 'banker';
    setModalCtx(ctx);
    setOverlay(next);
  };

  useEffect(() => {
    const cinematic = activeVideo !== null || activeStory !== null || endingState !== null;
    const anyModal =
      overlay !== 'none' ||
      cinematic ||
      sleepBedLabel !== null ||
      activeChest !== null ||
      gatheringSession !== null ||
      giftNpc !== null ||
      stealTarget !== null ||
      poisonTarget !== null;
    document.body.classList.toggle('in-cinematic', cinematic);
    window.dispatchEvent(
      new CustomEvent('wuxia-screen-change', {
        detail: {
          screen,
          overlayOpen: anyModal,
          overlay,
        },
      }),
    );
    return () => {
      document.body.classList.remove('in-cinematic');
    };
  }, [screen, overlay, activeVideo, activeStory, endingState, sleepBedLabel, activeChest, gatheringSession, giftNpc, stealTarget, poisonTarget]);

  useEffect(() => {
    const onPlayVideo = (e: Event) => {
      const vid = (e as CustomEvent<VideoCutsceneItem>).detail;
      if (vid && vid.url) {
        bridge.storyEngine.markVideoWatched(vid.id);
        setActiveVideo(vid);
      }
    };
    const onPlayStory = (e: Event) => {
      const detail = (e as CustomEvent<MasterStoryGraph | { graph: MasterStoryGraph; initialNodeId?: string | null }>).detail;
      if (!detail) return;
      if ('graph' in detail && detail.graph?.id) {
        setActiveStory({ graph: detail.graph, initialNodeId: detail.initialNodeId });
      } else if ('id' in detail && detail.id) {
        setActiveStory({ graph: detail, initialNodeId: null });
      }
    };
    const onOpenSleep = (e: Event) => {
      const lbl = (e as CustomEvent<string>).detail || 'Giường Nghỉ Ngơi';
      setSleepBedLabel(lbl);
    };
    const onOpenLockpick = (e: Event) => {
      const chest = (e as CustomEvent<WorldInteractable>).detail;
      if (chest) setActiveChest(chest);
    };
    const onOpenGathering = (e: Event) => {
      const detail = (e as CustomEvent<{ session: GatheringSession; node: WorldInteractable }>).detail;
      if (detail?.session && detail?.node) {
        setGatheringSession(detail);
      }
    };
    const onOpenGift = (e: Event) => {
      const npc = (e as CustomEvent<NpcDef>).detail;
      if (npc) setGiftNpc(npc);
    };
    const onOpenEnding = (e: Event) => {
      const detail = (e as CustomEvent<{ endingId: string; isFatal?: boolean }>).detail;
      if (detail?.endingId) {
        setActiveStory(null);
        setEndingState(detail);
      }
    };
    const onOpenSteal = (e: Event) => {
      const detail = (e as CustomEvent<{
        npc: StealTargetNpc;
        stealSkillLevel: number;
        isBehind: boolean;
        isStealth: boolean;
        perception: number;
      }>).detail;
      if (detail?.npc) setStealTarget(detail);
    };
    const onOpenPoison = (e: Event) => {
      const detail = (e as CustomEvent<PoisonTargetInfo>).detail;
      if (detail?.id) setPoisonTarget(detail);
    };
    const onOpenPanel = (e: Event) => {
      const detail = (e as CustomEvent<{ panel: ReactOverlay; context?: ModalOpenContext }>).detail;
      if (detail?.panel) {
        openOverlay(detail.panel, detail.context ?? {});
      }
    };
    const onReturnTitle = () => {
      setEndingState(null);
      setActiveStory(null);
      setActiveVideo(null);
      setGatheringSession(null);
      setOverlay('none');
      setScreen('title');
    };
    window.addEventListener('wuxia-play-video', onPlayVideo);
    window.addEventListener('wuxia-play-story', onPlayStory);
    window.addEventListener('wuxia-open-sleep', onOpenSleep);
    window.addEventListener('wuxia-open-lockpick', onOpenLockpick);
    window.addEventListener('wuxia-open-gathering', onOpenGathering);
    window.addEventListener('wuxia-open-gift', onOpenGift);
    window.addEventListener('wuxia-open-ending', onOpenEnding);
    window.addEventListener('wuxia-open-steal', onOpenSteal);
    window.addEventListener('wuxia-open-poison', onOpenPoison);
    window.addEventListener('wuxia-open-panel', onOpenPanel);
    window.addEventListener('wuxia-return-title', onReturnTitle);
    return () => {
      window.removeEventListener('wuxia-play-video', onPlayVideo);
      window.removeEventListener('wuxia-play-story', onPlayStory);
      window.removeEventListener('wuxia-open-sleep', onOpenSleep);
      window.removeEventListener('wuxia-open-lockpick', onOpenLockpick);
      window.removeEventListener('wuxia-open-gathering', onOpenGathering);
      window.removeEventListener('wuxia-open-gift', onOpenGift);
      window.removeEventListener('wuxia-open-ending', onOpenEnding);
      window.removeEventListener('wuxia-open-steal', onOpenSteal);
      window.removeEventListener('wuxia-open-poison', onOpenPoison);
      window.removeEventListener('wuxia-open-panel', onOpenPanel);
      window.removeEventListener('wuxia-return-title', onReturnTitle);
    };
  }, [bridge]);

  useEffect(() => {
    if (screen !== 'title' || (overlay === 'none' && titleModal === 'none')) return;
    const onTitleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (titleModal !== 'none') setTitleModal('none');
        if (overlay !== 'none') openOverlay('none');
      }
    };
    window.addEventListener('keydown', onTitleEsc);
    return () => window.removeEventListener('keydown', onTitleEsc);
  }, [screen, overlay, titleModal]);

  useEffect(() => {
    if (screen !== 'playing') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (e.repeat || e.defaultPrevented || bridge.isBusy()) return;
      if (activeVideo || activeStory) return;
      const k = e.key.toLowerCase();
      if (k === 'escape') openOverlay('none');
      else if (k === 'k') openOverlay(overlay === 'kungfu' ? 'none' : 'kungfu');
      else if (k === 'v') openOverlay(overlay === 'meridian' ? 'none' : 'meridian');
      else if (k === 'j') openOverlay(overlay === 'journal' ? 'none' : 'journal');
      else if (k === 'o') openOverlay(overlay === 'save' ? 'none' : 'save', { saveTab: 'save' });
      else if (k === 'n') openOverlay(overlay === 'life' ? 'none' : 'life');
    };
    const switchPanel = (e: Event) => setOverlay((e as CustomEvent<ReactOverlay>).detail);
    window.addEventListener('game-panel', switchPanel);
    const refresh = () => setTick((t) => t + 1);
    const id = window.setInterval(refresh, 1000);
    window.addEventListener('keydown', onKey);
    window.addEventListener('wuxia-state-updated', refresh);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('game-panel', switchPanel);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('wuxia-state-updated', refresh);
    };
  }, [screen, overlay, activeVideo, activeStory]);

  if (screen === 'title') {
    return (
      <>
        <TitleScreen
          gameTitle={bridge.gameTitle}
          hasSave={bridge.hasSave}
          dlcs={bridge.catalogs.dlcManifest.dlcs}
          dlcSystem={bridge.dlcSystem}
          onNewGame={() => {
            bridge.onPlayUiSfx('click');
            setScreen('create');
          }}
          onContinue={() => {
            bridge.onPlayUiSfx('click');
            setScreen('playing');
            bridge.onContinueGame();
          }}
          onOpenLoad={() => {
            bridge.onPlayUiSfx('tab');
            setTitleModal('save');
          }}
          onOpenAchievements={() => {
            bridge.onPlayUiSfx('tab');
            setTitleModal('achievements');
          }}
          onOpenHandbook={() => {
            bridge.onPlayUiSfx('tab');
            setTitleModal('handbook');
          }}
          onOpenMods={() => {
            bridge.onPlayUiSfx('tab');
            setTitleModal('mods');
          }}
          onOpenCloudSave={() => {
            bridge.onPlayUiSfx('tab');
            setTitleModal('cloud_save');
          }}
          onToggleDlc={(id) => {
            bridge.onToggleDlc(id);
            setTick((t) => t + 1);
          }}
        />
        {titleModal === 'save' && (
          <SaveModal
            muted={bridge.getMuted()}
            bgmVolume={bridge.getBgmVolume()}
            sfxVolume={bridge.getSfxVolume()}
            thumbnails={bridge.catalogs.colorMinimaps}
            onOpenCloudSave={() => setTitleModal('cloud_save')}
            onOpenMods={() => setTitleModal('mods')}
            onToggleMute={() => { bridge.onToggleMute(); setTick((t) => t + 1); }}
            onBgmVolume={(v) => { bridge.onSetBgmVolume(v); setTick((t) => t + 1); }}
            onSfxVolume={(v) => { bridge.onSetSfxVolume(v); setTick((t) => t + 1); }}
            onSaveSlot={bridge.onSaveSlot}
            onLoadSlot={(slot) => {
              setTitleModal('none');
              setScreen('playing');
              bridge.onLoadSlot(slot);
            }}
            onClose={() => setTitleModal('none')}
          />
        )}
        {(titleModal === 'achievements' || titleModal === 'handbook') && (
          <ArchiveModal
            page={titleModal}
            bridge={bridge}
            close={() => setTitleModal('none')}
          />
        )}
        {titleModal === 'mods' && (
          <ModManagerModal
            manager={bridge.modManager}
            onClose={() => setTitleModal('none')}
          />
        )}
        {titleModal === 'cloud_save' && (
          <CloudSaveModal
            currentHeroName={bridge.getPlayerName()}
            currentLevel={bridge.getLevel()}
            currentMapName="Đại Sảnh"
            manager={bridge.cloudSaveManager}
            getCurrentSavePayload={bridge.getFullSavePayload}
            onRestoreSnapshotPayload={(json) => {
              setTitleModal('none');
              setScreen('playing');
              bridge.onRestoreSnapshotPayload(json);
            }}
            onClose={() => setTitleModal('none')}
          />
        )}
      </>
    );
  }

  if (screen === 'create') {
    return (
      <CharacterCreate
        difficulties={bridge.catalogs.dlcManifest.difficulties}
        createRoleData={bridge.catalogs.createRoleData}
        achievementsFull={bridge.catalogs.achievementsFull}
        dlc3Portraits={bridge.catalogs.dlcManifest.dlc3Portraits}
        dlcSystem={bridge.dlcSystem}
        onBack={() => setScreen('title')}
        onConfirm={(profile) => {
          setPendingProfile(profile);
          setScreen('intro');
        }}
      />
    );
  }

  if (screen === 'intro') {
    const finishIntro = () => {
      setScreen('playing');
      if (pendingProfile) bridge.onStartNewGame(pendingProfile);
    };
    const introVid = bridge.catalogs.videoManifest?.videos?.find((v) => v.id === 'AfterCreatePlayer');
    if (introVid) {
      return (
        <VideoCutsceneModal
          video={introVid}
          onDone={finishIntro}
        />
      );
    }
    return (
      <IntroCutscene
        cues={bridge.introCues}
        onFinish={finishIntro}
      />
    );
  }

  const timeInfo = bridge.getTimeLabel();
  const engine = bridge.storyEngine;
  const primaryGoal = engine.getPrimaryTracker(bridge.scenario.flags);
  const goals = engine.isTrackedStory(primaryGoal.storyId) ? [primaryGoal] : [];
  for (const task of bridge.bountyManager.getActiveTasks()) {
    const def = bridge.bountyManager.getTaskDef(task.taskId);
    if (!def) continue;
    const progress = task.progress + '/' + task.target;
    goals.push({ storyId: 'bounty:' + task.taskId, title: def.title, groupName: 'Treo thưởng',
      hint: progress + ' · ' + (task.progress >= task.target ? 'Về nha môn giao nhiệm vụ' : def.desc) });
  }
  for (const rec of engine.activeStories.values()) {
    if (!engine.isTrackedStory(rec.id)
      || rec.id === primaryGoal.storyId) continue;
    goals.push({storyId:rec.id,title:rec.title,hint:rec.tip,groupName:rec.groupName,mapId:rec.mapId});
  }
  for (const quest of bridge.getQuests()) {
    if (bridge.playerState.isQuestAccepted(quest.id)) goals.push({
      storyId:'quest:'+quest.id, title:quest.title, groupName:'Nhiệm vụ',
      hint:bridge.isQuestReady(quest) ? 'Đã hoàn thành · Mở Nhật ký nhận thưởng' : quest.desc
    });
  }
  const pinnedGoals = engine.pinnedGoals(goals);
  const partyMembers = bridge.getPartySummary();
  const activePet = bridge.heroProfile.getActivePet();
  const isAdmin = bridge.isAdmin();
  const fiefUnlocked = bridge.isFiefUnlocked();
  const currentMapId = bridge.getCurrentMapId();
  const videos: VideoCutsceneDef[] = bridge.catalogs.videoManifest?.videos ?? [];
  const inCinematic = activeStory !== null || activeVideo !== null || endingState !== null;

  return (
    <>
      <div
        className="r-daynight-tint"
        style={{ background: timeInfo.ambientColor, opacity: timeInfo.ambientAlpha }}
      />

      {!inCinematic && !bridge.isBusy() && (
        <HudOverlay
          traits={bridge.getActiveTraitBadges()}
          silver={bridge.getSilver()}
          fame={bridge.heroProfile.fame}
          trackedGoals={pinnedGoals}
          questTitle={primaryGoal.title}
          questHint={`${primaryGoal.hint.slice(0, 74)}${primaryGoal.hint.length > 74 ? '…' : ''}`}
          timeInfo={timeInfo}
          stance={bridge.getStance()}
          promptTarget={bridge.getHudPromptTarget()}
          isAdmin={isAdmin}
          showJoystick={showJoystick}
          storyCount={bridge.storyEngine.index?.totalMasterStories ?? 2113}
          videoCount={videos.length}
          onStanceChange={(st) => {
            bridge.onStanceChange(st);
            setTick((t) => t + 1);
          }}
          onInteractNearest={() => bridge.onInteractNearest()}
          onOpenCharacterPanel={(tab) => bridge.openCharacterPanel(tab)}
          onOpenMeridian={() => openOverlay('meridian')}
          onOpenKungfu={() => openOverlay('kungfu')}
          onOpenPets={() => openOverlay('pets')}
          onOpenSaveModal={(tab) => openOverlay('save', { saveTab: tab })}
          onOpenMetaPanel={(panel) => {
            if (panel === 'relations') bridge.openRelationsPanel();
            else if (panel === 'worldmap') bridge.openWorldMap();
            else if (panel === 'handbook') openOverlay('handbook');
            else if (panel === 'tutorial') openOverlay('tutorial');
            else if (panel === 'journal') openOverlay('journal');
            else if (panel === 'news') openOverlay('news');
          }}
          onToggleJoystick={() => setShowJoystick((v) => !v)}
          onReturnToTitle={() => {
            bridge.onReturnToTitle();
            setScreen('title');
          }}
          onAdminAction={(act) => {
            bridge.onAdminAction(act);
            setTick((t) => t + 1);
          }}
        />
      )}

      {(overlay === 'handbook' || overlay === 'appearance' || overlay === 'achievements') && (
        <ArchiveModal key={overlay} page={overlay} bridge={bridge} close={() => openOverlay('none')} />
      )}

      {overlay === 'fief' && (
        <FiefModal
          dlcSystem={bridge.dlcSystem}
          dlcs={bridge.catalogs.dlcManifest.dlcs}
          fiefUnlocked={fiefUnlocked}
          fame={bridge.heroProfile.fame}
          silver={bridge.getSilver()}
          day={timeInfo.day}
          isAdmin={isAdmin}
          fiefShared={bridge.getFiefSharedEnabled()}
          sharedData={bridge.fiefSharedData}
          fiefExtended={bridge.getFiefExtended()}
          partyMembers={bridge.getFiefPartyCandidates()}
          inventoryItems={bridge
            .getInventory()
            .map((e) => {
              const item = bridge.resolveItem(e.itemId);
              return item ? { item, qty: e.qty } : null;
            })
            .filter((x): x is { item: ItemDef; qty: number } => Boolean(x))}
          learnedKungfu={bridge.getLearnedKungfuCandidates()}
          onUpgradeBuilding={(b, cost) => {
            bridge.onUpgradeFief(b, cost);
            setTick((t) => t + 1);
          }}
          onHarvest={() => {
            bridge.onHarvestFief();
            setTick((t) => t + 1);
          }}
          onToggleDlc={(id) => {
            bridge.onToggleDlc(id);
            setTick((t) => t + 1);
          }}
          onTravel={(id) => {
            openOverlay('none');
            bridge.onTravel(id);
          }}
          onDepositEquip={(item) => {
            bridge.onDepositFiefEquip(item);
            setTick((t) => t + 1);
          }}
          onWithdrawEquip={(entry) => {
            bridge.onWithdrawFiefEquip(entry);
            setTick((t) => t + 1);
          }}
          onDepositKungfu={(kf) => {
            bridge.onDepositFiefKungfu(kf);
            setTick((t) => t + 1);
          }}
          onWithdrawKungfu={(entry) => {
            bridge.onWithdrawFiefKungfu(entry);
            setTick((t) => t + 1);
          }}
          onCaretakerRewardSilver={(amt, desc) => {
            bridge.onCaretakerRewardSilver(amt, desc);
            setTick((t) => t + 1);
          }}
          onClose={() => openOverlay('none')}
        />
      )}

      {overlay === 'life' && (
        <LifeSkillsModal
          profile={bridge.heroProfile}
          lifeSkills={bridge.lifeSkills}
          onPerformActivity={(s) => {
            bridge.onPerformLifeActivity(s);
            setTick((t) => t + 1);
          }}
          onOpenCrafting={() => openOverlay('craft')}
          onRest={() => {
            bridge.onRest();
            setTick((t) => t + 1);
          }}
          onClose={() => openOverlay('none')}
        />
      )}

      {overlay === 'kungfu' && (
        <KungfuModal
          kungfu={bridge.kungfu}
          isAdmin={isAdmin}
          partyMembers={partyMembers}
          petName={activePet?.name}
          petPortraitId={activePet?.portraitId}
          onCultivateKungfu={(id) => {
            bridge.onCultivateKungfu(id);
            setTick((t) => t + 1);
          }}
          manuals={bridge.manuals}
          onAdminLearnKungfu={(id) => {
            bridge.onAdminLearnKungfu(id);
            setTick((t) => t + 1);
          }}
          onAdminUnlockAllKungfu={() => {
            bridge.onAdminUnlockAllKungfu();
            setTick((t) => t + 1);
          }}
          onSetActiveCultivate={(id) => {
            bridge.onSetActiveCultivate(id);
            setTick((t) => t + 1);
          }}
          onSetMainInternal={(id) => {
            bridge.onSetMainInternal(id);
            setTick((t) => t + 1);
          }}
          onToggleEquipExternal={(id) => {
            bridge.onToggleEquipExternal(id);
            setTick((t) => t + 1);
          }}
          onOpenMeridian={() => openOverlay('meridian')}
          onClose={() => openOverlay('none')}
        />
      )}

      {overlay === 'meridian' && (
        <MeridianModal
          kungfu={bridge.kungfu}
          daoPoints={bridge.heroProfile.daoPoints}
          isAdmin={isAdmin}
          partyMembers={partyMembers}
          petName={activePet?.name}
          petPortraitId={activePet?.portraitId}
          onUnlockNode={(node) => {
            bridge.onUnlockAcupointNode(node);
            setTick((t) => t + 1);
          }}
          onUnlockAllAdmin={() => {
            bridge.onUnlockAllMeridiansAdmin();
            setTick((t) => t + 1);
          }}
          onResetMeridians={() => {
            bridge.onResetMeridians();
            setTick((t) => t + 1);
          }}
          onClose={() => openOverlay('none')}
        />
      )}

      {(overlay === 'shop' || overlay === 'craft') && (
        <ShopModal
          key={overlay}
          initialTab={overlay === 'craft' ? 'craft' : 'buy'}
          items={bridge.getItems()}
          inventory={bridge.getInventory()}
          resolveItem={bridge.resolveItem}
          recipes={bridge.catalogs.recipes}
          lifeSkills={bridge.lifeSkills}
          silver={bridge.getSilver()}
          forge={bridge.forge}
          onBuy={(item) => {
            bridge.onBuyItem(item);
            setTick((t) => t + 1);
          }}
          onSell={(itemId) => {
            bridge.onSellItem(itemId);
            setTick((t) => t + 1);
          }}
          onForge={(slot, cost) => {
            bridge.onForgeSlot(slot, cost);
            setTick((t) => t + 1);
          }}
          onCraft={(rec, skillId) => {
            bridge.onCraftRecipe(rec, skillId);
            setTick((t) => t + 1);
          }}
          onClose={() => openOverlay('none')}
        />
      )}

      {overlay === 'journal' && (
        <JournalModal
            goals={goals}
            onPinsChanged={() => { bridge.playerState.save(); setTick(v => v+1); }}
          scenario={bridge.scenario}
          storyEngine={bridge.storyEngine}
          currentMapId={currentMapId}
          isAdmin={isAdmin}
          videos={videos}
          quests={bridge.getQuests()}
          isQuestAccepted={id => bridge.playerState.isQuestAccepted(id)}
          onAcceptQuest={id => {
            if (bridge.playerState.acceptQuest(id)) setTick(v => v + 1);
          }}
          bounties={bridge.catalogs.bounties}
          completedBounties={bridge.heroProfile.completedBounties}
          isQuestReady={bridge.isQuestReady}
          isQuestClaimed={bridge.isQuestClaimed}
          getItemName={(id) => bridge.resolveItem(id)?.name}
          onClaimQuest={(id) => {
            bridge.onClaimQuest(id);
            setTick((t) => t + 1);
          }}
          onPlayVideo={(vid) => setActiveVideo(vid)}
          onClose={() => openOverlay('none')}
        />
      )}

      {overlay === 'save' && (
        <SaveModal
          initialTab={modalCtx.saveTab ?? 'save'}
          muted={bridge.getMuted()}
          bgmVolume={bridge.getBgmVolume()}
          sfxVolume={bridge.getSfxVolume()}
          thumbnails={bridge.catalogs.colorMinimaps}
          onOpenAchievements={() => openOverlay('achievements')}
          onOpenHandbook={() => openOverlay('handbook')}
          onOpenCloudSave={() => openOverlay('cloud_save')}
          onOpenMods={() => openOverlay('mods')}
          onOpenTutorial={() => openOverlay('tutorial')}
          onToggleMute={() => {
            bridge.onToggleMute();
            setTick((t) => t + 1);
          }}
          onBgmVolume={(v) => {
            bridge.onSetBgmVolume(v);
            setTick((t) => t + 1);
          }}
          onSfxVolume={(v) => {
            bridge.onSetSfxVolume(v);
            setTick((t) => t + 1);
          }}
          onSaveSlot={bridge.onSaveSlot}
          onLoadSlot={(slot) => {
            openOverlay('none');
            bridge.onLoadSlot(slot);
          }}
          onClose={() => openOverlay('none')}
        />
      )}

      {activeStory && (
        <StoryEventModal
          key={`${activeStory.graph.id}::${activeStory.initialNodeId ?? 'start'}`}
          story={activeStory.graph}
          engine={bridge.storyEngine}
          initialNodeId={activeStory.initialNodeId}
          callbacks={{
            ...bridge.onStoryActions,
            playerName: bridge.getPlayerName(),
            playerPortraitId: bridge.getLook(),
          }}
          onClose={() => {
            const closedId = activeStory.graph.id;
            setActiveStory(null);
            bridge.onStoryClosed(closedId);
            setTick((t) => t + 1);
          }}
        />
      )}

      {sleepBedLabel && (
        <SleepModal
          bedLabel={sleepBedLabel}
          currentHour={timeInfo.hour}
          currentDay={timeInfo.day}
          stamina={bridge.heroProfile.stamina}
          maxStamina={bridge.heroProfile.maxStamina}
          mood={bridge.heroProfile.mood}
          maxMood={bridge.heroProfile.maxMood}
          onSleep={(hrs) => {
            bridge.onSleepHours(hrs);
            setTick((t) => t + 1);
          }}
          onClose={() => setSleepBedLabel(null)}
        />
      )}

      {activeChest && (
        <LockpickModal
          chest={activeChest}
          mechanismLevel={bridge.lifeSkills.getLevel('ls_mechanism')}
          stamina={bridge.heroProfile.stamina}
          stealth={bridge.isStealth()}
          isAdmin={isAdmin}
          onUnlockResult={(c, ok) => {
            bridge.onLockpickResult(c, ok);
            setTick((t) => t + 1);
          }}
          onClose={() => setActiveChest(null)}
        />
      )}

      {gatheringSession && (
        <GatheringModal resolveItem={bridge.resolveItem}
          session={gatheringSession.session}
          skillLevel={bridge.lifeSkills.getLevel(gatheringSession.session.requiredSkillId)}
          stamina={bridge.heroProfile.stamina}
          onComplete={(res) => {
            bridge.onCompleteGathering(gatheringSession.node, res);
            setTick((t) => t + 1);
          }}
          onClose={() => setGatheringSession(null)}
        />
      )}

      {giftNpc && (
        <GiftModal
          npc={giftNpc}
          favor={bridge.getNpcFavor(giftNpc.id).favor}
          rankLabel={bridge.getNpcFavor(giftNpc.id).label}
          rankColor={bridge.getNpcFavor(giftNpc.id).color}
          inventory={bridge.getInventory()}
          resolveItem={bridge.resolveItem}
          onGiveItem={(npc, item, gain, aff) => {
            bridge.onGiveGiftItem(npc, item, gain, aff);
            setTick((t) => t + 1);
          }}
          onClose={() => setGiftNpc(null)}
        />
      )}

      {overlay === 'news' && (
        <NewsModal
          dynamicEntries={bridge.getNewsEntries()}
          onClose={() => openOverlay('none')}
        />
      )}

      {overlay === 'pets' && (
        <PetManageModal
          heroProfile={bridge.heroProfile}
          pets={bridge.catalogs.pets}
          inventory={bridge.getInventory()}
          resolveItem={bridge.resolveItem}
          silver={bridge.getSilver()}
          onAdoptPet={(p) => {
            bridge.onAdoptPet(p);
            setTick((t) => t + 1);
          }}
          onToggleCombatPet={(id) => {
            bridge.onSelectPet(id);
            setTick((t) => t + 1);
          }}
          onToggleMountPet={(id) => {
            bridge.onToggleMountPet(id);
            setTick((t) => t + 1);
          }}
          onFeedPet={(id, item) => {
            bridge.onFeedPet(id, item);
            setTick((t) => t + 1);
          }}
          onEquipPet={(id, itemId) => {
            bridge.onEquipPet(id, itemId);
            setTick((t) => t + 1);
          }}
          onHealPet={(id, mode, item) => {
            bridge.onHealPet(id, mode, item);
            setTick((t) => t + 1);
          }}
          onClose={() => openOverlay('none')}
        />
      )}

      {overlay === 'pagoda' && (
        <PagodaModal
          manager={bridge.pagodaManager}
          onStartFloorBattle={(payload) => {
            openOverlay('none');
            bridge.onPagodaBattle(payload);
          }}
          onGrantItem={(id, qty) => {
            bridge.onGrantItem(id, qty);
            setTick((t) => t + 1);
          }}
          onClose={() => openOverlay('none')}
        />
      )}

      {overlay === 'auction' && (
        <AuctionModal
          venueId={modalCtx.auctionVenueId}
          mapId={modalCtx.auctionMapId ?? currentMapId}
          heroName={bridge.getPlayerName()}
          silver={bridge.getSilver()}
          resolveItem={bridge.resolveItem}
          deductSilver={bridge.onDeductSilver}
          grantItem={bridge.onGrantItem}
          onNews={bridge.addDynamicNews}
          manager={bridge.auctionManager}
          onClose={() => {
            const cb = modalCtx.onStoryAuctionDone;
            const sess = bridge.auctionManager.getSession();
            const wonAny = (sess?.wonItems.length ?? 0) > 0;
            const outcome: 'win' | 'lose' | 'uiOut' = wonAny
              ? 'win'
              : sess?.finished
                ? 'lose'
                : 'uiOut';
            bridge.auctionManager.resetSession();
            openOverlay('none');
            cb?.(outcome);
          }}
        />
      )}

      {overlay === 'gambling' && (
        <GamblingModal
          initialMode={modalCtx.gamblingMode ?? 'sicbo'}
          silver={bridge.getSilver()}
          stealLevel={bridge.lifeSkills.getLevel('ls_steal')}
          agility={bridge.heroProfile.attrs.agility}
          addSilver={(delta) => {
            bridge.onAddSilver(delta);
            setTick((t) => t + 1);
          }}
          onRoundOutcome={(won) => {
            storyGamblingWonRef.current = won ? 'player' : 'banker';
          }}
          onCheatCaught={(bankerName) => {
            storyGamblingWonRef.current = 'banker';
            bridge.onGamblingCheatCaught(bankerName);
          }}
          onClose={() => {
            const cb = modalCtx.onStorySicBoDone;
            const winner = storyGamblingWonRef.current;
            openOverlay('none');
            cb?.(winner);
          }}
        />
      )}

      {overlay === 'riddle' && (
        <RiddleModal
          storyMode={Boolean(modalCtx.onStoryRiddlesDone)}
          group={modalCtx.riddleGroup}
          npcId={modalCtx.riddleNpcId}
          count={modalCtx.riddleCount}
          onComplete={(summary) => {
            storyRiddleWonRef.current = summary.correct >= Math.max(1, Math.ceil(summary.total / 2));
          }}
          onGrantRewards={(sil, rep) => {
            bridge.onRiddleRewards(sil, rep);
            setTick((t) => t + 1);
          }}
          onClose={() => {
            const cb = modalCtx.onStoryRiddlesDone;
            const won = storyRiddleWonRef.current ?? false;
            openOverlay('none');
            cb?.(won);
          }}
        />
      )}

      {overlay === 'mining' && (
        <MiningModal
          initialNodeId={modalCtx.miningNodeId}
          skillLevel={bridge.lifeSkills.getLevel('ls_mining')}
          stamina={bridge.heroProfile.stamina}
          onConsumeStamina={bridge.onSpendStamina}
          onGrantYield={(id, qty, xp) => {
            bridge.onMiningYield(id, qty, xp);
            setTick((t) => t + 1);
          }}
          onClose={() => {
            bridge.onMiningClosed?.();
            openOverlay('none');
          }}
        />
      )}

      {overlay === 'bonds' && (
        <BondSwornModal
          initialTab={modalCtx.bondTab ?? 'bonds'}
          candidates={modalCtx.storyBondCandidate ? [modalCtx.storyBondCandidate] : bridge.getBondCandidates()}
          hostileTargets={bridge.getHostileTargets()}
          silver={bridge.getSilver()}
          day={timeInfo.day}
          eloquenceLevel={bridge.lifeSkills.getLevel('ls_eloquence')}
          hasItem={bridge.hasItem}
          consumeItem={bridge.onConsumeItem}
          deductSilver={bridge.onDeductSilver}
          onApplyRelationDelta={(id, val) => {
            bridge.onApplyRelationDelta(id, val);
            setTick((t) => t + 1);
          }}
          uiBonds={bridge.uiBonds}
          swornManager={bridge.swornManager}
          onClose={() => {
            const onBonds = modalCtx.onStoryBondsDone;
            const onRestore = modalCtx.onStoryRestoreDone;
            openOverlay('none');
            onBonds?.();
            onRestore?.(true);
          }}
        />
      )}

      {overlay === 'faction' && (
        <FactionTradeModal appraisalItemId={modalCtx.appraisalItemId}
          initialTab={modalCtx.factionTab ?? 'faction'}
          silver={bridge.getSilver()}
          stamina={bridge.heroProfile.stamina}
          antiqueLevel={bridge.lifeSkills.getLevel('ls_antique')}
          inventory={bridge.getInventory()}
          resolveItem={bridge.resolveItem}
          resolveItemByName={bridge.resolveItemByName}
          hasItem={bridge.hasItem}
          consumeItem={bridge.onConsumeItem}
          grantItem={bridge.onGrantItem}
          deductSilver={bridge.onDeductSilver}
          grantSilver={(amt) => {
            bridge.onAddSilver(amt);
            setTick((t) => t + 1);
          }}
          spendStamina={bridge.onSpendStamina}
          npcBarterContext={modalCtx.barterNpc}
          factionManager={bridge.factionManager}
          onClose={() => openOverlay('none')}
        />
      )}

      {overlay === 'competition' && (
        <CompetitionModal
          initialCompetitionId={modalCtx.competitionId}
          onStartRoundBattle={(payload) => {
            openOverlay('none');
            bridge.onCompetitionBattle(payload);
          }}
          onGrantItem={bridge.onGrantItem}
          onGrantSilver={(amt) => {
            bridge.onAddSilver(amt);
            setTick((t) => t + 1);
          }}
          onGrantRep={(rep) => {
            bridge.heroProfile.fame += rep;
            setTick((t) => t + 1);
          }}
          onNews={bridge.addDynamicNews}
          onClose={() => openOverlay('none')}
        />
      )}

      {overlay === 'custom_kungfu' && (
        <CustomKungfuTailorModal
          initialTab={modalCtx.customTab ?? 'kungfu'}
          learnedKungfus={bridge.kungfu
            .getLearnedList()
            .map((def) => ({ def, level: bridge.kungfu.levels[def.id] ?? 1 }))}
          armorSkillLevel={bridge.lifeSkills.getLevel('ls_armor')}
          silver={bridge.getSilver()}
          hasItem={bridge.hasItem}
          consumeItem={bridge.onConsumeItem}
          grantItem={bridge.onGrantItem}
          deductSilver={bridge.onDeductSilver}
          onRegisterCustomKungfu={(def) => {
            bridge.onRegisterCustomKungfu(def);
            setTick((t) => t + 1);
          }}
          dynamicKungfuManager={bridge.dynamicKungfuManager}
          onClose={() => openOverlay('none')}
        />
      )}

      {overlay === 'bounty_board' && (
        <BountyBoardModal
          bountyManager={bridge.bountyManager}
          player={bridge.playerState}
          heroProfile={bridge.heroProfile}
          initialCityMapId={modalCtx.bountyCityMapId ?? currentMapId}
          day={timeInfo.day}
          quarter={Math.floor(timeInfo.hour * 8)}
          onAccepted={(t) => {
            bridge.onBountyAccepted(t);
            setTick((v) => v + 1);
          }}
          onTurnedIn={(t, res) => {
            bridge.onBountyTurnedIn(t, res);
            setTick((v) => v + 1);
          }}
          onClose={() => openOverlay('none')}
        />
      )}

      {overlay === 'mods' && (
        <ModManagerModal
          manager={bridge.modManager}
          onClose={() => openOverlay('none')}
        />
      )}

      {overlay === 'tutorial' && (
        <TutorialModal
          initialGroup={modalCtx.tutorialGroup}
          initialEntryId={modalCtx.tutorialEntryId}
          manager={bridge.tutorialManager}
          onClose={() => openOverlay('none')}
        />
      )}

      {overlay === 'cloud_save' && (
        <CloudSaveModal
          currentHeroName={bridge.getPlayerName()}
          currentLevel={bridge.getLevel()}
          currentMapName={currentMapId}
          manager={bridge.cloudSaveManager}
          getCurrentSavePayload={bridge.getFullSavePayload}
          onRestoreSnapshotPayload={(json) => {
            openOverlay('none');
            bridge.onRestoreSnapshotPayload(json);
          }}
          onClose={() => openOverlay('none')}
        />
      )}

      {stealTarget && (
        <StealModal
          npc={stealTarget.npc}
          stealSkillLevel={stealTarget.stealSkillLevel}
          isBehind={stealTarget.isBehind}
          isStealth={stealTarget.isStealth}
          perception={stealTarget.perception}
          onAttemptSteal={(res) => {
            bridge.onStealResult(stealTarget.npc, res);
            setTick((t) => t + 1);
          }}
          onClose={() => setStealTarget(null)}
        />
      )}

      {poisonTarget && (
        <PoisonSelectModal
          target={poisonTarget}
          inventory={bridge.getInventory()}
          resolveItem={bridge.resolveItem}
          poisonSkillLevel={bridge.lifeSkills.getLevel('ls_poison')}
          isStealth={bridge.isStealth()}
          buffsByName={bridge.getBuffsByName()}
          onApplyPoison={(payload) => {
            bridge.onApplyPoison(poisonTarget, payload);
            setPoisonTarget(null);
            setTick((t) => t + 1);
          }}
          onClose={() => setPoisonTarget(null)}
        />
      )}

      {endingState && (
        <GameEndingModal
          endingId={endingState.endingId}
          endings={bridge.catalogs.endings}
          playerName={bridge.getPlayerName()}
          stats={{
            day: timeInfo.day,
            level: bridge.getLevel(),
            fame: bridge.heroProfile.fame,
            kungfuCount: bridge.kungfu.getLearnedList().length,
            companionCount: Math.max(0, partyMembers.length - 1),
            silver: bridge.getSilver(),
          }}
          scenario={bridge.scenario}
          isFatal={endingState.isFatal}
          onContinuePlaying={() => {
            setEndingState(null);
            bridge.onContinueAfterEnding();
            setTick((t) => t + 1);
          }}
          onReturnTitle={() => {
            setEndingState(null);
            bridge.onReturnToTitle();
            setScreen('title');
          }}
          onClose={() => setEndingState(null)}
        />
      )}

      {showJoystick && !inCinematic && (
        <JoyStickBattleControl
          controller={bridge.gamepadController}
          visible={showJoystick}
          onActionPress={bridge.onGamepadAction}
        />
      )}

      {activeVideo && (
        <VideoCutsceneModal
          video={activeVideo}
          onDone={() => {
            setActiveVideo(null);
            window.dispatchEvent(new CustomEvent('wuxia-video-ended', { detail: activeVideo.id }));
          }}
        />
      )}
    </>
  );
}
