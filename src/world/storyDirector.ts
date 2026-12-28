import { Assets, Container, Graphics, Sprite, Text, TextStyle, Texture } from 'pixi.js';
import type { CameraController } from '../core/camera';
import { gridToWorld } from '../core/isoMath';
import type { DialogStep } from '../story/storyEngine';
import { CharacterAnimator, getClipMeta, type AnimAction } from './animator';
import { npcSprite } from './npcAppearance';
import type { HeroController } from './hero';
import type { NpcManager, SpawnedNpc } from './npcManager';

export interface StoryDirectorCallbacks {
  onBgm?: (path: string, cmd: number, autoDefault: boolean) => void;
  onSfx?: (path: string) => void;
  onMap?: (mapId: string, x: number, y: number) => void;
  onOverworld?: (worldMapId: string, areaId: string) => void;
  onStealth?: (on: boolean) => void;
  onPlayerVisible?: (visible: boolean) => void;
  onDoor?: (doorId: number, open: boolean, forceLock: boolean) => void;
  onGateway?: (saveId: number, show: boolean, x: number, y: number) => void;
  onMiscVisible?: (isBox: boolean, miscId: number, boxId: number, show: boolean) => void;
  onBuildingHp?: (saveId: number, broken: boolean, ani: boolean) => void;
  onBuildingMove?: (saveId: number, x: number, y: number, sec: number) => void;
  onLight?: (saveId: number, on: boolean) => void;
  onHeadName?: (cmd: number) => void;
  onRevertName?: (uid: number, mode: number) => void;
  onFlockScare?: () => void;
  onWeatherRain?: (on: boolean, power: number, instant: boolean) => void;
  onWeatherSnow?: (on: boolean) => void;
  onEndingUi?: (pics: string[], texts: string[], clearStage: boolean) => void;
  onCameraScale?: (ratio: number, fast: boolean) => void;
  onSchedule?: (uid: number, cmd: number) => void;
  onJump?: (uid: number, mapId: string, x: number, y: number) => void;
}

interface StoryTempActor {
  uid: number;
  name: string;
  a: number;
  b: number;
  x: number;
  y: number;
  dir: 'Z' | 'B';
  facingRight: boolean;
  action: AnimAction;
  holdPose: boolean;
  container: Container;
  sprite: Sprite;
  label: Text;
  animator: CharacterAnimator;
}

interface ActionTimerState {
  action: AnimAction;
  remain: number;
  holdPose: boolean;
  holdLastFrame: boolean;
  snappedLast?: boolean;
}

interface ActiveMove {
  targetA: number;
  targetB: number;
  speedPx: number;
  action: AnimAction;
}

interface EmoteBubble {
  container: Container;
  uid: number;
  remain: number;
  maxDur: number;
}

interface FxBurst {
  gfx: Graphics;
  remain: number;
  maxDur: number;
}

const NAME_STYLE = new TextStyle({
  fontFamily: 'Segoe UI, system-ui, sans-serif',
  fontSize: 12,
  fontWeight: '700',
  fill: 0xffe8a3,
  stroke: { color: 0x1b120b, width: 3 },
});

const EMOTE_STYLE = new TextStyle({
  fontFamily: 'Segoe UI, system-ui, sans-serif',
  fontSize: 18,
  fontWeight: '800',
  fill: 0x2b1509,
});

const EMOTE_GLYPHS: Record<string, { sym: string; color: number }> = {
  ganga: { sym: '…', color: 0xd6f4ff },
  duihua: { sym: '⋯', color: 0xfff0b8 },
  kaiqiao: { sym: '💡', color: 0xffeb68 },
  lingluan: { sym: '?!', color: 0xe6e0d4 },
  haose: { sym: '😍', color: 0xffd4e2 },
  zhongdu: { sym: '☠', color: 0xd6ffa8 },
  shuijiao: { sym: 'Zz', color: 0xd9ecff },
  chijing: { sym: '❗', color: 0xfff0b8 },
  jingya: { sym: '❗', color: 0xfff0b8 },
  fennu: { sym: '💢', color: 0xffd2c4 },
  nu: { sym: '💢', color: 0xffd2c4 },
  yiwen: { sym: '❓', color: 0xd9ecff },
  wenhao: { sym: '❓', color: 0xd9ecff },
  han: { sym: '💧', color: 0xd6f4ff },
  wuyu: { sym: '…', color: 0xe6e0d4 },
  haixiu: { sym: '❤', color: 0xffd4e2 },
  gaoxing: { sym: '✦', color: 0xfff4b0 },
  kaixin: { sym: '✦', color: 0xfff4b0 },
  ku: { sym: '💦', color: 0xcceeff },
};

