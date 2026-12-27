import { useEffect, useMemo, useRef, useState } from 'react';
import { getPortraitUrl } from '../core/portraitResolver';
import type { ScenarioVM } from '../story/scenarioVM';
import {
  evaluateConditions,
  executeActionNode,
  formatConditionLockReason,
  pickWeightedRandomBranch,
  type StoryEvaluationContext,
  type StoryExecutionCallbacks,
  type StoryFightRequest,
} from '../story/stateMachineEvaluator';
import type {
  DialogStep,
  MasterStoryGraph,
  StoryChoice,
  StoryCondition,
  StoryEngine,
  StoryNode,
} from '../story/storyEngine';

export interface StoryActionCallbacks extends StoryExecutionCallbacks {
  playerName: string;
  playerSurname?: string;
  playerGivenName?: string;
  teamerNames?: string[];
  getTeamerName?: (slotIndex1Based: number) => string | undefined;
  playerPortraitId?: string;
  scenario?: ScenarioVM;
  evalContext?: () => StoryEvaluationContext;
  resolveItemName?: (itemId: string) => string | undefined;
  onFlag: (tag: string, add: boolean) => void;
  onMoney: (delta: number, type?: number) => void;
  onItem: (itemId: string, delta: number) => void;
  onRelation: (npcUid: number, delta: number, mode?: number, sel?: number) => void;
  onParty: (npcUid: number, join: boolean, mode?: number) => void;
  onExp: (amount: number) => void;
  onProp: (propName: string, delta: number, vMode?: number, npcUid?: number) => void;
  onMapIcon: (mapId: string, show: boolean) => void;
  onTravel: (mapId: string, pos?: [number, number]) => void | Promise<void>;
  onFight: (battleName: string, req?: StoryFightRequest) => void;
  onTip: (storyId: string, title: string, msg: string) => void;
  onEnding: (endingId: string) => void;
  onDirectorStep?: (step: DialogStep) => void;
  onDirectorCleanup?: () => void;
}

interface DialogueTurn {
  talk: DialogStep;
  cues: DialogStep[];
  postCues?: DialogStep[];
  cgPic?: string;
}

const STORY_GRAPH_ENDING_FALLBACKS: Record<string, Record<string, string> & { default?: string }> = {
  'Role1-1': { n39: 'end003', n41: 'end013' },
  'M2351-2': { n19: 'end020', n21: 'end050', default: 'end050' },
  'M5052-1': {
    n74: 'end003',
    n99: 'end003',
    n305: 'end003',
    n375: 'end047',
    n387: 'end047',
    n80: 'end027',
    n107: 'end027',
    n294: 'end027',
    n313: 'end027',
    default: 'end027',
  },
  'M1000-1-4': {
    n24: 'end003',
    n100: 'end003',
    n185: 'end003',
    n200: 'end048',
    n39: 'end005',
    n162: 'end005',
    default: 'end005',
  },
  'M1000-1-5': { n22: 'end003', n25: 'end004', default: 'end004' },
  'TMR-4': { n34: 'end048', default: 'end048' },
  'TMR-5': { n33: 'end047', default: 'end047' },
  'Role3-29': { n18: 'end033', default: 'end033' },
  'R10099-9': { n57: 'end036', n73: 'end020', default: 'end036' },
  'R10099-9-1': { n19: 'end036', n41: 'end020', default: 'end036' },
};

export function resolveStoryGraphEndingFallback(storyId: string, nodeId?: string | null): string | null {
  const entry = STORY_GRAPH_ENDING_FALLBACKS[storyId];
  if (!entry) return null;
  if (nodeId && entry[nodeId]) return entry[nodeId];
  return entry.default ?? null;
}

export function buildTurnsFromScenarioSteps(
  rawSteps: ReadonlyArray<DialogStep>,
  court = false,
): { turns: DialogueTurn[]; trailingCues: DialogStep[] } {
  const builtTurns: DialogueTurn[] = [];
  let pendingCues: DialogStep[] = [];

  for (const st of rawSteps) {
    if (st.t === 'talk') {
      const variants = String(st.m ?? '').split('|').filter(Boolean);
      const talk =
        court && variants.length > 1
          ? { ...st, m: variants[builtTurns.length % variants.length] }
          : st;
      builtTurns.push({ talk, cues: pendingCues });
      pendingCues = [];
    } else if (st.t === 'end') {
      const pics = Array.isArray(st.pics) ? st.pics.filter(Boolean) : [];
      const texts = Array.isArray(st.texts)
        ? st.texts.filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
        : [];
      if (texts.length > 0) {
        for (let i = 0; i < texts.length; i++) {
          const pic = pics[i] ?? pics[0];
          builtTurns.push({
            talk: {
              t: 'talk',
              uid: 0,
              n: 'Kết Cục',
              p: '',
              noImg: 1,
              st: 1,
              m: texts[i],
            },
            cues: i === 0 ? pendingCues : [],
            ...(pic ? { cgPic: pic } : {}),
          });
          if (i === 0) pendingCues = [];
        }
      } else if (pics.length > 0) {
        builtTurns.push({
          talk: {
            t: 'talk',
            uid: 0,
            n: 'Kết Cục',
            p: '',
            noImg: 1,
            st: 1,
            m: '…',
          },
          cues: pendingCues,
          cgPic: pics[0],
        });
        pendingCues = [];
      } else {
        pendingCues.push(st);
      }
    } else {
      pendingCues.push(st);
    }
  }

  return { turns: builtTurns, trailingCues: pendingCues };
}

interface EvaluatedChoice {
  choice: StoryChoice;
  unlocked: boolean;
  tooltip: string;
}

interface ActiveTimeLimitBadge {
  limit: number;
  unit: number; // 0=quarter(khắc), 1=day(ngày), 2=turn(lượt)
  note?: boolean;
}

const EMOTE_BADGE_MAP: Record<string, string> = {
  chijing: '❗ Kinh ngạc',
  jingya: '❗ Kinh ngạc',
  fennu: '💢 Phẫn nộ',
  nu: '💢 Phẫn nộ',
  yiwen: '❓ Nghi vấn',
  han: '💧 Bối rối',
  wuyu: '… Cạn lời',
  haixiu: '❤ Ngại ngùng',
  gaoxing: '✦ Hân hoan',
  ku: '💦 Bi thương',
};

function formatTimeLimitLabel(badge: ActiveTimeLimitBadge): string {
  const unitName = badge.unit === 1 ? 'ngày' : badge.unit === 2 ? 'lượt' : 'khắc';
  return `⏳ Thời hạn: ${badge.limit} ${unitName}`;
}

