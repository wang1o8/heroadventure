import { ArchiveModal, type Handbook } from './ArchiveModal';
import type { NpcCalendar } from '../world/npcCalendar';
import { SHICHEN_NAMES } from '../core/timeSystem';
import { useEffect, useState } from 'react';
import './react.css';
import { CharacterCreate, type CreatedProfile } from './CharacterCreate';
import { IntroCutscene, type IntroCue } from './IntroCutscene';
import { JournalModal } from './JournalModal';
import { KungfuModal } from './KungfuModal';
import { LifeSkillsModal } from './LifeSkillsModal';
import { PrologueModal, type PrologueResult } from './PrologueModal';
import { SaveModal } from './SaveModal';
import { ShopModal } from './ShopModal';
import { TitleScreen } from './TitleScreen';
import type { HeroProfileSystem, MartialDaoPath } from '../core/heroAttributes';
import type { KungfuSystem } from '../core/kungfuSystem';
import type { LifeSkillDef, LifeSkillSystem } from '../core/lifeSkills';
import type { EquipSlot, ItemDef } from '../core/playerState';
import type { FullSaveSlot } from '../core/saveDB';
import type { ForgeSystem } from '../core/shopSystem';
import type { ScenarioVM } from '../story/scenarioVM';

export type GameScreen = 'title' | 'create' | 'intro' | 'prologue' | 'playing';
export type ReactOverlay = 'none' | 'kungfu' | 'shop' | 'journal' | 'save' | 'life' | 'appearance' | 'achievements' | 'handbook';

export interface GameShellBridge {
  calendar:NpcCalendar;
  book:Handbook;
  getLevel:()=>number;
  getLook:()=>string;
  changeLook:(id:string)=>void;
  gameTitle: string;
  hasSave: boolean;
  introCues: IntroCue[];
  opening: { key: string; speaker: number; text: string }[];
  kungfu: KungfuSystem;
  forge: ForgeSystem;
  scenario: ScenarioVM;
  heroProfile: HeroProfileSystem;
  lifeSkills: LifeSkillSystem;
  getPartyNames: () => string[];
  getItems: () => ItemDef[];
  getSilver: () => number;
  isBusy: () => boolean;
  getMuted: () => boolean;
  getTimeLabel: () => { hour: number; day: number; name: string; label: string; ambientColor: string; ambientAlpha: number };
  onStartNewGame: (profile: CreatedProfile, prologue: PrologueResult) => void;
  onContinueGame: () => void;
  onUpgradeKungfu: (id: string, cost: number) => void;
  onUnlockAcupoint: (id: string, cost: number) => void;
  onBuyItem: (item: ItemDef) => void;
  onForgeSlot: (slot: EquipSlot, cost: number) => void;
  onTrainLifeSkill: (skill: LifeSkillDef) => void;
  onUpgradeDao: (pathId: MartialDaoPath['id']) => void;
  onRest: () => void;
  onTravel: (mapId: string) => void;
  onStartBattle: (encounterId: string) => void;
  onSaveSlot: (slotId: number) => Promise<void>;
  onLoadSlot: (slot: FullSaveSlot) => void;
  onToggleMute: () => void;
}