export interface ResolvedUnityAction {
  action: AnimAction;
  holdPose: boolean;
  holdLastFrame: boolean;
}

export function resolveUnityAction(raw: string): ResolvedUnityAction {
  const s = (raw || '').trim().toLowerCase();
  if (!s) return { action: 'stand1', holdPose: false, holdLastFrame: false };

  // Terminal / downed / fainted poses (held indefinitely until another anim/move/cleanup)
  if (/battleidle/.test(s)) return {action:'stand2', holdPose:true, holdLastFrame:false};
  if (/deadlast/.test(s)) {
    return { action: 'die', holdPose: true, holdLastFrame: true };
  }
  if (/down|fall|knockdown/.test(s)) {
    return { action: 'die', holdPose: true, holdLastFrame: false };
  }
  if (/die|dead|dao|yun|faint|lie/.test(s)) {
    return { action: 'die', holdPose: true, holdLastFrame: false };
  }

  // Sitting / meditating / sleeping poses (held)
  if (/sit|zuo|medit|dazuo|sleep|rest|kneel|kowtow|pray/.test(s)) {
    return { action: 'sit', holdPose: true, holdLastFrame: false };
  }

  // Greetings / salutes / bows (brief emote pulse)
  if (/hello|salute|bow|greet/.test(s)) {
    return { action: 'spe1', holdPose: false, holdLastFrame: false };
  }

  // Combat / movement / work clips
  if (/skill|jue|zhao|cast|ability/.test(s)) {
    return { action: 'skill', holdPose: false, holdLastFrame: false };
  }
  if (/attack|gongji|kan|ci|pi|da|fight|anqi|hidwep|sattack/.test(s)) {
    return { action: 'attack', holdPose: false, holdLastFrame: false };
  }
  if (/parry|gedang|defend/.test(s)) {
    return { action: 'parry', holdPose: false, holdLastFrame: false };
  }
  if (/hurt|shouji|bei|beat|hit|break|crash/.test(s)) {
    return { action: 'hit', holdPose: false, holdLastFrame: false };
  }
  if (/work|craft|mine|fish|cook|dig|living/.test(s)) {
    return { action: 'work1', holdPose: false, holdLastFrame: false };
  }
  if (/walk|run|move|dash|qianxing/.test(s)) {
    return { action: 'walk', holdPose: false, holdLastFrame: false };
  }
  if (/spe3/.test(s)) {
    return { action: 'spe3', holdPose: false, holdLastFrame: false };
  }
  if (/spe2/.test(s)) {
    return { action: 'spe2', holdPose: false, holdLastFrame: false };
  }
  if (/spe1|special1|cheer|laugh/.test(s)) {
    return { action: 'spe1', holdPose: false, holdLastFrame: false };
  }
  if (/stand|idle|normal|up/.test(s)) {
    return { action: 'stand1', holdPose: false, holdLastFrame: false };
  }
  return { action: 'stand2', holdPose: false, holdLastFrame: false };
}

export function mapUnityAction(raw: string): AnimAction {
  return resolveUnityAction(raw).action;
}

/**
 * Live 2.5D Cutscene Director: executes all 34 Unity ScenarioGraph choreography step types
 * (spawn/copy_role/despawn, isometric movement, jump, facing, sprite action clips, head emote bubbles,
 * camera pans/zoom, screen shakes, visual effects, audio BGM/SFX, doors/gateways, weather & flock scares).
 */
export class StoryDirector {
  private readonly tempActors = new Map<number, StoryTempActor>();
  private readonly moves = new Map<number, ActiveMove>();
  private readonly actionTimers = new Map<number, ActionTimerState>();
  private readonly emotes: EmoteBubble[] = [];
  private readonly fxList: FxBurst[] = [];
  private readonly pausedSchedules = new Set<number>();
  private bubbleTex: Texture | null = null;
  private active = false;
  private cameraActor: number | null = null;
  private callbacks: StoryDirectorCallbacks;

  cameraFocus: { a: number; b: number; x: number; y: number } | null = null;
  cameraZoomTarget: number | null = null;
  shakeRemain = 0;
  shakeStrength = 0;