export interface ScheduledCue {
  step: DialogStep;
  atMs: number;
}

export function computeSequentialCueSchedule(cues: ReadonlyArray<DialogStep>): ScheduledCue[] {
  const out: ScheduledCue[] = [];
  let accumMs = 0;
  for (const step of cues) {
    out.push({ step, atMs: accumMs });
    const rawDelay = typeof step.delay === 'number' && Number.isFinite(step.delay) ? step.delay : 0;
    if (rawDelay > 0) {
      accumMs += Math.round(Math.min(10, rawDelay) * 1000);
    }
  }
  return out;
}

export function liftChoicesFromTargets(
  targetIds: ReadonlyArray<string>,
  story: MasterStoryGraph,
): { choices: StoryChoice[]; remainingTargets: string[] } {
  const choices: StoryChoice[] = [];
  const remainingTargets: string[] = [];
  for (const tid of targetIds) {
    const tNode = story.nodes[tid];
    if (tNode && tNode.t === 'choice') {
      choices.push({
        l: tNode.l || 'Tiếp tục',
        to: tNode.nx ?? tNode.nexts?.[0] ?? null,
        ...(tNode.nexts ? { nexts: tNode.nexts } : {}),
        conds: tNode.conds,
      });
    } else {
      remainingTargets.push(tid);
    }
  }
  return { choices, remainingTargets };
}

export function selectNextFromTargets(
  targetIds: ReadonlyArray<string>,
  story: MasterStoryGraph,
  ctx: StoryEvaluationContext,
  depth = 0,
): { nextId: string | null; suspendedIds: string[] } {
  if (depth > 8) return { nextId: null, suspendedIds: [] };
  const suspendedIds: string[] = [];
  for (const tid of targetIds) {
    const tNode = story.nodes[tid];
    if (!tNode) continue;
    if (tNode.conds && !evaluateConditions(tNode.conds, ctx)) {
      if (tNode.t === 'pass') suspendedIds.push(tid);
      continue;
    }
    if (
      tNode.t === 'pass' &&
      !tNode.nx &&
      (!tNode.ch || tNode.ch.length === 0) &&
      (!tNode.rand || tNode.rand.length === 0) &&
      tNode.nexts &&
      tNode.nexts.length > 0
    ) {
      const sub = selectNextFromTargets(tNode.nexts, story, ctx, depth + 1);
      if (sub.nextId) return { nextId: tid, suspendedIds: [] };
      suspendedIds.push(...(sub.suspendedIds.length > 0 ? sub.suspendedIds : [tid]));
      continue;
    }
    return { nextId: tid, suspendedIds: [] };
  }
  return { nextId: null, suspendedIds: [...new Set(suspendedIds)] };
}

export function resolveStoryStartNode(
  story: MasterStoryGraph,
  ctx: StoryEvaluationContext,
  engine?: StoryEngine,
): string {
  if (engine) {
    const resumable = engine.resolveResumableNodeId(story, ctx);
    if (resumable) return resumable;
  }
  if (story.playEntries && story.playEntries.length > 0) {
    const sel = selectNextFromTargets(story.playEntries, story, ctx);
    if (sel.nextId) return sel.nextId;
    for (const eid of story.playEntries) {
      if (story.nodes[eid]) return eid;
    }
  }
  return story.start;
}

export function resolveScenNextNode(
  node: StoryNode,
  ctx: StoryEvaluationContext,
  story?: MasterStoryGraph,
): string | null {
  if (node.nexts && node.nexts.length > 1 && story && !node.ch?.length && !node.rand?.length) {
    return selectNextFromTargets(node.nexts, story, ctx).nextId;
  }
  if (node.nx !== undefined && node.nx !== null) return node.nx;
  if ((!node.ch || node.ch.length === 0) && node.rand && node.rand.length > 0) {
    const picked = pickWeightedRandomBranch(node.rand, ctx);
    if (picked) return picked.to ?? null;
  }
  if (story && (!node.ch || node.ch.length === 0) && node.nexts && node.nexts.length > 0) {
    return selectNextFromTargets(node.nexts, story, ctx).nextId;
  }
  return node.nx ?? null;
}

const RAW_CHOICE_KEY_RX = /^(?:Role\d+-\d+(?:-\d+)?option\d+_\d+|Role\d+-\d+-\d+_\d+|[A-Za-z]+\d+-\d+option\d+_\d+|option\d+_\d+)$/i;

export function formatStoryText(
  rawText: string,
  callbacks: Pick<
    StoryActionCallbacks,
    'playerName' | 'playerSurname' | 'playerGivenName' | 'teamerNames' | 'getTeamerName' | 'scenario'
  >,
): string {
  const fullName = String(callbacks.playerName || 'Thiếu Hiệp').trim() || 'Thiếu Hiệp';
  const nameParts = fullName.split(/\s+/);
  const surName = callbacks.playerSurname || nameParts[0] || fullName;
  const givenName =
    callbacks.playerGivenName || (nameParts.length > 1 ? nameParts.slice(1).join(' ') : fullName);

  return String(rawText ?? '')
    .replace(/\{PlayerName\}/g, fullName)
    .replace(/\{PlayerSurName\}/g, surName)
    .replace(/\{PlayerGivenName\}/g, givenName)
    .replace(/\{TeamerName:(\d+)\}/g, (_m, idxStr) => {
      const idx = Number(idxStr);
      return (
        callbacks.getTeamerName?.(idx) ??
        callbacks.teamerNames?.[idx - 1] ??
        `Đồng đội ${idx}`
      );
    })
    .replace(/\{TagNum:([^}]+)\}/g, (_m, tagName) => {
      const val = callbacks.scenario?.getTagNum(String(tagName).trim()) ?? 0;
      return String(val);
    });
}

const openingChoices = new Map([
  ["Dìu hắn đứng lên.","Đỡ nàng dậy."],
  ["Cho nàng cởi trói, dìu nàng đứng lên.","Cởi trói rồi đỡ nàng dậy."],
  ["Trước tiên đem hắn trói lại!","Trói nàng lại trước đã!"],
  ["Trước tiên đem nàng trói lại!","Trói nàng lại trước đã!"],
  ["Vì cầu ổn thỏa, trảm thảo trừ căn đi.","Để tránh hậu họa, ra tay giết nàng."],
  ["Tốt a, liền theo ngươi nói làm.","Được, cứ làm theo lời cô."],
  ["Cự tuyệt này đề nghị.","Từ chối đề nghị."],
  ["Ta dìu ngươi rời đi nơi này đi.","Để ta dìu cô ra khỏi đây."],
  ["Cáo từ rời đi.","Cáo từ."],
  ["Tốt a, vậy chúng ta liền đem nàng mang đi.","Được, chúng ta đưa nàng đi cùng."],
  ["Vẫn là đem tiền trên người ngươi đều cho ta tương đối phù hợp.","Ta muốn nhận số tiền cô mang theo."],
  ["Đem cầm nã nữ tặc công lao chia cho ta phân nửa tương đối phù hợp.","Chia cho ta một nửa công bắt nữ tặc đi."],
]);