export function GameShell({ bridge }: { bridge: GameShellBridge }) {
  const [screen, setScreen] = useState<GameScreen>('title');
  const [pendingProfile, setPendingProfile] = useState<CreatedProfile | null>(null);
  const [overlay, setOverlay] = useState<ReactOverlay>('none');
  const [, setTick] = useState(0);

  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent('wuxia-screen-change', {
        detail: { screen, overlayOpen: overlay !== 'none', overlay },
      }),
    );
  }, [screen, overlay]);

  useEffect(() => {
    if (screen !== 'playing') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (e.repeat || e.defaultPrevented || bridge.isBusy()) return;
      const k = e.key.toLowerCase();
      if (k === 'escape') setOverlay('none');
      else if (k === 'k') setOverlay((o) => (o === 'kungfu' ? 'none' : 'kungfu'));
      else if (k === 't') setOverlay((o) => (o === 'shop' ? 'none' : 'shop'));
      else if (k === 'j') setOverlay((o) => (o === 'journal' ? 'none' : 'journal'));
      else if (k === 'o') setOverlay((o) => (o === 'save' ? 'none' : 'save'));
      else if (k === 'n') setOverlay((o) => (o === 'life' ? 'none' : 'life'));
    };
    const switchPanel = (e:Event) => setOverlay((e as CustomEvent<ReactOverlay>).detail);
    window.addEventListener('game-panel',switchPanel);
    const refresh = () => setTick((t) => t + 1);
    const id = window.setInterval(refresh, 1000);
    window.addEventListener('keydown', onKey);
    window.addEventListener('wuxia-state-updated', refresh);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('game-panel',switchPanel);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('wuxia-state-updated', refresh);
    };
  }, [screen]);

  if (screen === 'title') {
    return (
      <TitleScreen
        gameTitle={bridge.gameTitle}
        hasSave={bridge.hasSave}
        onNewGame={() => setScreen('create')}
        onContinue={() => {
          setScreen('playing');
          bridge.onContinueGame();
        }}
      />
    );
  }

  if (screen === 'create') {
    return (
      <CharacterCreate
        onBack={() => setScreen('title')}
        onConfirm={(profile) => {
          setPendingProfile(profile);
          setScreen('intro');
        }}
      />
    );
  }

  if (screen === 'intro') {
    return (
      <IntroCutscene
        cues={bridge.introCues}
        onFinish={() => setScreen('prologue')}
      />
    );
  }

  if (screen === 'prologue') {
    return (
      <PrologueModal lines={bridge.opening} player={pendingProfile}
        onComplete={(pro) => {
          setScreen('playing');
          if (pendingProfile) bridge.onStartNewGame(pendingProfile, pro);
        }}
      />
    );
  }

  const timeInfo = bridge.getTimeLabel();
  const activeStep = bridge.scenario.getActiveStep();

  return (
    <>
      <div
        className="r-daynight-tint"
        style={{ background: timeInfo.ambientColor, opacity: timeInfo.ambientAlpha }}
      />

      <div className="r-tracker" onClick={() => setOverlay('journal')} title="Mở Nhật ký cốt truyện (J)">
        {activeStep ? (
          <div className="r-tracker-quest">
            <small>{activeStep.chapter.title}</small>
            <strong>○ {activeStep.step.label}</strong>
          </div>
        ) : (
          <div className="r-tracker-quest">
            <small>Hoàn thành chính tuyến</small>
            <strong>★ Giang hồ tự do hành tẩu</strong>
          </div>
        )}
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
            <div><span>{label}</span> <b>{value}</b>
              {Number(max) > 0 && <div className="state-track"><i style={{width: Math.min(100,Number(value)*100/Number(max))+'%'}} /></div>}
            </div>
          </div>
        ))}
      </div>
      <div className="time-dial" title={timeInfo.label}>
        <div className="time-wheel" style={{transform: `rotate(${(6-timeInfo.hour)*30}deg)`}}>
          <img src="./assets/ui/TimePanel_Sun.png" className="sun" alt="" />
          <img src="./assets/ui/TimePanel_Moon.png" className="moon" alt="" />
        </div>
        <img src="./assets/ui/TimePanel_Overlay.png" className="dial-overlay" alt="" />
        {SHICHEN_NAMES.map((name, i) => {
          const a = (i-timeInfo.hour)*Math.PI/6;
          return <small key={name} style={{left: (50+34*Math.sin(a))+'%', top: (50-34*Math.cos(a))+'%', transform: `translate(-50%, -50%) rotate(${a}rad)`}}>{name}</small>;
        })}
        <b>{timeInfo.name}</b><span>Ngày {timeInfo.day}</span>
      </div>
      <div className="right-icons skill-icons">
        <button title="Võ công (K)" onClick={() => setOverlay('kungfu')}><img src="./assets/ui/icon_wuxue.png" alt=""/><span>Võ công</span></button>
        <button title="Võ đạo và năng lực (N)" onClick={() => setOverlay('life')}><img src="./assets/ui/icon_wudao.png" alt=""/><span>Năng lực</span></button>
      </div>
      <div className="journal-tools">
        <button title="Ký sự (J)" onClick={() => setOverlay('journal')}><img src="./assets/ui/Main_Story.png" alt="Ký sự"/></button>
        <button title="Lưu, tải và âm thanh (O)" onClick={() => setOverlay('save')}><img src="./assets/ui/ui_cundang.png" alt="Lưu và tải"/></button>
      </div>
      <button className="shop-shortcut" onClick={() => setOverlay('shop')} title="Cửa hàng (T)">Cửa hàng</button>

      {(overlay==='handbook'||overlay==='appearance'||overlay==='achievements') &&
        <ArchiveModal key={overlay} page={overlay} bridge={bridge} close={()=>setOverlay('none')}/>}
      {overlay === 'life' && (
        <LifeSkillsModal
          profile={bridge.heroProfile}
          lifeSkills={bridge.lifeSkills}
          partyNames={bridge.getPartyNames()}
          onTrainSkill={(s) => {
            bridge.onTrainLifeSkill(s);
            setTick((t) => t + 1);
          }}
          onUpgradeDao={(p) => {
            bridge.onUpgradeDao(p);
            setTick((t) => t + 1);
          }}
          onRest={() => {
            bridge.onRest();
            setTick((t) => t + 1);
          }}
          onClose={() => setOverlay('none')}
        />
      )}

      {overlay === 'kungfu' && (
        <KungfuModal
          kungfu={bridge.kungfu}
          silver={bridge.getSilver()}
          onUpgradeKungfu={(id, cost) => {
            bridge.onUpgradeKungfu(id, cost);
            setTick((t) => t + 1);
          }}
          onUnlockAcupoint={(id, cost) => {
            bridge.onUnlockAcupoint(id, cost);
            setTick((t) => t + 1);
          }}
          onClose={() => setOverlay('none')}
        />
      )}

      {overlay === 'shop' && (
        <ShopModal
          items={bridge.getItems()}
          silver={bridge.getSilver()}
          forge={bridge.forge}
          onBuy={(item) => {
            bridge.onBuyItem(item);
            setTick((t) => t + 1);
          }}
          onForge={(slot, cost) => {
            bridge.onForgeSlot(slot, cost);
            setTick((t) => t + 1);
          }}
          onClose={() => setOverlay('none')}
        />
      )}

      {overlay === 'journal' && (
        <JournalModal
          scenario={bridge.scenario}
          locate={id=>bridge.calendar.directory(Math.floor(timeInfo.hour*8)).find(n=>n.id===id)?.mapId}
          onTravel={(id) => bridge.onTravel(id)}
          onStartBattle={(enc) => bridge.onStartBattle(enc)}
          onClose={() => setOverlay('none')}
        />
      )}

      {overlay === 'save' && (
        <SaveModal
          muted={bridge.getMuted()}
          onToggleMute={() => {
            bridge.onToggleMute();
            setTick((t) => t + 1);
          }}
          onSaveSlot={bridge.onSaveSlot}
          onLoadSlot={(slot) => {
            setOverlay('none');
            bridge.onLoadSlot(slot);
          }}
          onClose={() => setOverlay('none')}
        />
      )}
    </>
  );
}