  constructor(
    private readonly hero: HeroController,
    private readonly npcManager: NpcManager,
    private readonly camera: CameraController,
    private readonly getEntityLayer: () => Container,
    callbacks: StoryDirectorCallbacks = {},
  ) {
    this.callbacks = callbacks;
  }

  setCallbacks(callbacks: StoryDirectorCallbacks): void {
    this.callbacks = callbacks;
  }

  get isActive(): boolean {
    return this.active;
  }

  begin(): void {
    this.active = true;
    if (!this.bubbleTex) {
      void Assets.load('./assets/ui/dialog/Bubble.png')
        .then((t) => {
          this.bubbleTex = t as Texture;
        })
        .catch(() => {});
    }
  }

  private readonly staged = new Map<number, { a: number; b: number; visible: boolean }>();

  cleanup(): void {
    for (const [uid, home] of this.staged) {
      const actor = this.npcManager.findByUid(uid);
      if (!actor) continue;
      this.setActorCoords(uid, home.a, home.b);
      actor.container.visible = home.visible;
      actor.animator.setState('Z', 'stand1');
    }
    this.staged.clear();
    this.active = false;
    this.cameraActor = null;
    const layer = this.getEntityLayer();
    for (const actor of this.tempActors.values()) {
      layer.removeChild(actor.container);
      actor.container.destroy({ children: true });
    }
    this.tempActors.clear();
    this.moves.clear();
    this.actionTimers.clear();
    this.pausedSchedules.clear();
    for (const em of this.emotes) {
      layer.removeChild(em.container);
      em.container.destroy({ children: true });
    }
    this.emotes.length = 0;
    for (const fx of this.fxList) {
      layer.removeChild(fx.gfx);
      fx.gfx.destroy();
    }
    this.fxList.length = 0;
    this.cameraFocus = null;
    this.cameraZoomTarget = null;
    this.shakeRemain = 0;
    this.shakeStrength = 0;
    this.hero.container.visible = true;
    this.camera.follow();
  }

  private getActorCoords(uid: number): { a: number; b: number; x: number; y: number } | null {
    if (uid === 0) return { a: this.hero.a, b: this.hero.b, x: this.hero.x, y: this.hero.y };
    const temp = this.tempActors.get(uid);
    if (temp) return { a: temp.a, b: temp.b, x: temp.x, y: temp.y };
    const res = this.npcManager.findByUid(uid);
    if (res) return { a: res.a, b: res.b, x: res.x, y: res.y };
    return null;
  }

  private setActorCoords(uid: number, a: number, b: number): void {
    const [wx, wy] = gridToWorld(a, b);
    if (uid === 0) {
      this.hero.place(a, b);
      return;
    }
    const temp = this.tempActors.get(uid);
    if (temp) {
      temp.a = a;
      temp.b = b;
      temp.x = wx;
      temp.y = wy;
      temp.container.position.set(wx, wy);
      temp.container.zIndex = wy * 100 + 3;
      return;
    }
    const res = this.npcManager.findByUid(uid);
    if (res) {
      res.a = a;
      res.b = b;
      res.x = wx;
      res.y = wy;
      res.container.position.set(wx, wy);
      res.container.zIndex = wy * 100 + 2;
    }
  }

  private setActorFacing(uid: number, dx: number, dy: number): void {
    const dir: 'Z' | 'B' = dy < 0 ? 'B' : 'Z';
    const facingRight = dx >= 0;
    if (uid === 0) {
      this.hero.setStoryFacing(dir, facingRight);
      return;
    }
    const temp = this.tempActors.get(uid);
    if (temp) {
      temp.dir = dir;
      temp.facingRight = facingRight;
      temp.sprite.scale.x = dir === 'Z' ? (facingRight ? 1 : -1) : (facingRight ? -1 : 1);
      return;
    }
    const res = this.npcManager.findByUid(uid);
    if (res) {
      res.sprite.scale.x = dir === 'Z' ? (facingRight ? 1 : -1) : (facingRight ? -1 : 1);
      res.animator.setState(dir, res.animator.action);
    }
  }