export function formatChoiceFallback(
  rawLabel: string,
  playerName: string,
  callbacks?: Partial<StoryActionCallbacks>,
): string {
  const replaced = formatStoryText(String(rawLabel ?? ''), {
    playerName,
    playerSurname: callbacks?.playerSurname,
    playerGivenName: callbacks?.playerGivenName,
    teamerNames: callbacks?.teamerNames,
    getTeamerName: callbacks?.getTeamerName,
    scenario: callbacks?.scenario,
  }).trim();
  if (!replaced || RAW_CHOICE_KEY_RX.test(replaced)) {
    return 'Lựa chọn đặc biệt';
  }
  return replaced.replace(/(?:\s*[（(【\[][^()（）【】\[\]]*?[+＋−-]\s*\d+[^()（）【】\[\]]*[）)】\]]|\s+[+＋−-]\s*\d+)\s*$/u, '').trim() || replaced;
}

export function StoryEventModal({
  story,
  engine,
  callbacks,
  initialNodeId,
  onClose,
}: {
  story: MasterStoryGraph;
  engine: StoryEngine;
  callbacks: StoryActionCallbacks;
  initialNodeId?: string | null;
  onClose: () => void;
}) {
  const buildEvalContext = (): StoryEvaluationContext => {
    if (callbacks.evalContext) {
      return callbacks.evalContext();
    }
    return {
      scenario: callbacks.scenario,
      flags: callbacks.scenario?.flags ?? new Set<string>(),
      completedStories: engine.completedStories,
      closedStories: engine.closedStories,
      timedOutStories: engine.timedOutStories,
      lastBattleResult: engine.lastBattleResult,
    };
  };

  const [nodeId, setNodeId] = useState<string | null>(() =>
    initialNodeId != null
      ? initialNodeId
      : resolveStoryStartNode(story, buildEvalContext(), engine),
  );
  const [resolvedNextNodeId, setResolvedNextNodeId] = useState<string | null>(null);
  const [resolvedNextTargets, setResolvedNextTargets] = useState<string[] | null>(null);
  const [turns, setTurns] = useState<DialogueTurn[]>([]);
  const [turnIdx, setTurnIdx] = useState(0);
  const [turnPlaySeq, setTurnPlaySeq] = useState(0);
  const [choices, setChoices] = useState<StoryChoice[] | null>(null);
  const [itemSelectNode, setItemSelectNode] = useState<{ items: string[]; msg: string; next: string | null } | null>(null);
  const [timeLimitBadge, setTimeLimitBadge] = useState<ActiveTimeLimitBadge | null>(null);
  const [notices, setNotices] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);

  const [letterboxOn, setLetterboxOn] = useState(true);
  const [fadeOpacity, setFadeOpacity] = useState(0);
  const [fadeDur, setFadeDur] = useState(0.45);
  const [activeEmote, setActiveEmote] = useState<string | null>(null);

  const court = engine.isDirectedStory(story.id);
  const [typedLen, setTypedLen] = useState(0);
  const cueTimersRef = useRef<number[]>([]);
  const orphanCueTimersRef = useRef<number[]>([]);
  const storyUiActiveRef = useRef(false);
  const lastEndingScenRef = useRef<string | null>(null);

  const notifyStoryUiActive = () => {
    if (storyUiActiveRef.current) return;
    storyUiActiveRef.current = true;
    window.dispatchEvent(new CustomEvent('wuxia-story-ui-active'));
  };

  const clearTurnCueTimers = () => {
    for (const id of cueTimersRef.current) {
      window.clearTimeout(id);
    }
    cueTimersRef.current = [];
  };

  const clearOrphanCueTimers = () => {
    for (const id of orphanCueTimersRef.current) {
      window.clearTimeout(id);
    }
    orphanCueTimersRef.current = [];
  };

  const clearCueTimers = () => {
    clearTurnCueTimers();
    clearOrphanCueTimers();
  };

  const runCueStep = (c: DialogStep, timerBucket = cueTimersRef) => {
    if (c.t === 'bars') {
      setLetterboxOn(Boolean(c.on));
    } else if (c.t === 'fade') {
      const dur = Math.max(0.2, Math.min(1.5, c.s ?? 0.45));
      setFadeDur(dur);
      if (c.m === 0) {
        setFadeOpacity(0.92);
        const tid = window.setTimeout(() => setFadeOpacity(0), Math.round(dur * 1000) + 250);
        timerBucket.current.push(tid);
      } else {
        setFadeOpacity(0);
      }
    } else if (c.t === 'map' && c.id) {
      return callbacks.onTravel(String(c.id), c.x || c.y ? [c.x ?? 0, c.y ?? 0] : undefined);
    } else if (c.t === 'emote' && c.e) {
      const ek = c.e.toLowerCase().replace(/[^a-z]/g, '');
      setActiveEmote(EMOTE_BADGE_MAP[ek] ?? '❗');
      callbacks.onDirectorStep?.(c);
    } else {
      callbacks.onDirectorStep?.(c);
    }
  };

  const playSequence = async (steps: DialogStep[], stopped: () => boolean) => {
    for (const step of steps) {
      if (stopped()) return;
      await runCueStep(step, orphanCueTimersRef);
      const ms = Math.min(10, Math.max(0, step.delay ?? 0)) * 1000;
      if (ms) await new Promise<void>(resolve => window.setTimeout(resolve, ms));
    }
  };

  const scheduleCuesSequentially = (
    cues: ReadonlyArray<DialogStep>,
    talkStep?: DialogStep,
    timerBucket = cueTimersRef,
  ) => {
    for (const id of timerBucket.current) {
      window.clearTimeout(id);
    }
    timerBucket.current = [];
    const schedule = computeSequentialCueSchedule(cues);
    for (const item of schedule) {
      if (item.atMs <= 0) {
        runCueStep(item.step, timerBucket);
      } else {
        const tid = window.setTimeout(() => runCueStep(item.step, timerBucket), item.atMs);
        timerBucket.current.push(tid);
      }
    }
    if (talkStep) {
      const last = schedule[schedule.length - 1];
      const lastDelay =
        last && typeof last.step.delay === 'number' && Number.isFinite(last.step.delay) && last.step.delay > 0
          ? Math.round(Math.min(10, last.step.delay) * 1000)
          : 0;
      const talkAtMs = last ? last.atMs + lastDelay : 0;
      if (talkAtMs <= 0) {
        callbacks.onDirectorStep?.(talkStep);
      } else {
        const tid = window.setTimeout(() => callbacks.onDirectorStep?.(talkStep), talkAtMs);
        timerBucket.current.push(tid);
      }
    }
  };

  const pushNotice = (msg: string) => {
    setNotices((prev) => [...prev.slice(-3), msg]);
  };

  useEffect(() => {
    const existingTimer = callbacks.scenario?.getTimer(story.id);
    if (existingTimer) {
      setTimeLimitBadge({
        limit: existingTimer.limitValue,
        unit: existingTimer.unit,
        note: existingTimer.note,
      });
    }
    return () => {
      clearCueTimers();
      callbacks.onDirectorCleanup?.();
    };
  }, []);

  // Advance through non-interactive StoryGraph nodes until dialogue, choice, or interactive UI node appears
  useEffect(() => {
    let cancelled = false;

    async function stepTo(startId: string | null) {
      let curId = startId;
      let hops = 0;

      const suspendAndExit = (waitIds: string[]) => {
        if (cancelled) return;
        const ctxNow = buildEvalContext();
        engine.suspendStory(story.id, waitIds, ctxNow.scenario);
        clearCueTimers();
        onClose();
      };

      const finishAndExit = () => {
        if (cancelled) return;
        const ctxNow = buildEvalContext();
        engine.clearSuspended(story.id, ctxNow.scenario);
        engine.markCompleted(story.id, ctxNow.day ?? 1);
        onClose();
      };

      while (curId && hops < 64) {
        hops++;
        const ctx = buildEvalContext();
        const node: StoryNode | undefined = story.nodes[curId];
        if (!node) {
          finishAndExit();
          return;
        }

        if (story.id === 'Role1-1' && curId === 'explore') {
          engine.beginForestWait(ctx);
          suspendAndExit(node.nexts!);
          return;
        }
        if (node.t === 'scen') {
          if (node.k && /^end\d{3}$/i.test(node.k)) {
            lastEndingScenRef.current = node.k.toLowerCase();
          }
          setLoading(true);
          const scen = node.k ? await engine.getScenario(node.k) : null;
          if (cancelled) return;
          setLoading(false);

          const rawSteps = scen?.s ?? [];
          const { turns: builtTurns, trailingCues: pendingCues } = buildTurnsFromScenarioSteps(rawSteps, court);

          if (pendingCues.length > 0 && builtTurns.length === 0) {
            if (court) {
              await playSequence(pendingCues, () => cancelled);
              if (cancelled) return;
            } else scheduleCuesSequentially(pendingCues, undefined, orphanCueTimersRef);
          } else if (pendingCues.length > 0 && builtTurns.length > 0) {
            const lastTurn = builtTurns[builtTurns.length - 1];
            const deferredPost: DialogStep[] = [];
            for (const pc of pendingCues) {
              if (court || (pc.t === 'map' && pc.id)) {
                deferredPost.push(pc);
              } else {
                lastTurn.cues.push(pc);
              }
            }
            if (deferredPost.length > 0) {
              lastTurn.postCues = deferredPost;
            }
          }

          let resolvedChoices = node.ch && node.ch.length > 0 ? node.ch.map((c) => ({ ...c })) : null;
          let nextTargets: string[] | null = null;
          if (!resolvedChoices && node.nexts && node.nexts.length > 0) {
            const lifted = liftChoicesFromTargets(node.nexts, story);
            if (lifted.choices.length > 0) {
              resolvedChoices = lifted.choices;
            } else if (lifted.remainingTargets.length > 0) {
              nextTargets = lifted.remainingTargets;
            }
          }
          const nextNodeTarget = resolvedChoices
            ? (node.nx ?? null)
            : resolveScenNextNode(node, ctx, story);

          if (builtTurns.length > 0) {
            engine.clearSuspended(story.id, ctx.scenario);
            setNodeId(curId);
            setResolvedNextNodeId(nextNodeTarget);
            setResolvedNextTargets(nextTargets);
            setTurns(builtTurns);
            setTurnIdx(0);
            setTurnPlaySeq((s) => s + 1);
            setChoices(resolvedChoices);
            return;
          }
          if (resolvedChoices) {
            engine.clearSuspended(story.id, ctx.scenario);
            setNodeId(curId);
            setResolvedNextNodeId(nextNodeTarget);
            setResolvedNextTargets(nextTargets);
            setTurns([
              {
                talk: {
                  t: 'talk',
                  uid: 0,
                  n: callbacks.playerName,
                  p: callbacks.playerPortraitId ?? '100',
                  m: curId === 'chooseSide' ? 'Hai người đều đã bị thương. Bạn sẽ giúp ai?' : story.id === 'Role1-1' && curId === 'n6' ? 'Bạn muốn làm gì?' : engine.getStoryTitle(story.id) || 'Hãy đưa ra lựa chọn của ngươi:',
                },
                cues: [],
              },
            ]);
            setTurnIdx(0);
            setTurnPlaySeq((s) => s + 1);
            setChoices(resolvedChoices);
            return;
          }
          if (nextTargets && nextTargets.length > 0) {
            const sel = selectNextFromTargets(nextTargets, story, ctx);
            if (sel.nextId) {
              curId = sel.nextId;
              continue;
            }
            if (sel.suspendedIds.length > 0) {
              suspendAndExit(sel.suspendedIds);
              return;
            }
          }
          curId = nextNodeTarget;
          continue;
        }

        if (node.t === 'pass') {
          // The triggering region or NPC panel closes before React mounts.
          // Its event was validated by the engine and must be consumed only once.
          const triggered = hops === 1 && curId === initialNodeId &&
            node.conds?.some(c => [c, ...(c.branches?.flat() ?? [])].some(x =>
              x.c === 'WorldMapAreaCondition' || x.c === 'TalkToNpcCondition' || x.c === 'TriggerNpcFunctionCondition'));
          if (!triggered && node.conds && !evaluateConditions(node.conds, ctx)) {
            suspendAndExit([curId]);
            return;
          }
          if (node.ch && node.ch.length > 0) {
            engine.clearSuspended(story.id, ctx.scenario);
            setNodeId(curId);
            setResolvedNextNodeId(node.nx ?? null);
            setResolvedNextTargets(null);
            setTurns([
              {
                talk: {
                  t: 'talk',
                  uid: 0,
                  n: callbacks.playerName,
                  p: callbacks.playerPortraitId ?? '100',
                  m: curId === 'chooseSide' ? 'Hai người đều đã bị thương. Bạn sẽ giúp ai?' : story.id === 'Role1-1' && curId === 'n6' ? 'Bạn muốn làm gì?' : engine.getStoryTitle(story.id) || 'Hãy lựa chọn hướng đi tiếp theo:',
                },
                cues: [],
              },
            ]);
            setTurnIdx(0);
            setTurnPlaySeq((s) => s + 1);
            setChoices(node.ch.map((c) => ({ ...c })));
            return;
          }
          if (node.nexts && node.nexts.length > 0) {
            const lifted = liftChoicesFromTargets(node.nexts, story);
            if (lifted.choices.length > 0) {
              engine.clearSuspended(story.id, ctx.scenario);
              setNodeId(curId);
              setResolvedNextNodeId(node.nx ?? null);
              setResolvedNextTargets(null);
              setTurns([
                {
                  talk: {
                    t: 'talk',
                    uid: 0,
                    n: callbacks.playerName,
                    p: callbacks.playerPortraitId ?? '100',
                    m: curId === 'chooseSide' ? 'Hai người đều đã bị thương. Bạn sẽ giúp ai?' : story.id === 'Role1-1' && curId === 'n6' ? 'Bạn muốn làm gì?' : engine.getStoryTitle(story.id) || 'Hãy lựa chọn hướng đi tiếp theo:',
                  },
                  cues: [],
                },
              ]);
              setTurnIdx(0);
              setTurnPlaySeq((s) => s + 1);
              setChoices(lifted.choices);
              return;
            }
            if (node.rand && node.rand.length > 0) {
              const picked = pickWeightedRandomBranch(node.rand, ctx);
              if (picked?.to) {
                curId = picked.to;
                continue;
              }
            }
            const sel = selectNextFromTargets(lifted.remainingTargets, story, ctx);
            if (sel.nextId) {
              curId = sel.nextId;
              continue;
            }
            if (sel.suspendedIds.length > 0) {
              suspendAndExit(sel.suspendedIds);
              return;
            }
            suspendAndExit([curId]);
            return;
          }
          if (node.rand && node.rand.length > 0) {
            const picked = pickWeightedRandomBranch(node.rand, ctx);
            curId = picked?.to ?? node.nx ?? null;
            continue;
          }
          curId = node.nx ?? null;
          continue;
        }

        if (node.t === 'choice') {
          engine.clearSuspended(story.id, ctx.scenario);
          setNodeId(curId);
          setResolvedNextNodeId(node.nx ?? node.nexts?.[0] ?? null);
          setResolvedNextTargets(null);
          setTurns([
            {
              talk: {
                t: 'talk',
                uid: 0,
                n: callbacks.playerName,
                p: callbacks.playerPortraitId ?? '100',
                m: story.title,
              },
              cues: [],
            },
          ]);
          setTurnIdx(0);
          setTurnPlaySeq((s) => s + 1);
          setChoices([{ l: node.l || 'Tiếp tục', to: node.nx ?? node.nexts?.[0] ?? null, nexts: node.nexts, conds: node.conds }]);
          return;
        }

        // Execute all non-dialogue Unity StateMachine nodes cleanly
        const res = executeActionNode(node, story.id, engine.getStoryTitle(story.id), ctx, {
          ...callbacks,
          // Keep the setup tutorial from covering the faction decision.
          onTutorial: story.id === 'Role1-1' && curId === 'n258' ? undefined : callbacks.onTutorial,
          onHearsay: (k, m) => {
            engine.addHearsay(k, m, ctx.day ?? 1);
            callbacks.onHearsay?.(k, m);
          },
          onNews: (nt, k, m) => {
            engine.addNews(nt, k, m, ctx.day ?? 1);
            callbacks.onNews?.(nt, k, m);
          },
          onStoryClose: (targetId) => {
            engine.markClosed(targetId || story.id);
            engine.clearSuspended(targetId || story.id, ctx.scenario);
            callbacks.onStoryClose?.(targetId);
          },
          onStoryFail: (sid) => {
            engine.markFailed(sid || story.id);
            engine.clearSuspended(sid || story.id, ctx.scenario);
            callbacks.onStoryFail?.(sid);
          },
          onStoryTimeout: (sid) => {
            engine.markTimedOut(sid || story.id);
            engine.clearSuspended(sid || story.id, ctx.scenario);
            callbacks.onStoryTimeout?.(sid);
          },
          onTimeLimit: (sid, toNode, limit, unit, note) => {
            setTimeLimitBadge({ limit, unit, note });
            callbacks.onTimeLimit?.(sid, toNode, limit, unit, note);
          },
          onTimeLimitCancel: (sid) => {
            setTimeLimitBadge(null);
            callbacks.onTimeLimitCancel?.(sid);
          },
        });

        if (res.notice) pushNotice(formatStoryText(res.notice, callbacks));

        if (res.suspendReason === 'unsupported') {
          engine.suspendStory(story.id, [curId], ctx.scenario);
          onClose();
          return;
        }
        if (res.suspendReason === 'item_select') {
          const items = node.items ?? [];
          if (items.length > 0) {
            setNodeId(curId);
            setItemSelectNode({
              items,
              msg: node.msg || 'Hãy chọn một phần thưởng:',
              next: node.nx ?? node.nexts?.[0] ?? null,
            });
            return;
          }
          curId = node.nx ?? node.nexts?.[0] ?? null;
          continue;
        }

        if (res.suspendReason === 'fight' && res.fightRequest) {
          notifyStoryUiActive();
          engine.clearSuspended(story.id, ctx.scenario);
          engine.setPendingFight(res.fightRequest);
          clearCueTimers();
          onClose();
          callbacks.onFightRequest?.(res.fightRequest);
          callbacks.onFight(res.fightRequest.battleId, res.fightRequest);
          return;
        }

        if (res.suspendReason === 'ending') {
          notifyStoryUiActive();
          const resolvedId =
            (node.k && /^end\d{3}$/i.test(node.k) ? node.k.toLowerCase() : null) ??
            lastEndingScenRef.current ??
            resolveStoryGraphEndingFallback(story.id, curId) ??
            node.id ??
            story.id;
          callbacks.onEnding(resolvedId);
          finishAndExit();
          clearCueTimers();
          return;
        }

        if (res.suspendReason === 'auction' && callbacks.onAuction) {
          notifyStoryUiActive();
          callbacks.onAuction(node.name || 'Châu Bảo Lâu', (outcome) => {
            if (cancelled) return;
            const target =
              outcome === 'win'
                ? node.win
                : outcome === 'break'
                  ? node.break
                  : outcome === 'compereDead'
                    ? node.compereDead
                    : outcome === 'stealed'
                      ? node.stealed
                      : outcome === 'lose'
                        ? node.lose
                        : node.uiOut;
            setNodeId(target ?? node.win ?? node.nx ?? null);
          });
          return;
        }

        if (res.suspendReason === 'sicbo' && callbacks.onSicBo) {
          notifyStoryUiActive();
          callbacks.onSicBo(node.name || 'Sòng Tài Xỉu', (winner) => {
            if (cancelled) return;
            setNodeId(winner === 'player' ? (node.player ?? null) : (node.banker ?? null));
          });
          return;
        }

        if (res.suspendReason === 'riddles' && callbacks.onSolveRiddles) {
          notifyStoryUiActive();
          setTurns([]);
          setChoices(null);
          callbacks.onSolveRiddles(node.group || 'default', node.count ?? 3, (won) => {
            if (cancelled) return;
            const targets = won ? node.winNexts : node.loseNexts;
            const random = targets?.map(id => story.nodes[id]);
            const result = random?.length && random.every(n => n?.t === 'random')
              ? pickWeightedRandomBranch(random.map(n => ({
                  w: n.w ?? 1, to: n.nx ?? null, conds: n.conds,
                })), buildEvalContext())?.to
              : won ? node.win : node.lose;
            if (result) setNodeId(result);
            else finishAndExit();
          });
          return;
        }

        if (res.suspendReason === 'bonds' && callbacks.onShowBonds) {
          notifyStoryUiActive();
          callbacks.onShowBonds(node.uid ?? 0, (ok) => {
            if (cancelled) return;
            setNodeId(ok ? (node.win ?? null) : (node.lose ?? null));
          });
          return;
        }

        if (res.suspendReason === 'restore_rel' && callbacks.onRestoreRelation) {
          notifyStoryUiActive();
          callbacks.onRestoreRelation((paid) => {
            if (cancelled) return;
            setNodeId(paid ? (node.cost ?? null) : (node.cancel ?? null));
          });
          return;
        }

        if (node.nexts && node.nexts.length > 0) {
          const lifted = liftChoicesFromTargets(node.nexts, story);
          if (lifted.choices.length > 0) {
            engine.clearSuspended(story.id, ctx.scenario);
            setNodeId(curId);
            setResolvedNextNodeId(null);
            setResolvedNextTargets(null);
            setTurns([
              {
                talk: {
                  t: 'talk',
                  uid: 0,
                  n: callbacks.playerName,
                  p: callbacks.playerPortraitId ?? '100',
                  m: res.notice ? formatStoryText(res.notice, callbacks) : story.title,
                },
                cues: [],
              },
            ]);
            setTurnIdx(0);
            setTurnPlaySeq((s) => s + 1);
            setChoices(lifted.choices);
            return;
          }
          if (lifted.remainingTargets.length > 1 || !res.nextNodeId) {
            const sel = selectNextFromTargets(lifted.remainingTargets, story, ctx);
            if (sel.nextId) {
              curId = sel.nextId;
              continue;
            }
            if (sel.suspendedIds.length > 0) {
              suspendAndExit(sel.suspendedIds);
              return;
            }
          }
        }

        curId = res.nextNodeId;
      }

      if (curId) suspendAndExit([curId]);
      else finishAndExit();
    }

    void stepTo(nodeId);
    return () => {
      cancelled = true;
    };
  }, [nodeId, story.id]);

  const evaluatedChoices: EvaluatedChoice[] = useMemo(() => {
    if (!choices) return [];
    const ctx = buildEvalContext();
    const describe = (cond: StoryCondition): string => {
      if (cond.branches) return cond.branches.map(row => row.map(describe).join(' và ')).join(' hoặc ');
      if (cond.storyId) return formatConditionLockReason(cond).replace(cond.storyId, engine.getStoryTitle(cond.storyId));
      if (cond.tag && /^(Role|Guide|Main|Fame|Wish|R[0-9])/i.test(cond.tag)) {
        const id = cond.tag.split(/[ _]/)[0];
        return engine.index?.storyMeta[id] ? 'Theo lựa chọn trong “' + engine.getStoryTitle(id) + '”' : 'Phụ thuộc vào lựa chọn trước đó';
      }
      return formatConditionLockReason(cond);
    };
    return choices.filter(ch => !court || evaluateConditions(ch.conds, ctx)).map((ch) => {
      const unlocked = evaluateConditions(ch.conds, ctx);
      const failed = unlocked
        ? []
        : (ch.conds ?? []).filter((c) => !evaluateConditions([c], ctx)).map(describe);
      const allConds = (ch.conds ?? []).map(describe);
      const tooltip = unlocked
        ? (allConds.length > 0 ? `Điều kiện thỏa mãn: ${allConds.join('; ')}` : '')
        : `Chưa đủ điều kiện: ${failed.join('; ')}`;
      return { choice: ch, unlocked, tooltip };
    });
  }, [choices, turnIdx, nodeId]);

  const curTurn = turns[turnIdx];
  const curLine = curTurn?.talk;
  const atLastLine = turnIdx >= turns.length - 1;
  const duel = story.id === 'Role1-1' && nodeId === 'n4';
  const [playingDuel, setPlayingDuel] = useState(false);
  const isNoSkip = duel || Boolean(nodeId && story.nodes[nodeId]?.noSkip);

  const speakerName = formatStoryText(curLine?.n ?? story.title, callbacks);
  const fullMessage = useMemo(
    () =>
      formatStoryText(
        String(curLine?.m ?? (loading ? 'Đang diễn hoạt cốt truyện...' : '')),
        callbacks,
      ),
    [curLine?.m, loading, callbacks.playerName, callbacks.playerSurname, callbacks.playerGivenName],
  );

  // Trigger 2.5D choreography cues & UI transitions whenever turn changes (honoring step.delay)
  // Replays cleanly even when revisiting the same node via turnPlaySeq.
  useEffect(() => {
    if (!curTurn) return;
    setActiveEmote(null);
    if (court) {
      let stopped = false;
      setPlayingDuel(true);
      void playSequence(curTurn.cues, () => stopped).then(() => {
        if (stopped) return;
        callbacks.onDirectorStep?.(curTurn.talk);
        setPlayingDuel(false);
      });
      return () => { stopped = true; clearTurnCueTimers(); };
    }
    scheduleCuesSequentially(curTurn.cues, curTurn.talk, cueTimersRef);
    // Keep the timed attacks, impacts and falls alive until their last frame.
    const duration = duel ? curTurn.cues.reduce((ms, step) =>
      ms + Math.round(Math.min(10, Math.max(0, step.delay ?? 0)) * 1000), 0) : 0;
    setPlayingDuel(duration > 0);
    if (duration > 0) cueTimersRef.current.push(window.setTimeout(
      () => setPlayingDuel(false), duration + 250));
    return () => {
      clearTurnCueTimers();
    };
  }, [curTurn, turnPlaySeq]);

  // Smooth typewriter animation
  useEffect(() => {
    setTypedLen(0);
    if (!fullMessage) return;
    let i = 0;
    const id = window.setInterval(() => {
      i += 2;
      if (i >= fullMessage.length) {
        setTypedLen(fullMessage.length);
        window.clearInterval(id);
      } else {
        setTypedLen(i);
      }
    }, 16);
    return () => window.clearInterval(id);
  }, [fullMessage]);

  const isTyping = typedLen < fullMessage.length;

  const leaving = useRef(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const finishCues = async () => {
    if (leaving.current) return false;
    leaving.current = true;
    try {
      await playSequence(curTurn?.postCues ?? [], () => !mounted.current);
      return mounted.current;
    } finally { leaving.current = false; }
  };

  const advanceLine = async () => {
    if (!curTurn || playingDuel) return;
    if (itemSelectNode) return;
    if (isTyping) {
      setTypedLen(fullMessage.length);
      return;
    }
    clearTurnCueTimers();
    if (!atLastLine) {
      setTurnIdx((i) => i + 1);
      setTurnPlaySeq((s) => s + 1);
      return;
    }
    if (evaluatedChoices.length || !(await finishCues())) return;
    if (choices?.length && nodeId) {
      engine.suspendStory(story.id, [nodeId], buildEvalContext().scenario);
      onClose();
      return;
    }

    const ctx = buildEvalContext();
    let next = resolvedNextNodeId;
    if (!next && resolvedNextTargets && resolvedNextTargets.length > 0) {
      const sel = selectNextFromTargets(resolvedNextTargets, story, ctx);
      if (sel.nextId) {
        next = sel.nextId;
      } else if (sel.suspendedIds.length > 0) {
        engine.suspendStory(story.id, sel.suspendedIds, ctx.scenario);
        onClose();
        return;
      }
    }

    if (next) {
      setTurns([]);
      setChoices(null);
      setResolvedNextNodeId(null);
      setResolvedNextTargets(null);
      setNodeId(next);
    } else {
      engine.clearSuspended(story.id, ctx.scenario);
      engine.markCompleted(story.id, ctx.day ?? 1);
      onClose();
    }
  };

  // Play the two opening scenes continuously, stopping at the actual decision.
  useEffect(() => {
    if (!court || (nodeId && story.nodes[nodeId]?.t !== 'scen') ||
        !curTurn || isTyping || playingDuel || (atLastLine && evaluatedChoices.length) || itemSelectNode) return;
    const timer = window.setTimeout(advanceLine, Math.max(1250, fullMessage.length * 37));
    return () => window.clearTimeout(timer);
  }, [story.id, nodeId, curTurn, isTyping, playingDuel, choices, itemSelectNode, fullMessage]);

  const pickChoice = async (ec: EvaluatedChoice) => {
    if (!ec.unlocked || playingDuel || !(await finishCues())) return;
    clearCueTimers();
    setTurns([]);
    setChoices(null);
    setResolvedNextNodeId(null);
    setResolvedNextTargets(null);
    const branches = ec.choice.nexts;
    const decision = branches?.length ? selectNextFromTargets(branches, story, buildEvalContext()) : null;
    if (decision && !decision.nextId && decision.suspendedIds.length) {
      engine.suspendStory(story.id, decision.suspendedIds, buildEvalContext().scenario);
      onClose();
      return;
    }
    const target = decision?.nextId ?? ec.choice.to;
    if (target) {
      setNodeId(target);
    } else {
      const ctx = buildEvalContext();
      engine.clearSuspended(story.id, ctx.scenario);
      engine.markCompleted(story.id);
      onClose();
    }
  };

  const handleSkipOrCancel = () => {
    if (isNoSkip || itemSelectNode || !curTurn || playingDuel || leaving.current) return;
    if (court) { void advanceLine(); return; }
    if (!atLastLine) {
      clearTurnCueTimers();
      setTurnIdx(turns.length - 1);
      setTurnPlaySeq((s) => s + 1);
    } else if (isTyping) {
      setTypedLen(fullMessage.length);
    } else if (!evaluatedChoices.length) {
      advanceLine();
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (itemSelectNode) return;
      if (e.key === 'Escape') {
        if (isNoSkip) return;
        e.preventDefault();
        handleSkipOrCancel();
      } else if (e.key === ' ' || e.key === 'Enter') {
        if (!(atLastLine && choices && choices.length > 0)) {
          e.preventDefault();
          advanceLine();
        }
      } else if (atLastLine && evaluatedChoices.length > 0 && /^[1-9]$/.test(e.key)) {
        const idx = Number(e.key) - 1;
        if (evaluatedChoices[idx]?.unlocked) {
          e.preventDefault();
          pickChoice(evaluatedChoices[idx]);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [playingDuel, curTurn, isTyping, atLastLine, evaluatedChoices, turnIdx, fullMessage, nodeId, itemSelectNode, isNoSkip]);

  const hasVisibleUi = turns.length > 0 || Boolean(choices && choices.length > 0) || itemSelectNode !== null;

  useEffect(() => {
    storyUiActiveRef.current = false;
    lastEndingScenRef.current = null;
  }, [story.id]);

  useEffect(() => {
    if (hasVisibleUi) {
      notifyStoryUiActive();
    }
  }, [hasVisibleUi]);

  const showType = curLine?.st ?? 0;
  const isNarration = showType === 4 || (showType === 1 && !curLine?.uid && !curLine?.p);
  const isMonologue = showType === 2;
  const isHeroSpeaking = (curLine?.uid ?? 0) === 0;
  const portraitSrc = getPortraitUrl(
    curLine?.p || (isHeroSpeaking ? (callbacks.playerPortraitId ?? '100') : '100'),
  );
  const shownText = fullMessage.slice(0, typedLen);

  if (!hasVisibleUi) {
    return null;
  }

  return (
    <div className="vn-story-stage">
      <div className={`vn-letterbox top ${letterboxOn ? 'open' : ''}`} />
      <div className={`vn-letterbox bottom ${letterboxOn ? 'open' : ''}`} />

      <div
        className="vn-screen-fade"
        style={{ opacity: fadeOpacity, transitionDuration: `${fadeDur}s` }}
      />

      <div className="vn-top-bar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <div className="vn-story-chip">
            <span className="vn-chip-dot">✦</span>
            <strong>{engine.getStoryTitle(story.id)}</strong>
            {turns.length > 1 && <small>({turnIdx + 1}/{turns.length})</small>}
          </div>
          {timeLimitBadge && (
            <div
              className="vn-story-chip"
              style={{ borderColor: '#f08a4b', color: '#ffd9b3', background: 'rgba(66, 28, 12, 0.9)' }}
              title="Sự kiện có giới hạn thời gian — hãy hoàn thành trước khi quá hạn!"
            >
              <span>{formatTimeLimitLabel(timeLimitBadge)}</span>
            </div>
          )}
        </div>
        {!isNoSkip && (
          <button
            type="button"
            className="vn-skip-btn"
            onClick={handleSkipOrCancel}
          >
            Tua thoại (Esc)
          </button>
        )}
      </div>

      {duel && playingDuel && <div className="vn-notice-stack"><span className="vn-notice-pill">Lạc Thiên Tuyết và Hoa Thanh Thanh đang giao đấu…</span></div>}
      {notices.length > 0 && (
        <div className="vn-notice-stack">
          {notices.map((n, i) => (
            <span key={i} className="vn-notice-pill">✦ {n}</span>
          ))}
        </div>
      )}

      {/* ItemPrizeSelectNode overlay */}
      {itemSelectNode && (
        <div className="vn-narration-wrap" style={{ zIndex: 892 }}>
          <div className="vn-narration-card" style={{ maxWidth: 560, textAlign: 'left' }}>
            <h3 style={{ margin: '0 0 10px', color: '#ffe5a3', fontFamily: '"Times New Roman", serif' }}>
              🎁 Chọn Phần Thưởng
            </h3>
            <p style={{ margin: '0 0 14px', color: '#ebdcc0', fontSize: 15 }}>
              {formatStoryText(itemSelectNode.msg, callbacks)}
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {itemSelectNode.items.map((itemId, idx) => {
                const name = callbacks.resolveItemName?.(itemId) ?? `Vật phẩm #${itemId}`;
                return (
                  <button
                    key={`${itemId}-${idx}`}
                    type="button"
                    className="vn-choice-plaque"
                    style={{ width: '100%' }}
                    onClick={() => {
                      callbacks.onItem(itemId, 1);
                      pushNotice(`Nhận 【${name}】`);
                      const nxt = itemSelectNode.next;
                      setItemSelectNode(null);
                      setTurns([]);
                      setChoices(null);
                      setNodeId(nxt);
                    }}
                  >
                    <span className="vn-choice-num">{idx + 1}</span>
                    <span className="vn-choice-label">{name}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {!itemSelectNode && isNarration && !(atLastLine && evaluatedChoices.length) ? (
        <div className="vn-narration-wrap" onClick={advanceLine}>
          <div className="vn-narration-card">
            {curTurn?.cgPic && (
              <img
                src={`./assets/endings/${curTurn.cgPic}.jpg`}
                alt={speakerName}
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
                style={{
                  width: '100%',
                  maxHeight: 280,
                  objectFit: 'cover',
                  borderRadius: 6,
                  marginBottom: 14,
                  border: '1px solid rgba(212, 166, 82, 0.5)',
                }}
              />
            )}
            <p className="vn-narration-text">{shownText}</p>
            <span className="vn-continue-caret">{isTyping ? '…' : '▼ Nhấn tiếp tục'}</span>
          </div>
        </div>
      ) : !itemSelectNode ? (
        <div className="vn-bottom-dock">
          {atLastLine && evaluatedChoices.length > 0 && !isTyping && !playingDuel && (
            <div className="vn-choices-stack">
              {evaluatedChoices.map((ec, idx) => (
                <button
                  key={idx}
                  type="button"
                  disabled={!ec.unlocked}
                  title={ec.unlocked ? undefined : ec.tooltip}
                  className="vn-choice-plaque"
                  style={!ec.unlocked ? { opacity: 0.56, cursor: 'not-allowed', borderColor: '#6d5c43' } : undefined}
                  onClick={() => pickChoice(ec)}
                >
                  <span className="vn-choice-num">{ec.unlocked ? idx + 1 : '🔒'}</span>
                  <span className="vn-choice-label">
                    {formatChoiceFallback(
                      story.id === 'Role1-1' || story.id === 'Role1-2'
                        ? openingChoices.get(ec.choice.l) ?? ec.choice.l : ec.choice.l,
                      callbacks.playerName, callbacks,
                    )}
                    {!ec.unlocked && ec.tooltip && (
                      <small style={{ display: 'block', fontSize: 12, color: '#e6b17a', fontWeight: 500 }}>
                        {ec.tooltip}
                      </small>
                    )}
                  </span>
                </button>
              ))}
            </div>
          )}

          <div
            className={`vn-dialog-frame ${isMonologue ? 'monologue' : ''} ${isHeroSpeaking ? 'speaker-left' : 'speaker-right'}`}
            onClick={() => {
              if (!(atLastLine && evaluatedChoices.length > 0 && !isTyping)) {
                advanceLine();
              }
            }}
          >
            {!curLine?.noImg && (
              <div
                key={`${curLine?.uid ?? 0}-${portraitSrc}`}
                className={`vn-portrait-stand ${isHeroSpeaking ? 'left' : 'right'}`}
              >
                {activeEmote && <div className="vn-emote-badge">{activeEmote}</div>}
                <img src={portraitSrc} alt={speakerName} />
              </div>
            )}

            <div className={`vn-nameplate ${isHeroSpeaking ? 'left' : 'right'}`}>
              <span>{speakerName}</span>
            </div>

            <div className="vn-dialog-inner">
              <p className="vn-dialog-text">{shownText}</p>
              {!(atLastLine && evaluatedChoices.length > 0 && !isTyping) && (
                <div className="vn-continue-hint">
                  {playingDuel ? (duel ? 'Đang giao đấu…' : 'Đang diễn ra…') : isTyping
                    ? 'Nhấn để hiện nhanh…'
                    : atLastLine
                      ? '▼ Tiếp tục cốt truyện'
                      : `▼ Đọc tiếp (${turnIdx + 1}/${turns.length})`}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
