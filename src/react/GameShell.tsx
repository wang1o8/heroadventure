import { useEffect, useState } from 'react';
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
import { SHICHEN_NAMES } from '../core/timeSystem';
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
import { GiftModal } from './GiftModal';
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
  miningNodeId?: string;
  bondTab?: 'bonds' | 'sworn' | 'restore';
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
  const [adminDrawerOpen, setAdminDrawerOpen] = useState(false);
  const [featureDrawerOpen, setFeatureDrawerOpen] = useState(false);
  const [showJoystick, setShowJoystick] = useState(false);
  const [, setTick] = useState(0);

  const openOverlay = (next: ReactOverlay, ctx: ModalOpenContext = {}) => {
    bridge.onPlayUiSfx(next === 'none' ? 'close' : 'tab');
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
  }, [screen, overlay, activeVideo, activeStory, endingState, sleepBedLabel, activeChest, giftNpc, stealTarget, poisonTarget]);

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
        setFeatureDrawerOpen(false);
        openOverlay(detail.panel, detail.context ?? {});
      }
    };
    const onReturnTitle = () => {
      setEndingState(null);
      setActiveStory(null);
      setActiveVideo(null);
      setOverlay('none');
      setScreen('title');
    };
    window.addEventListener('wuxia-play-video', onPlayVideo);
    window.addEventListener('wuxia-play-story', onPlayStory);
    window.addEventListener('wuxia-open-sleep', onOpenSleep);
    window.addEventListener('wuxia-open-lockpick', onOpenLockpick);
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
      else if (k === 't') openOverlay(overlay === 'shop' ? 'none' : 'shop');
      else if (k === 'j') openOverlay(overlay === 'journal' ? 'none' : 'journal');
      else if (k === 'o') openOverlay(overlay === 'save' ? 'none' : 'save');
      else if (k === 'n') openOverlay(overlay === 'life' ? 'none' : 'life');
      else if (k === 'h') openOverlay(overlay === 'fief' ? 'none' : 'fief');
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
  const primaryGoal = bridge.storyEngine.getPrimaryTracker(bridge.scenario.flags);
  const partyMembers = bridge.getPartySummary();
  const activePet = bridge.heroProfile.getActivePet();
  const isAdmin = bridge.isAdmin();
  const fiefUnlocked = bridge.isFiefUnlocked();
  const currentMapId = bridge.getCurrentMapId();
  const mapEvents = bridge.storyEngine.getProgressiveMapEvents(currentMapId).filter((e) => !e.done);
  const nextMapEvent = mapEvents[0] ?? null;
  const videos: VideoCutsceneDef[] = bridge.catalogs.videoManifest?.videos ?? [];
  const inCinematic = activeStory !== null || activeVideo !== null;

  return (
    <>
      <div
        className="r-daynight-tint"
        style={{ background: timeInfo.ambientColor, opacity: timeInfo.ambientAlpha }}
      />

      {!inCinematic && (
        <>
          {/* Unified Zero-Overlap Left HUD Stack: Authentic Quest Tracker + Stealth + Admin */}
          <div className="hud-left-stack">
            <div className="orig-quest-tracker">
              <button
                type="button"
                className="oqt-item"
                onClick={() => openOverlay('journal')}
                title="Nhấn để mở Ký sự & Tiến độ Cốt truyện (J)"
              >
                <span className="oqt-title">
                  <span className="oqt-diamond">❖</span>
                  <span>{primaryGoal.title}</span>
                </span>
                <span className="oqt-desc">{primaryGoal.hint.slice(0, 74)}{primaryGoal.hint.length > 74 ? '…' : ''}</span>
              </button>

              {nextMapEvent && nextMapEvent.id !== primaryGoal.storyId && overlay === 'none' && (
                <button
                  type="button"
                  className="oqt-event-btn"
                  onClick={() => bridge.onPlayStoryGraph(nextMapEvent.id)}
                  title={nextMapEvent.title}
                >
                  ★ Sự kiện tại cảnh: {nextMapEvent.title.slice(0, 28)}
                </button>
              )}
            </div>

            <button
              type="button"
              className={`stealth-hud-btn ${bridge.isStealth() ? 'active' : ''}`}
              onClick={() => {
                bridge.onToggleStealth();
                setTick((t) => t + 1);
              }}
              title="Bật/tắt chế độ Đi lặng lẽ (Tiềm hành — phím Q) để hiện tầm nhìn NPC và móc túi/điểm huyệt/đột kích"
            >
              <span>{bridge.isStealth() ? '👁 Đang Đi lặng lẽ [Q]' : '🕶 Đi lặng lẽ [Q]'}</span>
            </button>

            {isAdmin && (
              <div className="admin-hud-wrap">
                <button
                  type="button"
                  className="admin-hud-pill"
                  onClick={() => setAdminDrawerOpen((v) => !v)}
                >
                  👑 ADMIN · Khoi nguyen {adminDrawerOpen ? '▾' : '▸'}
                </button>
                {adminDrawerOpen && (
                  <div className="admin-hud-drawer">
                    <button type="button" className="btn btn-sm" onClick={() => bridge.onAdminAction('all_maps')}>🗺 Mở 449 Map</button>
                    <button type="button" className="btn btn-sm" onClick={() => bridge.onAdminAction('all_kungfu')}>⚔ Học 614 Võ Công</button>
                    <button type="button" className="btn btn-sm" onClick={() => bridge.onAdminAction('all_meridians')}>✦ Thông 84 Huyệt</button>
                    <button type="button" className="btn btn-sm" onClick={() => bridge.onAdminAction('unlock_fief')}>🏡 Mở Gia Viên</button>
                    <button type="button" className="btn btn-sm" onClick={() => bridge.onAdminAction('add_silver')}>💰 +50.000 Bạc</button>
                    <button type="button" className="btn btn-sm" onClick={() => bridge.onAdminAction('goto_village')}>🏘 Về Vô Danh Thôn</button>
                    <button type="button" className="btn btn-sm btn-accent" onClick={() => { setAdminDrawerOpen(false); openOverlay('journal'); }}>📜 Kho {(bridge.storyEngine.index?.totalMasterStories ?? 2113).toLocaleString('vi')} Tuyến & {videos.length} Video</button>
                  </div>
                )}
              </div>
            )}

            <div className="hud-features-wrap">
              <button
                type="button"
                className={`hud-features-toggle ${featureDrawerOpen ? 'active' : ''}`}
                onClick={() => setFeatureDrawerOpen((v) => !v)}
                title="Mở bảng tiện ích giang hồ (Thời báo, Môn phái, Kết duyên, Thú cưng, Thông Thiên Tháp, Sáng chế...)"
              >
                <span>🏮 Giang Hồ {featureDrawerOpen ? '▾' : '▸'}</span>
              </button>
              <button
                type="button"
                className={`hud-features-toggle ${bridge.isMeditating() ? 'active' : ''}`}
                onClick={() => {
                  bridge.onToggleMeditate();
                  setTick((t) => t + 1);
                }}
                title="Tọa Thiền / Điều Tức hồi Sinh lực, Nội lực, Thể lực (Phím Z)"
              >
                <span>{bridge.isMeditating() ? '🧘 Đang Tọa Thiền [Z]' : '🧘 Tọa Thiền [Z]'}</span>
              </button>
              {featureDrawerOpen && (
                <div className="hud-features-drawer">
                  <button type="button" className="btn btn-sm" onClick={() => { setFeatureDrawerOpen(false); openOverlay('news'); }}>📰 Thời Báo</button>
                  <button type="button" className="btn btn-sm" onClick={() => { setFeatureDrawerOpen(false); openOverlay('faction', { factionTab: 'faction' }); }}>⛩ Môn Phái</button>
                  <button type="button" className="btn btn-sm" onClick={() => { setFeatureDrawerOpen(false); openOverlay('bonds', { bondTab: 'bonds' }); }}>💞 Kết Duyên</button>
                  <button type="button" className="btn btn-sm" onClick={() => { setFeatureDrawerOpen(false); openOverlay('pets'); }}>🐾 Thú Cưng</button>
                  <button type="button" className="btn btn-sm" onClick={() => { setFeatureDrawerOpen(false); openOverlay('bounty_board'); }}>📜 Nha Môn</button>
                  <button type="button" className="btn btn-sm" onClick={() => { setFeatureDrawerOpen(false); openOverlay('pagoda'); }}>🗼 Thông Thiên Tháp</button>
                  <button type="button" className="btn btn-sm" onClick={() => { setFeatureDrawerOpen(false); openOverlay('custom_kungfu'); }}>✨ Sáng Chế</button>
                  <button type="button" className="btn btn-sm" onClick={() => { setFeatureDrawerOpen(false); openOverlay('auction'); }}>🏛 Đấu Giá</button>
                  <button type="button" className="btn btn-sm" onClick={() => { setFeatureDrawerOpen(false); openOverlay('gambling'); }}>🎲 Sòng Bạc</button>
                  <button type="button" className="btn btn-sm" onClick={() => { setFeatureDrawerOpen(false); openOverlay('riddle'); }}>🏮 Đố Vui</button>
                  <button type="button" className="btn btn-sm" onClick={() => { setFeatureDrawerOpen(false); openOverlay('competition'); }}>🏆 Lôi Đài</button>
                  <button type="button" className="btn btn-sm" onClick={() => { setFeatureDrawerOpen(false); openOverlay('tutorial'); }}>📘 Cẩm Nang</button>
                  <button type="button" className="btn btn-sm" onClick={() => { setFeatureDrawerOpen(false); setShowJoystick((v) => !v); }}>🎮 {showJoystick ? 'Ẩn Tay Cầm' : 'Bật Tay Cầm'}</button>
                </div>
              )}
            </div>
          </div>

          <div className="state-strip">
            {[
              ['Stamina', 'Thể lực', bridge.heroProfile.stamina, bridge.heroProfile.maxStamina],
              ['Mod', 'Tâm tình', bridge.heroProfile.mood, bridge.heroProfile.maxMood],
              ['State_Rep', 'Danh vọng', bridge.heroProfile.fame, 0],
              ['Coin', 'Bạc', bridge.getSilver(), 0],
            ].map(([icon, label, value, max]) => (
              <div key={icon} className="state-item" title={String(label)}>
                <img src={`./assets/ui/${icon}.png`} alt="" />
                <div>
                  <span>{label}</span> <b>{value}</b>
                  {Number(max) > 0 && (
                    <div className="state-track">
                      <i style={{ width: `${Math.min(100, (Number(value) * 100) / Number(max))}%` }} />
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="time-dial" title={timeInfo.label}>
            <div className="time-wheel" style={{ transform: `rotate(${(6 - timeInfo.hour) * 30}deg)` }}>
              <img src="./assets/ui/TimePanel_Sun.png" className="sun" alt="" />
              <img src="./assets/ui/TimePanel_Moon.png" className="moon" alt="" />
            </div>
            <img src="./assets/ui/TimePanel_Overlay.png" className="dial-overlay" alt="" />
            {SHICHEN_NAMES.map((name, i) => {
              const a = ((i - timeInfo.hour) * Math.PI) / 6;
              return (
                <small
                  key={name}
                  style={{
                    left: `${50 + 34 * Math.sin(a)}%`,
                    top: `${50 - 34 * Math.cos(a)}%`,
                    transform: `translate(-50%, -50%) rotate(${a}rad)`,
                  }}
                >
                  {name}
                </small>
              );
            })}
            <b>{timeInfo.name}</b>
            <span>Ngày {timeInfo.day}</span>
          </div>

          <div className="right-icons skill-icons">
            <button title="Võ công (K)" onClick={() => openOverlay('kungfu')}>
              <img src="./assets/ui/icon_wuxue.png" alt="" />
              <span>Võ công</span>
            </button>
            <button title="Kinh mạch & Võ đạo (V)" onClick={() => openOverlay('meridian')}>
              <img src="./assets/ui/icon_wudao.png" alt="" />
              <span>Kinh mạch</span>
            </button>
          </div>

          <div className="journal-tools">
            {fiefUnlocked && (
              <button title="Vô Danh Gia Viên & DLC (H)" onClick={() => openOverlay('fief')}>
                <img src="./assets/ui/menu/ui_jiayuan.png" alt="Gia Viên" />
              </button>
            )}
            <button title="Ký sự & Cốt truyện (J)" onClick={() => openOverlay('journal')}>
              <img src="./assets/ui/Main_Story.png" alt="Ký sự" />
            </button>
            <button title="Hệ thống & Lưu / Tải (O)" onClick={() => openOverlay('save')}>
              <img src="./assets/ui/ui_cundang.png" alt="Hệ thống" />
            </button>
          </div>
        </>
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
          scenario={bridge.scenario}
          storyEngine={bridge.storyEngine}
          currentMapId={currentMapId}
          isAdmin={isAdmin}
          videos={videos}
          quests={bridge.getQuests()}
          bounties={bridge.catalogs.bounties}
          completedBounties={bridge.heroProfile.completedBounties}
          isQuestReady={bridge.isQuestReady}
          isQuestClaimed={bridge.isQuestClaimed}
          getItemName={(id) => bridge.resolveItem(id)?.name}
          locate={(id) => bridge.calendar.directory(Math.floor(timeInfo.hour * 8)).find((n) => n.id === id)?.mapId}
          onClaimQuest={(id) => {
            bridge.onClaimQuest(id);
            setTick((t) => t + 1);
          }}
          onCompleteBounty={(b) => {
            bridge.onCompleteBounty(b);
            setTick((t) => t + 1);
          }}
          onTravel={(id) => bridge.onTravel(id)}
          onStartBattle={(enc) => bridge.onStartBattle(enc)}
          onPlayStoryGraph={(stId) => bridge.onPlayStoryGraph(stId)}
          onPlayVideo={(vid) => setActiveVideo(vid)}
          onClose={() => openOverlay('none')}
        />
      )}

      {overlay === 'save' && (
        <SaveModal
          muted={bridge.getMuted()}
          bgmVolume={bridge.getBgmVolume()}
          sfxVolume={bridge.getSfxVolume()}
          thumbnails={bridge.catalogs.colorMinimaps}
          fiefUnlocked={fiefUnlocked}
          onOpenAchievements={() => openOverlay('achievements')}
          onOpenHandbook={() => openOverlay('handbook')}
          onOpenFief={() => openOverlay('fief')}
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
          onClose={() => openOverlay('none')}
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
          onCheatCaught={bridge.onGamblingCheatCaught}
          onClose={() => openOverlay('none')}
        />
      )}

      {overlay === 'riddle' && (
        <RiddleModal
          group={modalCtx.riddleGroup}
          npcId={modalCtx.riddleNpcId}
          onGrantRewards={(sil, rep) => {
            bridge.onRiddleRewards(sil, rep);
            setTick((t) => t + 1);
          }}
          onClose={() => openOverlay('none')}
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
          onClose={() => openOverlay('none')}
        />
      )}

      {overlay === 'bonds' && (
        <BondSwornModal
          initialTab={modalCtx.bondTab ?? 'bonds'}
          candidates={bridge.getBondCandidates()}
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
          onClose={() => openOverlay('none')}
        />
      )}

      {overlay === 'faction' && (
        <FactionTradeModal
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
          onTravelToTarget={(mapId) => {
            openOverlay('none');
            bridge.onTravel(mapId);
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