  private spawnActor(uid: number, name: string, spriteId: string, a: number, b: number, dirCode = 0): void {
    if (!uid || this.tempActors.has(uid)) return;
    const resident = this.npcManager.findByUid(uid);
    if (resident) {
      if (!this.staged.has(uid)) this.staged.set(uid, {
        a: resident.a, b: resident.b, visible: resident.container.visible,
      });
      resident.container.visible = true;
      if (a || b) this.setActorCoords(uid, a, b);
      this.setActorFacing(uid, dirCode === 0 || dirCode === 3 ? 1 : -1, dirCode >= 2 ? -1 : 1);
      return;
    }
    const layer = this.getEntityLayer();
    const sa = a === 0 && b === 0 ? this.hero.a + 2 : a;
    const sb = a === 0 && b === 0 ? this.hero.b + 1 : b;
    const [wx, wy] = gridToWorld(sa, sb);

    const container = new Container();
    container.position.set(wx, wy);
    container.zIndex = wy * 100 + 3;

    const shadow = new Graphics();
    shadow.ellipse(0, 0, 15, 6).fill({ color: 0x16110e, alpha: 0.45 });

    const animator = new CharacterAnimator(spriteId || '100');
    const sp = new Sprite(Texture.WHITE);
    sp.anchor.set(0.5, 0.96);
    sp.width = 24;
    sp.height = 56;
    sp.alpha = 0.01;

    const label = new Text({ text: name, style: NAME_STYLE, resolution: 4 });
    label.anchor.set(0.5, 1);
    label.scale.set(0.68);
    label.position.set(0, -76);

    container.addChild(shadow, sp, label);
    layer.addChild(container);

    const dir: 'Z' | 'B' = dirCode >= 2 ? 'B' : 'Z';
    const facingRight = dirCode === 0 || dirCode === 3;
    const actor: StoryTempActor = {
      uid,
      name,
      a: sa,
      b: sb,
      x: wx,
      y: wy,
      dir,
      facingRight,
      action: 'stand1',
      holdPose: false,
      container,
      sprite: sp,
      label,
      animator,
    };
    this.tempActors.set(uid, actor);

    void animator.preload(['stand1', 'walk', 'stand2'], ['Z', 'B']).then(() => {
      const tex = animator.sample(0);
      if (tex && !sp.destroyed) {
        sp.texture = tex;
        sp.scale.set(dir === 'Z' ? (facingRight ? 1 : -1) : (facingRight ? -1 : 1), 1);
        sp.alpha = 1;
        label.position.set(0, -Math.max(48, tex.height) - 6);
      }
    });
  }

  private spawnEmoteBubble(uid: number, emoteKey: string): void {
    const pos = this.getActorCoords(uid);
    if (!pos) return;
    const layer = this.getEntityLayer();
    const key = emoteKey.toLowerCase().replace(/[^a-z]/g, '');
    const meta = EMOTE_GLYPHS[key] ?? { sym: '❗', color: 0xfff2cc };

    const container = new Container();
    container.position.set(pos.x, pos.y - 96);
    container.zIndex = pos.y * 100 + 80;

    if (this.bubbleTex) {
      const bg = new Sprite(this.bubbleTex);
      bg.anchor.set(0.5, 0.85);
      bg.scale.set(0.42);
      container.addChild(bg);
    } else {
      const bg = new Graphics();
      bg.roundRect(-18, -32, 36, 28, 8).fill({ color: meta.color, alpha: 0.96 }).stroke({ color: 0x5c3a1d, width: 2 });
      container.addChild(bg);
    }

    const txt = new Text({ text: meta.sym, style: EMOTE_STYLE, resolution: 3 });
    txt.anchor.set(0.5, 0.5);
    txt.position.set(0, -21);
    container.addChild(txt);

    layer.addChild(container);
    this.emotes.push({ container, uid, remain: 1.6, maxDur: 1.6 });
  }

  private spawnFxBurst(a: number, b: number): void {
    const layer = this.getEntityLayer();
    const [wx, wy] = a === 0 && b === 0 ? [this.hero.x, this.hero.y] : gridToWorld(a, b);
    const gfx = new Graphics();
    gfx.position.set(wx, wy - 20);
    gfx.zIndex = wy * 100 + 60;
    layer.addChild(gfx);
    this.fxList.push({ gfx, remain: 0.65, maxDur: 0.65 });
  }

  /** Execute a single non-blocking choreography command from ScenarioGraph (all 34 step types). */
  execute(step: DialogStep): void {
    if (!this.active) this.begin();

    switch (step.t) {
      case 'spawn':
        if (step.uid) {
          this.spawnActor(
            step.uid,
            step.n ?? `Nhân vật #${step.uid}`,
            npcSprite(step.uid, step.sp || this.npcManager.findByUid(step.uid)?.def.spriteId),
            step.x ?? 0,
            step.y ?? 0,
            step.dir ?? 0,
          );
        }
        break;

      case 'copy_role': {
        const srcUid = step.uid ?? 0;
        const tempUid = step.tempId ?? 0;
        if (!tempUid) break;
        const src = this.npcManager.findByUid(srcUid) ?? this.tempActors.get(srcUid);
        const pos = this.getActorCoords(srcUid) ?? { a: this.hero.a + 1, b: this.hero.b + 1, x: this.hero.x, y: this.hero.y };
        const name = src && 'def' in src ? src.def.name : src ? src.name : `Nhân vật #${tempUid}`;
        const spriteId = npcSprite(srcUid, src && 'def' in src ? src.def.spriteId : src?.animator.charId ?? step.sp);
        this.spawnActor(tempUid, name, spriteId || '100', pos.a, pos.b, step.dir ?? 0);
        break;
      }

      case 'despawn':
        if (step.uid) {
          this.actionTimers.delete(step.uid);
          this.moves.delete(step.uid);
          if (this.cameraActor === step.uid) {
            this.cameraActor = null;
            this.cameraFocus = null;
          }
          const resident = this.npcManager.findByUid(step.uid);
          if (resident && this.staged.has(step.uid)) resident.container.visible = false;
          const a = this.tempActors.get(step.uid);
          if (a) {
            this.getEntityLayer().removeChild(a.container);
            a.container.destroy({ children: true });
            this.tempActors.delete(step.uid);
          }
        }
        break;

      case 'move': {
        const uid = step.uid ?? 0;
        const tx = step.x ?? 0;
        const ty = step.y ?? 0;
        if (tx !== 0 || ty !== 0) {
          this.actionTimers.delete(uid);
          const temp = this.tempActors.get(uid);
          if (temp) temp.holdPose = false;
          const animator = uid === 0 ? this.hero.animator : temp?.animator ?? this.npcManager.findByUid(uid)?.animator;
          const action = step.dash && animator && getClipMeta(animator.charId, 'Z', 'unity:Run')
            ? 'unity:Run' : 'walk';
          if (animator) void animator.preload([action], ['Z', 'B']);
          this.moves.set(uid, { targetA: tx, targetB: ty, speedPx: step.dash ? 320 : 145, action });
        }
        break;
      }

      case 'jump': {
        const uid = step.uid ?? 0;
        const tx = step.x ?? 0;
        const ty = step.y ?? 0;
        const targetMap = step.map && step.map !== '-1' && step.map !== '0' ? step.map : '';
        this.moves.delete(uid);
        if (uid === 0 && targetMap) {
          this.callbacks.onJump?.(uid, targetMap, tx, ty);
        } else if (tx !== 0 || ty !== 0) {
          this.setActorCoords(uid, tx, ty);
        }
        break;
      }

      case 'dir': {
        const uid = step.uid ?? 0;
        if (step.target) {
          const selfPos = this.getActorCoords(uid);
          const tgtPos = this.getActorCoords(step.target);
          if (selfPos && tgtPos) {
            this.setActorFacing(uid, tgtPos.x - selfPos.x, tgtPos.y - selfPos.y);
            break;
          }
        }
        if (step.auto && uid > 0) {
          const selfPos = this.getActorCoords(uid);
          if (selfPos) {
            this.setActorFacing(uid, this.hero.x - selfPos.x, this.hero.y - selfPos.y);
            break;
          }
        }
        const d = step.d ?? 0;
        const dx = d === 0 || d === 3 ? 1 : -1;
        const dy = d < 2 ? 1 : -1;
        this.setActorFacing(uid, dx, dy);
        break;
      }

      case 'anim': {
        const uid = step.uid ?? 0;
        const raw = step.a?.trim() ?? '';
        const resolved = resolveUnityAction(raw);
        const actor = uid === 0 ? this.hero : this.tempActors.get(uid) ?? this.npcManager.findByUid(uid);
        // Scenario commands name controller states, including their numbered variants.
        const exact = ('unity:' + (raw === 'DeadLast' ? 'Dead' : raw)) as AnimAction;
        const direction = actor && 'dir' in actor ? actor.dir : actor?.animator.dir;
        const clip = actor && getClipMeta(actor.animator.charId, direction ?? 'Z', exact);
        if (clip) resolved.action = exact;
        if (uid === 0) {
          void this.hero.animator.preload([resolved.action], ['Z', 'B']);
        } else {
          const temp = this.tempActors.get(uid);
          if (temp) {
            temp.action = resolved.action;
            temp.holdPose = resolved.holdPose;
            void temp.animator.preload([resolved.action], ['Z', 'B']);
          } else {
            const res = this.npcManager.findByUid(uid);
            if (res) void res.animator.preload([resolved.action], ['Z', 'B']);
          }
        }
        this.actionTimers.set(uid, {
          action: resolved.action,
          remain: clip && clip.stop > 0 ? clip.stop : 1.15,
          holdPose: resolved.holdPose,
          holdLastFrame: resolved.holdLastFrame,
          snappedLast: false,
        });
        break;
      }

      case 'emote':
        this.spawnEmoteBubble(step.uid ?? 0, step.e ?? 'chijing');
        break;

      case 'cam': {
        const uid = step.uid ?? 0;
        const pos = uid > 0 ? this.getActorCoords(uid) : null;
        this.cameraActor = pos ? uid : null;
        if (pos) {
          this.cameraFocus = { ...pos };
          if (step.fast) this.camera.snapToTarget(pos.a, pos.b, pos.x, pos.y);
        } else if ((step.x ?? 0) !== 0 || (step.y ?? 0) !== 0) {
          const [wx, wy] = gridToWorld(step.x!, step.y!);
          this.cameraFocus = { a: step.x!, b: step.y!, x: wx, y: wy };
          if (step.fast) this.camera.snapToTarget(step.x!, step.y!, wx, wy);
        } else {
          this.cameraFocus = null;
        }
        break;
      }

      case 'cam_scale': {
        const ratio = Math.max(0.5, Math.min(2.2, step.r ?? 1.0));
        const targetZoom = this.camera.referenceZoom * ratio;
        if (step.fast) {
          this.cameraZoomTarget = null;
          this.camera.zoom = targetZoom;
        } else {
          this.cameraZoomTarget = targetZoom;
        }
        this.callbacks.onCameraScale?.(ratio, Boolean(step.fast));
        break;
      }

      case 'shake':
        this.shakeRemain = Math.max(0.2, Math.min(1.5, step.d ?? 0.45));
        this.shakeStrength = Math.max(3, Math.min(18, step.str ?? 8));
        break;

      case 'fx':
        this.spawnFxBurst(step.x ?? 0, step.y ?? 0);
        break;

      case 'talk': {
        const uid = step.uid ?? 0;
        const spkPos = this.getActorCoords(uid);
        if (spkPos) {
          this.cameraActor = uid;
          this.cameraFocus = { ...spkPos };
          if (uid > 0) {
            this.setActorFacing(uid, this.hero.x - spkPos.x, this.hero.y - spkPos.y);
            this.setActorFacing(0, spkPos.x - this.hero.x, spkPos.y - this.hero.y);
          }
        }
        break;
      }

      case 'bgm':
        this.callbacks.onBgm?.(String(step.p ?? ''), step.cmd ?? 0, Boolean(step.auto));
        break;

      case 'sfx':
        if (step.p) this.callbacks.onSfx?.(String(step.p));
        break;

      case 'map':
        if (step.id) {
          this.callbacks.onMap?.(String(step.id), step.x ?? 0, step.y ?? 0);
        }
        break;

      case 'ow':
        if (step.id) {
          this.callbacks.onOverworld?.(String(step.id), step.area ?? '');
        }
        break;

      case 'schedule': {
        const uid = step.uid ?? 0;
        const cmd = step.cmd ?? 0;
        if (cmd === 0) this.pausedSchedules.add(uid);
        else this.pausedSchedules.delete(uid);
        this.callbacks.onSchedule?.(uid, cmd);
        break;
      }

      case 'stealth': {
        const on = Boolean(step.on);
        this.hero.setStealth(on);
        this.callbacks.onStealth?.(on);
        break;
      }

      case 'visible': {
        const vis = Boolean(step.on);
        this.hero.container.visible = vis;
        this.callbacks.onPlayerVisible?.(vis);
        break;
      }

      case 'door':
        this.callbacks.onDoor?.(Number(step.id ?? 0), Boolean(step.on ?? 1), Boolean(step.lock));
        break;

      case 'gateway':
        this.callbacks.onGateway?.(
          Number(step.id ?? 0),
          Boolean(step.show ?? 1),
          step.x ?? 0,
          step.y ?? 0,
        );
        break;

      case 'misc_vis':
        this.callbacks.onMiscVisible?.(
          Boolean(step.box),
          step.miscId ?? 0,
          step.boxId ?? 0,
          Boolean(step.show ?? 1),
        );
        break;

      case 'bld_hp':
        this.callbacks.onBuildingHp?.(
          Number(step.id ?? 0),
          Boolean(step.broken),
          Boolean(step.ani),
        );
        break;

      case 'bld_move':
        this.callbacks.onBuildingMove?.(
          Number(step.id ?? 0),
          step.x ?? 0,
          step.y ?? 0,
          step.sec ?? 1.0,
        );
        break;

      case 'light':
        this.callbacks.onLight?.(Number(step.id ?? 0), Boolean(step.on ?? 1));
        break;

      case 'head_name':
        this.callbacks.onHeadName?.(step.cmd ?? 0);
        break;

      case 'revert_name': {
        const revMode = Number(step.m ?? 0);
        if (step.uid) {
          const temp = this.tempActors.get(step.uid);
          if (temp && revMode === 0) temp.label.text = temp.name;
        }
        this.callbacks.onRevertName?.(step.uid ?? 0, revMode);
        break;
      }

      case 'flock_scare':
        this.callbacks.onFlockScare?.();
        break;

      case 'weather_rain':
        this.callbacks.onWeatherRain?.(
          Boolean(step.on ?? true),
          step.power ?? 0.7,
          Boolean(step.instant),
        );
        break;

      case 'weather_snow':
        this.callbacks.onWeatherSnow?.(Boolean(step.on ?? true));
        break;

      case 'end':
        // Rendered sequentially as CG narration turns inside StoryEventModal; never abort graph here.
        break;

      case 'bars':
      case 'fade':
        // Handled visually by StoryEventModal
        break;
    }
  }

  /** Called every PixiJS frame (even while StoryEventModal is open!) */
  update(dt: number): void {
    if (!this.active) return;

    // 1. Advance smooth moves
    for (const [uid, mv] of this.moves.entries()) {
      const cur = this.getActorCoords(uid);
      if (!cur) {
        this.moves.delete(uid);
        continue;
      }
      const [tx, ty] = gridToWorld(mv.targetA, mv.targetB);
      const dx = tx - cur.x;
      const dy = ty - cur.y;
      const dist = Math.hypot(dx, dy);
      const step = Math.min(1, (dt * mv.speedPx) / Math.max(0.001, dist));
      const na = cur.a + (mv.targetA - cur.a) * step;
      const nb = cur.b + (mv.targetB - cur.b) * step;
      const [nx, ny] = gridToWorld(na, nb);

      if (uid === 0) {
        this.hero.place(na, nb);
        this.setActorFacing(0, dx, dy);
        this.hero.sampleStoryFrame(dt, step < 1 ? mv.action : 'stand1');
      } else {
        const temp = this.tempActors.get(uid);
        if (temp) {
          temp.a = na;
          temp.b = nb;
          temp.x = nx;
          temp.y = ny;
          temp.container.position.set(nx, ny);
          temp.container.zIndex = ny * 100 + 3;
          temp.action = step < 1 ? mv.action : 'stand1';
          this.setActorFacing(uid, dx, dy);
        } else {
          const res: SpawnedNpc | null = this.npcManager.findByUid(uid);
          if (res) {
            res.a = na;
            res.b = nb;
            res.x = nx;
            res.y = ny;
            res.container.position.set(nx, ny);
            res.container.zIndex = ny * 100 + 2;
            this.setActorFacing(uid, dx, dy);
            res.animator.setState(dy < 0 ? 'B' : 'Z', step < 1 ? mv.action : 'stand1');
            // Ordinary NPC simulation is paused during scenes.
            const frame = res.animator.sample(dt, 1);
            if (frame && !res.sprite.destroyed) res.sprite.texture = frame;
          }
        }
      }
      if (step >= 1) this.moves.delete(uid);
    }

    // 2. Tick action animations (holdPose keeps downed/dead/meditating/sitting actors in pose)
    for (const [uid, at] of this.actionTimers.entries()) {
      if (!at.holdPose) {
        at.remain -= dt;
      }
      const keepActive = at.holdPose || at.remain > 0;
      const act: AnimAction = keepActive ? at.action : 'stand1';
      const sampleDt = at.holdLastFrame && !at.snappedLast ? 10 : dt;
      if (at.holdLastFrame && !at.snappedLast) {
        at.snappedLast = true;
      }
      if (uid === 0) {
        this.hero.sampleStoryFrame(sampleDt, act);
      } else {
        const temp = this.tempActors.get(uid);
        if (temp) {
          temp.action = act;
          temp.holdPose = at.holdPose && keepActive;
          if (sampleDt > dt) {
            temp.animator.setState(temp.dir, act);
            temp.animator.sample(sampleDt, 1.0);
          }
        }
        const res = this.npcManager.findByUid(uid);
        if (res) {
          if (this.staged.has(uid)) res.container.visible = true;
          res.animator.setState(res.animator.dir || 'Z', act);
          if (sampleDt > 0) {
            const tex = res.animator.sample(sampleDt, 1.0);
            if (tex && !res.sprite.destroyed && res.sprite.texture !== tex) {
              const sign = Math.sign(res.sprite.scale.x) || 1;
              res.sprite.texture = tex;
              res.sprite.scale.set(sign, 1);
            }
          }
        }
      }
      if (!at.holdPose && at.remain <= 0) {
        this.actionTimers.delete(uid);
      }
    }

    // 3. Animate all temporary story actors + keep Hero idling smoothly
    if (!this.moves.has(0) && !this.actionTimers.has(0)) {
      this.hero.sampleStoryFrame(dt, 'stand1');
    }
    for (const actor of this.tempActors.values()) {
      actor.animator.setState(actor.dir, actor.action);
      const tex = actor.animator.sample(dt, 1.0);
      if (tex && tex !== actor.sprite.texture && !actor.sprite.destroyed) {
        const side = Math.sign(actor.sprite.scale.x) || 1;
        actor.sprite.texture = tex;
        actor.sprite.scale.set(side, 1);
      }
    }

    // 4. Animate floating emote bubbles
    const layer = this.getEntityLayer();
    for (let i = this.emotes.length - 1; i >= 0; i--) {
      const em = this.emotes[i];
      em.remain -= dt;
      const pos = this.getActorCoords(em.uid);
      const progress = 1 - Math.max(0, em.remain) / em.maxDur;
      if (pos) {
        const bounce = Math.sin(progress * Math.PI * 3) * 4 * (1 - progress);
        em.container.zIndex = pos.y * 100 + 80;
        em.container.position.set(pos.x, pos.y - 92 - progress * 10 + bounce);
      }
      em.container.alpha = em.remain < 0.35 ? Math.max(0, em.remain / 0.35) : 1;
      if (em.remain <= 0) {
        layer.removeChild(em.container);
        em.container.destroy({ children: true });
        this.emotes.splice(i, 1);
      }
    }

    // 5. Animate wuxia visual effect bursts
    for (let i = this.fxList.length - 1; i >= 0; i--) {
      const fx = this.fxList[i];
      fx.remain -= dt;
      const p = 1 - Math.max(0, fx.remain) / fx.maxDur;
      fx.gfx.clear();
      const rad = 14 + p * 54;
      const alpha = Math.max(0, 1 - p);
      fx.gfx
        .circle(0, 0, rad)
        .stroke({ color: 0xffe48c, width: 3.5 * alpha, alpha })
        .circle(0, 0, rad * 0.55)
        .fill({ color: 0xffc864, alpha: alpha * 0.32 });
      if (fx.remain <= 0) {
        layer.removeChild(fx.gfx);
        fx.gfx.destroy();
        this.fxList.splice(i, 1);
      }
    }

    // 6. Smooth camera pan, zoom & screen shake
    if (this.cameraZoomTarget !== null) {
      const diff = this.cameraZoomTarget - this.camera.zoom;
      if (Math.abs(diff) < 0.01) {
        this.camera.zoom = this.cameraZoomTarget;
        this.cameraZoomTarget = null;
      } else {
        this.camera.zoom += diff * Math.min(1, dt * 6);
      }
    }
    if (this.cameraActor !== null) this.cameraFocus = this.getActorCoords(this.cameraActor);
    if (this.cameraFocus) {
      this.camera.update(dt, this.cameraFocus.a, this.cameraFocus.b, this.cameraFocus.x, this.cameraFocus.y);
    }
    if (this.shakeRemain > 0) {
      this.shakeRemain = Math.max(0, this.shakeRemain - dt);
      const s = this.shakeStrength * (this.shakeRemain > 0 ? 1 : 0);
      this.camera.x += (Math.random() - 0.5) * s * 1.4;
      this.camera.y += (Math.random() - 0.5) * s * 1.4;
    }
  }
}
