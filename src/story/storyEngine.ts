import { prepareForestOpening } from './forestOpening';
import backgroundStories from './backgroundStories.json';
import sideNames from './sideNames.json';
import regionTitles from './regionTitles.json';
import conditionData from './courtConditions.json';
import { courtTitles } from './courtTitles';
import {
  evaluateConditions,
  executeActionNode,
  pickWeightedRandomBranch,
  type StoryChoice,
  type StoryCondition,
  type StoryEvaluationContext,
  type StoryExecutionCallbacks,
  type StoryFightRequest,
  type StoryNode,
} from './stateMachineEvaluator';

export type {
  StoryChoice,
  StoryCondition,
  StoryEvaluationContext,
  StoryExecutionCallbacks,
  StoryFightRequest,
  StoryNode,
};

export interface DialogStep {
  t:
    | 'talk'
    | 'emote'
    | 'bars'
    | 'fade'
    | 'shake'
    | 'cam'
    | 'cam_scale'
    | 'spawn'
    | 'copy_role'
    | 'despawn'
    | 'move'
    | 'jump'
    | 'dir'
    | 'anim'
    | 'fx'
    | 'map'
    | 'ow'
    | 'bgm'
    | 'sfx'
    | 'schedule'
    | 'stealth'
    | 'visible'
    | 'door'
    | 'gateway'
    | 'misc_vis'
    | 'bld_hp'
    | 'bld_move'
    | 'light'
    | 'head_name'
    | 'revert_name'
    | 'flock_scare'
    | 'weather_rain'
    | 'weather_snow'
    | 'end';
  uid?: number;
  tempId?: number;
  n?: string;
  p?: string;
  m?: string | number; // text for talk, mode for fade/cam/copy_role/revert_name
  st?: number; // TalkMessageNode showType (0=normal, 1=narration, 2=monologue, 4=banner)
  face?: string;
  noImg?: number;
  mode?: number;
  e?: string; // emote key or fx name
  on?: number | boolean; // bars/stealth/visible/door/light/weather 1/0 or bool
  s?: number; // fade duration sec
  sec?: number; // bld_move duration
  d?: number; // shake duration or dir 0..3
  str?: number; // shake strength
  r?: number; // cam_scale ratio
  fast?: number;
  dash?: number;
  auto?: number;
  target?: number;
  sp?: string; // spriteId for spawn
  a?: string; // animation clip name
  id?: string | number;
  map?: string;
  area?: string;
  x?: number;
  y?: number;
  dir?: number;
  cmd?: number;
  lock?: number;
  show?: number;
  box?: number;
  miscId?: number;
  boxId?: number;
  broken?: number;
  ani?: number;
  power?: number;
  instant?: boolean;
  delay?: number;
  pics?: string[];
  texts?: string[];
  clear?: number;
}

export interface ScenarioData {
  s: DialogStep[];
  npcs?: number[];
  map?: string;
}

export interface MasterStoryGraph {
  id: string;
  title: string;
  start: string;
  playEntries?: string[];
  maps: string[];
  npcs: number[];
  req: string[];
  forbid: string[];
  scens: string[];
  nodes: Record<string, StoryNode>;
  headless?: boolean;
  openConds?: StoryCondition[];
  playConds?: StoryCondition[];
  exitConds?: StoryCondition[];
  repeat?: boolean;
  forceFinish?: boolean;
  minTimeDiv?: number;
}

export interface PendingStoryEntry {
  graph: MasterStoryGraph;
  initialNodeId?: string;
}

export type BattleOutcomeInput = 'win' | 'lose' | 'escape' | 'victory' | 'defeat' | 'flee';

export function battleOutcomeToResultCode(outcome: BattleOutcomeInput): number {
  if (outcome === 'win' || outcome === 'victory') return 0;
  if (outcome === 'lose' || outcome === 'defeat') return 1;
  return 3;
}

export type MainStoryCategoryId =
  | 'main_court'
  | 'regions_cities'
  | 'sects_factions'
  | 'partners_pets'
  | 'side_dynamic'
  | 'dlc_routes';

export interface StoryCategoryDef {
  id: MainStoryCategoryId;
  title: string;
  desc: string;
}

const DLC_MASKS: Record<string, number> = {
  dlc_jiuliu_sect: 4, dlc_ji_fuling: 4,
  dlc_penglai_island: 16, dlc_sword_tournament: 16,
  dlc5_qingfeng_legacy: 32,
};

export interface StoryChapterNode {
  id: string;
  title: string;
  category: MainStoryCategoryId;
  order: number;
  dlcRequired?: 'dlc1' | 'dlc2' | 'dlc3' | 'dlc4' | 'dlc5';
  stories: string[];
}

export interface CompiledStoryChapters {
  categories: StoryCategoryDef[];
  chapters: StoryChapterNode[];
}

export interface StoryGroupDef {
  id: string;
  name?: string;
  category?: MainStoryCategoryId;
  order?: number;
  count: number;
  stories: string[];
}

export interface StoryIndex {
  totalBundles: number;
  totalScenarioGraphs: number;
  totalDialogueLines: number;
  totalMasterStories: number;
  dialogBuckets: number;
  graphBuckets: number;
  byMap: Record<string, string[]>;
  byNpc: Record<string, string[]>;
  global?: string[];
  storyGroups: StoryGroupDef[];
  storyMeta: Record<string, [number, string]>; // storyId -> [graphBucket, shortTitle]
}

export interface StoryJournalEntry {
  storyId: string;
  title: string;
  text: string;
  day: number;
}

export interface ActiveStoryRecord {
  id: string;
  title: string;
  groupName: string;
  mapId?: string;
  tip: string;
  dayStarted: number;
  foreground?: boolean;
  journalObjective?: boolean;
  completed: boolean;
}

export interface StoryTrackerGoal {
  groupName: string;
  storyId: string;
  title: string;
  hint: string;
  mapId?: string;
}

export interface ChapterProgressInfo {
  chapterId: string;
  total: number;
  completed: number;
  percent: number;
  nextStoryId: string | null;
}

/** Canonical opening & city auto-trigger order matching authentic Hero's Adventure progression */
const CANONICAL_MAP_AUTO_ORDER: Record<string, string[]> = {
  '5006': ['Role1-1'],
  '1301': ['Role1-2', 'Role1-2-3', 'Role1-2-4', 'Role1-3', 'M1301-2'],
  '1400': ['Role1-6', 'M1400-1'],
  '1100': ['Main10099-1', 'M1100-1', 'Wish-1'],
  '20100': ['M20100-0', 'M20100-1'],
  '20200': ['M20200-0', 'M20200-1'],
  '20300': ['M20300-0', 'M20300-1'],
  '20400': ['M20400-0', 'M20400-1'],
  '20500': ['M20500-1', 'M20500-2'],
};

/** Fallback friendly Vietnamese titles for canonical opening stories whose raw ID is used as title */
const FRIENDLY_STORY_TITLES: Record<string, { title: string; hint: string; mapId: string }> = {
  'Role1-1': {
    title: 'Cuộc giao đấu trong rừng',
    hint: 'Chọn người muốn tiếp cận và quyết định cách cứu giúp.',
    mapId: '5006',
  },
  'Role1-2': {
    title: 'Dưỡng thương ở Miếu Hoang',
    hint: 'Nói chuyện với người vừa được cứu và chọn phần thưởng.',
    mapId: '1301',
  },
  'Role1-2-3': {
    title: 'Phá Miếu · Trói Lạc Thiên Tuyết',
    hint: 'Xử lý tình huống với nữ bổ khoái Thần Bộ Môn tại Miếu Hoang.',
    mapId: '1301',
  },
  'Role1-2-4': {
    title: 'Phá Miếu · Trói Đệ Tử Yến Tử Ổ',
    hint: 'Xử lý tình huống với đệ tử Yến Tử Ổ tại Miếu Hoang.',
    mapId: '1301',
  },
  'Role1-3': {
    title: 'Đêm đầu ở Miếu Hoang',
    hint: 'Nghỉ tại miếu ba canh giờ để chờ người bị thương hồi phục.',
    mapId: '1301',
  },
  'Role1-4': {
    title: 'Tìm thức ăn',
    hint: 'Mở bản đồ lớn, đến Mê Tung Lâm tìm thức ăn rồi trở về miếu.',
    mapId: '1400',
  },
  'Role1-6': {
    title: 'Rời Mê Tung Lâm · Tiến Về Vô Danh Thôn',
    hint: 'Rời khỏi Mê Tung Lâm để tới Vô Danh Tiểu Thôn bắt đầu hành tẩu.',
    mapId: '1400',
  },
  'Main10099-1': {
    title: 'Kỳ Duyên Yến Ca Hành tại Vô Danh Thôn',
    hint: 'Gặp gỡ lão tiền bối Yến Ca Hành tại Vô Danh Tiểu Thôn để nhận chỉ điểm võ học.',
    mapId: '1100',
  },
  'M1100-1': {
    title: 'Thôn Nhỏ Mật Thám',
    hint: 'Dạo quanh Vô Danh Tiểu Thôn, làm quen dân làng và điều tra mật thám.',
    mapId: '1100',
  },
  'Wish-1': {
    title: 'Tiểu Hà Mễ Lập Chí',
    hint: 'Rèn luyện bản thân, nâng cao danh vọng và khám phá các đại thành Trung Nguyên.',
    mapId: '1100',
  },
  'M1100-27': {
    title: 'Thuần phục dã thú · Vô Danh Thôn',
    hint: 'Trò chuyện với Lưu Thập Bát ở Vô Danh Tiểu Thôn để học thuật thuần thú.',
    mapId: '1100',
  },
};

/** Pure-JS RFC 1321 MD5 matching Python hashlib.md5(key.lower().encode('utf-8')) */
function md5First32(str: string): number {
  const bytes = new TextEncoder().encode(str.toLowerCase());
  const len = bytes.length;
  const bitLen = len * 8;
  const padLen = ((len + 8) >>> 6) * 64 + 64;
  const buf = new Uint8Array(padLen);
  buf.set(bytes);
  buf[len] = 0x80;
  const view = new DataView(buf.buffer);
  view.setUint32(padLen - 8, bitLen >>> 0, true);
  view.setUint32(padLen - 4, Math.floor(bitLen / 0x100000000), true);

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  const S = [
    7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
  ];
  const K = new Uint32Array(64);
  for (let i = 0; i < 64; i++) {
    K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0;
  }

  const M = new Uint32Array(16);
  for (let off = 0; off < padLen; off += 64) {
    for (let j = 0; j < 16; j++) M[j] = view.getUint32(off + j * 4, true);
    let A = a0;
    let B = b0;
    let C = c0;
    let D = d0;
    for (let i = 0; i < 64; i++) {
      let F: number;
      let g: number;
      if (i < 16) {
        F = (B & C) | (~B & D);
        g = i;
      } else if (i < 32) {
        F = (D & B) | (~D & C);
        g = (5 * i + 1) & 15;
      } else if (i < 48) {
        F = B ^ C ^ D;
        g = (3 * i + 5) & 15;
      } else {
        F = C ^ (B | ~D);
        g = (7 * i) & 15;
      }
      const sum = (A + F + K[i] + M[g]) >>> 0;
      const rot = ((sum << S[i]) | (sum >>> (32 - S[i]))) >>> 0;
      A = D;
      D = C;
      C = B;
      B = (B + rot) >>> 0;
    }
    a0 = (a0 + A) >>> 0;
    b0 = (b0 + B) >>> 0;
    c0 = (c0 + C) >>> 0;
    d0 = (d0 + D) >>> 0;
  }
  const b1 = a0 & 0xff;
  const b2 = (a0 >>> 8) & 0xff;
  const b3 = (a0 >>> 16) & 0xff;
  const b4 = (a0 >>> 24) & 0xff;
  return ((b1 << 24) | (b2 << 16) | (b3 << 8) | b4) >>> 0;
}

function isContextObj(arg: ReadonlySet<string> | StoryEvaluationContext): arg is StoryEvaluationContext {
  return !(arg instanceof Set) && typeof (arg as StoryEvaluationContext).flags === 'object';
}

export class StoryEngine {
  index: StoryIndex | null = null;
  chaptersData: CompiledStoryChapters | null = null;
  completedStories = new Set<string>();
  closedStories = new Set<string>();
  timedOutStories = new Set<string>();
  failedStories = new Set<string>();
  activeStories = new Map<string, ActiveStoryRecord>();
  watchedVideos = new Set<string>();
  hearsayLogs: Array<{ key: string; text: string; day: number }> = [];
  newsLogs: Array<{ newsType: number; key: string; text: string; day: number }> = [];
  journalLogs: StoryJournalEntry[] = [];
  pendingFight: StoryFightRequest | null = null;
  suspendedNodes: Record<string, string[]> = {};
  lastBattleResult: number | null = null;

  private readonly dialogCache = new Map<number, Record<string, ScenarioData>>();
  private readonly graphCache = new Map<number, Record<string, MasterStoryGraph>>();
  private readonly storyToGroup = new Map<string, string>();
  private readonly courtOrder = new Map<string, number>();

  private readonly dlcMasks = new Map<string, number>();
  private readonly partnerStories = new Set<string>();
  private readonly chapterTitles = new Map<string, string>();

  beginForestWait(ctx: StoryEvaluationContext): void {
    const vm = ctx.scenario;
    if (!vm) return;
    vm.removeFlag('clicked_Role1-1 thần Kham');
    if (!vm.getTagNum('forestVisitorDue')) {
      vm.setTagNum('forestVisitorDue', (ctx.day ?? 1) * 96 + (ctx.quarter ?? 0) + 5);
    }
  }

  isDirectedStory(id: string): boolean {
    return this.isCourtStory(id) || this.chapterTitles.has(id);
  }

  isCourtStory(id: string): boolean {
    return this.courtOrder.has(id);
  }

  courtBackgroundIds(): string[] {
    return backgroundStories.filter(id => this.isDirectedStory(id));
  }

  private readonly chaptersById = new Map<string, StoryChapterNode>();

  async init(): Promise<void> {
    try {
      const [idxRes, chRes] = await Promise.all([
        fetch('./data/story/story_index.json'),
        fetch('./data/story/story_chapters.json'),
      ]);
      if (idxRes.ok) {
        this.index = (await idxRes.json()) as StoryIndex;
        this.storyToGroup.clear();
        for (const g of this.index.storyGroups ?? []) {
          const gName = g.name || g.id;
          for (const sid of g.stories) {
            if (!this.storyToGroup.has(sid)) this.storyToGroup.set(sid, gName);
          }
        }
      }
      if (chRes.ok) {
        this.chaptersData = (await chRes.json()) as CompiledStoryChapters;
        this.chaptersById.clear();
        this.courtOrder.clear();
        this.chapterTitles.clear();
        this.partnerStories.clear();
        this.dlcMasks.clear();
        for (const ch of this.chaptersData.chapters ?? []) {
          this.chaptersById.set(ch.id, ch);
          for (const [index, sid] of ch.stories.entries()) {
            if (ch.category === 'partners_pets') this.partnerStories.add(sid);
            if (ch.category === 'dlc_routes') {
              const mask = DLC_MASKS[ch.id];
              if (mask) this.dlcMasks.set(sid, mask);
            }
            if (ch.category === 'side_dynamic' || ch.category === 'dlc_routes') {
              const label = ch.stories.length === 1 ? ch.title : ch.title + ' · ' + (index + 1);
              this.chapterTitles.set(sid, label);
            }
            if (ch.category === 'regions_cities' || ch.category === 'sects_factions' || ch.category === 'partners_pets') {
              this.chapterTitles.set(sid, (regionTitles as Record<string,string>)[sid] ?? ch.title + ' · Chuyện thứ ' + (index + 1));
            }
            if (ch.category === 'main_court') {
              this.courtOrder.set(sid, this.courtOrder.size);
              this.storyToGroup.set(sid, ch.title);
            }
            if (!this.storyToGroup.has(sid)) this.storyToGroup.set(sid, ch.title);
          }
        }
      }
    } catch {
      this.index = null;
      this.chaptersData = null;
    }
  }

  reset(): void {
    this.completedStories.clear();
    this.closedStories.clear();
    this.timedOutStories.clear();
    this.failedStories.clear();
    this.activeStories.clear();
    this.pinnedIds = null;
    this.encounterDays.clear();
    this.watchedVideos.clear();
    this.hearsayLogs = [];
    this.newsLogs = [];
    this.journalLogs = [];
    this.pendingFight = null;
    this.suspendedNodes = {};
    this.lastBattleResult = null;
  }

  getCategories(): StoryCategoryDef[] {
    return this.chaptersData?.categories ?? [];
  }

  getAllChapters(): StoryChapterNode[] {
    return this.chaptersData?.chapters ?? [];
  }

  getChaptersByCategory(categoryId?: MainStoryCategoryId): StoryChapterNode[] {
    const all = this.getAllChapters();
    if (!categoryId) return all;
    return all
      .filter((c) => c.category === categoryId)
      .slice()
      .sort((a, b) => a.order - b.order);
  }

  getChapterProgress(chapterId: string): ChapterProgressInfo {
    const ch = this.chaptersById.get(chapterId);
    if (!ch || ch.stories.length === 0) {
      return { chapterId, total: 0, completed: 0, percent: 0, nextStoryId: null };
    }
    let completed = 0;
    let nextStoryId: string | null = null;
    for (const sid of ch.stories) {
      if (this.completedStories.has(sid)) {
        completed++;
      } else if (!nextStoryId && !this.isStoryEnded(sid)) {
        nextStoryId = sid;
      }
    }
    const total = ch.stories.length;
    return {
      chapterId,
      total,
      completed,
      percent: total === 0 ? 0 : Math.round((completed / total) * 100),
      nextStoryId,
    };
  }

  async getScenario(key: string): Promise<ScenarioData | null> {
    if (!this.index || !key) return null;
    const b = md5First32(key) % this.index.dialogBuckets;
    let shard = this.dialogCache.get(b);
    if (!shard) {
      const res = await fetch(`./data/story/dialogs/b${String(b).padStart(2, '0')}.json`);
      if (!res.ok) return null;
      shard = (await res.json()) as Record<string, ScenarioData>;
      // The Sở Tương branch points at an empty copy of the shared confrontation.
      if (shard['XS20200-2_5']?.s.length === 0 && shard['XS20300-2_5']) {
        shard['XS20200-2_5'] = shard['XS20300-2_5'];
      }
      for (const scene of Object.values(shard)) {
        for (const step of scene.s) {
          const uid = step.n?.match(/^Nhân vật #(\d+)$/)?.[1];
          if (uid) step.n = (sideNames as Record<string,string>)[uid] ?? step.n;
        }
      }
      this.dialogCache.set(b, shard);
    }
    if (shard[key]) return shard[key];
    const lower = key.toLowerCase();
    for (const [k, v] of Object.entries(shard)) {
      if (k.toLowerCase() === lower) return v;
    }
    return null;
  }

  async getStoryGraph(storyId: string): Promise<MasterStoryGraph | null> {
    if (!this.index || !storyId) return null;
    const meta = this.index.storyMeta[storyId];
    const b = meta ? meta[0] : md5First32(storyId) % this.index.graphBuckets;
    let shard = this.graphCache.get(b);
    if (!shard) {
      const res = await fetch(`./data/story/graphs/g${String(b).padStart(2, '0')}.json`);
      if (!res.ok) return null;
      shard = (await res.json()) as Record<string, MasterStoryGraph>;
      const rules = conditionData as unknown as Record<string, Record<string, StoryCondition[]>>;
      for (const graph of Object.values(shard)) {
        const patch = rules[graph.id];
        if (!patch) continue;
        for (const [key, conditions] of Object.entries(patch)) {
          if (key === 'openConds' || key === 'playConds' || key === 'exitConds') graph[key] = conditions;
          else if (graph.nodes[key]) graph.nodes[key].conds = conditions;
        }
        if (patch.openConds || patch.playConds) {
          // req/forbid are flattened copies of flags already checked on each path.
          graph.req = [];
          graph.forbid = [];
        }
        // The exporter also embeds choice and random nodes in their parents.
        const options = Object.values(graph.nodes).filter(n => n.t === 'choice' || n.t === 'random');
        for (const node of Object.values(graph.nodes)) {
          for (const choice of node.ch ?? []) {
            const source = options.find(n => n.t === 'choice' && n.l === choice.l && n.nx === choice.to);
            if (source?.conds?.some(c => c.branches)) choice.conds = source.conds;
          }
          for (const branch of node.rand ?? []) {
            const source = options.find(n => n.t === 'random' && n.nx === branch.to);
            if (source?.conds?.some(c => c.branches)) branch.conds = source.conds;
          }
        }
      }
      // The forest hub multiplexes clicks, proximity and dialogue. A first-match
      // traversal otherwise always targets Luo before the player can select Hua.
      prepareForestOpening(shard);
      for (const graph of Object.values(shard)) {
        // All exported shards stored ChangePartnerNode.state itself in "join".
        // Unity uses 0 for adding a partner and 1 for removing one.
        const mask = this.dlcMasks.get(graph.id);
        if (mask && !graph.openConds?.some(c => c.c === 'HaveDlcCondition' && c.dlc === mask)) {
          graph.openConds = [{ c: 'HaveDlcCondition', dlc: mask }, ...(graph.openConds ?? [])];
        }
        for (const node of Object.values(graph.nodes)) {
          if (node.t === 'party' && node.join !== undefined) node.join = !node.join;
          // Header-only scenarios have 0 steps in the source bundle; pass straight through.
          if (node.t === 'scen' && ['R10015-2_0','M2346-3_2_2','M2348-1_4_3b','heibian-hide','M20100-1003_0','M20100-1004_0','Battle-1100_0'].includes(node.k ?? '')) node.t = 'pass';
        }
        if (courtTitles[graph.id]) graph.title = courtTitles[graph.id];
        else if (FRIENDLY_STORY_TITLES[graph.id]) graph.title = FRIENDLY_STORY_TITLES[graph.id].title;
        else if (this.chapterTitles.has(graph.id) && (!graph.title || graph.title === graph.id)) {
          graph.title = this.chapterTitles.get(graph.id)!;
        }
      }
      this.graphCache.set(b, shard);
    }
    return shard[storyId] ?? null;
  }

  getMapStoryIds(mapId: string): string[] {
    if (!this.index) return [];
    return this.index.byMap[mapId] ?? [];
  }

  getNpcStoryIds(npcUid: number | undefined): string[] {
    if (!this.index || !npcUid) return [];
    return this.index.byNpc[String(npcUid)] ?? [];
  }

  getStoryGroupName(storyId: string): string {
    return this.storyToGroup.get(storyId) ?? 'Sự Kiện Giang Hồ';
  }

  getStoryTitle(storyId: string): string {
    const friendly = FRIENDLY_STORY_TITLES[storyId];
    if (friendly) return friendly.title;
    const title = courtTitles[storyId] ?? this.index?.storyMeta[storyId]?.[1];
    return title && title !== storyId ? title : this.chapterTitles.get(storyId) ?? storyId;
  }

  markVideoWatched(videoId: string): void {
    if (videoId) this.watchedVideos.add(videoId);
  }

  markStarted(story: MasterStoryGraph, day: number): void {
    const existing = this.activeStories.get(story.id);
    if (existing) {
      existing.completed = false;
      if (!story.headless) existing.foreground = true;
      return;
    }
    const friendly = FRIENDLY_STORY_TITLES[story.id];
    this.activeStories.set(story.id, {
      id: story.id,
      title: friendly?.title ?? (story.title || this.getStoryTitle(story.id)),
      groupName: this.getStoryGroupName(story.id),
      mapId: friendly?.mapId ?? story.maps[0],
      tip: friendly?.hint ?? `Đang diễn tiến tuyến 【${story.title || story.id}】.`,
      dayStarted: day,
      foreground: !story.headless,
      completed: false,
    });
  }

  markCompleted(storyId: string, day = 1): void {
    if (!storyId) return;
    if (this.closedStories.has(storyId) || this.timedOutStories.has(storyId) || this.failedStories.has(storyId)) {
      return;
    }
    this.completedStories.add(storyId);
    const rec = this.activeStories.get(storyId);
    if (rec) {
      rec.completed = true;
    } else {
      const friendly = FRIENDLY_STORY_TITLES[storyId];
      this.activeStories.set(storyId, {
        id: storyId,
        title: this.getStoryTitle(storyId),
        groupName: this.getStoryGroupName(storyId),
        mapId: friendly?.mapId,
        tip: friendly?.hint ?? 'Đã hoàn tất sự kiện.',
        dayStarted: day,
        completed: true,
      });
    }
  }

  markClosed(storyId: string): void {
    if (storyId) this.closedStories.add(storyId);
  }

  markTimedOut(storyId: string): void {
    if (storyId) this.timedOutStories.add(storyId);
  }

  markFailed(storyId: string): void {
    if (storyId) this.failedStories.add(storyId);
  }

  isStoryEnded(storyId: string): boolean {
    return (
      this.completedStories.has(storyId) ||
      this.closedStories.has(storyId) ||
      this.timedOutStories.has(storyId) ||
      this.failedStories.has(storyId)
    );
  }

  addHearsay(key: string, text: string, day: number): void {
    if (!text) return;
    if (!this.hearsayLogs.some((h) => h.key === key && h.text === text)) {
      this.hearsayLogs.unshift({ key, text, day });
      if (this.hearsayLogs.length > 100) this.hearsayLogs.pop();
    }
  }

  addNews(newsType: number, key: string, text: string, day: number): void {
    if (!text) return;
    if (!this.newsLogs.some((n) => n.key === key && n.text === text)) {
      this.newsLogs.unshift({ newsType, key, text, day });
      if (this.newsLogs.length > 80) this.newsLogs.pop();
    }
  }

  addJournalTip(storyId: string, title: string, text: string, day: number): void {
    if (!text) return;
    if (!this.journalLogs.some((l) => l.storyId === storyId && l.text === text)) {
      this.journalLogs.unshift({ storyId, title, text, day });
      if (this.journalLogs.length > 120) this.journalLogs.pop();
    }
    const rec = this.activeStories.get(storyId);
    if (rec) {
      rec.tip = text;
      rec.journalObjective = true;
    } else {
      this.activeStories.set(storyId, {
        id: storyId,
        title: title || this.getStoryTitle(storyId),
        groupName: this.getStoryGroupName(storyId),
        tip: text,
        journalObjective: true,
        dayStarted: day,
        completed: this.completedStories.has(storyId),
      });
    }
  }

  setPendingFight(req: StoryFightRequest | null): void {
    this.pendingFight = req;
  }

  suspendStory(storyId: string, nodeIds: string[], scenario?: StoryEvaluationContext['scenario']): void {
    if (!storyId) return;
    const clean = [...new Set(nodeIds.filter(Boolean))];
    if (clean.length === 0) {
      delete this.suspendedNodes[storyId];
      scenario?.clearSuspendedNodes(storyId);
    } else {
      this.suspendedNodes[storyId] = clean;
      scenario?.setSuspendedNodes(storyId, clean);
    }
  }

  clearSuspended(storyId: string, scenario?: StoryEvaluationContext['scenario']): void {
    if (!storyId) return;
    delete this.suspendedNodes[storyId];
    scenario?.clearSuspendedNodes(storyId);
  }

  getSuspendedNodeIds(storyId: string, scenario?: StoryEvaluationContext['scenario']): string[] {
    const local = this.suspendedNodes[storyId];
    if (local && local.length > 0) return local;
    return scenario?.getSuspendedNodes(storyId) ?? [];
  }

  private toEvalContext(flagsOrCtx: ReadonlySet<string> | StoryEvaluationContext): StoryEvaluationContext {
    if (isContextObj(flagsOrCtx)) return flagsOrCtx;
    return {
      flags: flagsOrCtx,
      completedStories: this.completedStories,
      closedStories: this.closedStories,
      timedOutStories: this.timedOutStories,
      lastBattleResult: this.lastBattleResult,
    };
  }

  private canNodeRun(
    node: StoryNode | undefined,
    graph: MasterStoryGraph,
    ctx: StoryEvaluationContext,
    depth = 0,
  ): boolean {
    if (!node || depth > 8) return false;
    if (node.ch?.length && this.isDirectedStory(graph.id) &&
        !node.ch.some(c => evaluateConditions(c.conds, ctx))) return false;
    if (node.conds && !evaluateConditions(node.conds, ctx)) return false;
    if (
      node.t === 'pass' &&
      !node.nx &&
      (!node.ch || node.ch.length === 0) &&
      (!node.rand || node.rand.length === 0) &&
      node.nexts &&
      node.nexts.length > 0
    ) {
      return node.nexts.some((tid) => this.canNodeRun(graph.nodes[tid], graph, ctx, depth + 1));
    }
    return true;
  }

  resolveStoryEntryNodeId(graph: MasterStoryGraph, ctx: StoryEvaluationContext): string {
    if (graph.playEntries && graph.playEntries.length > 0) {
      for (const eid of graph.playEntries) {
        const node = graph.nodes[eid];
        if (node && this.canNodeRun(node, graph, ctx)) {
          return eid;
        }
      }
      for (const eid of graph.playEntries) {
        if (graph.nodes[eid]) return eid;
      }
    }
    return graph.start;
  }

  resolveResumableNodeId(graph: MasterStoryGraph, ctx: StoryEvaluationContext): string | null {
    const mask = this.dlcMasks.get(graph.id);
    if (mask && !evaluateConditions([{ c: 'HaveDlcCondition', dlc: mask }], ctx)) return null;
    const waiting = this.getSuspendedNodeIds(graph.id, ctx.scenario);
    if (waiting.length === 0) return null;
    for (const nid of waiting) {
      const node = graph.nodes[nid];
      if (node && this.canNodeRun(node, graph, ctx)) {
        return nid;
      }
    }
    return null;
  }

  private getCachedStoryGraph(storyId: string): MasterStoryGraph | undefined {
    for (const shard of this.graphCache.values()) {
      if (shard[storyId]) return shard[storyId];
    }
    return undefined;
  }

  /**
   * Resolves the next StoryNode ID to resume after a StoryFightRequest finishes.
   * Aligns Unity BattleFinishResult semantics: victory/win -> 0, defeat/lose -> 1, flee/escape -> 3.
   */
  resumeAfterFight(
    outcome: BattleOutcomeInput,
    options?: { condIndex?: number; hidden?: boolean; dlcBranch?: 0 | 1 | 2 },
    ctx?: StoryEvaluationContext,
  ): { storyId: string; nextNodeId: string | null } | null {
    this.lastBattleResult = battleOutcomeToResultCode(outcome);
    const req = this.pendingFight;
    this.pendingFight = null;
    if (!req) return null;

    const evalCtx: StoryEvaluationContext | undefined = ctx
      ? { ...ctx, lastBattleResult: this.lastBattleResult }
      : undefined;

    const pickFromNexts = (list: string[] | undefined, fallback: string | null): string | null => {
      if (evalCtx && list && list.length > 0) {
        const g = this.getCachedStoryGraph(req.storyId);
        if (g) {
          for (const tid of list) {
            const targetNode = g.nodes[tid];
            if (targetNode && this.canNodeRun(targetNode, g, evalCtx)) {
              return tid;
            }
          }
        }
      }
      return fallback;
    };

    let nextNodeId: string | null;
    if (outcome === 'win' || outcome === 'victory') {
      if (options?.hidden && (req.winHidden || req.winHiddenNexts?.length)) {
        nextNodeId = pickFromNexts(req.winHiddenNexts, req.winHidden ?? null)
          ?? pickFromNexts(req.winNexts, req.winNodeId);
      } else if (typeof options?.condIndex === 'number' && req.condWins?.[options.condIndex]) {
        nextNodeId = req.condWins[options.condIndex] ?? req.winNodeId;
      } else if (options?.dlcBranch === 1 && req.win1) {
        nextNodeId = req.win1;
      } else if (options?.dlcBranch === 2 && req.win2) {
        nextNodeId = req.win2;
      } else {
        nextNodeId = pickFromNexts(req.winNexts, req.winNodeId);
      }
    } else if (outcome === 'escape' || outcome === 'flee') {
      nextNodeId = pickFromNexts(req.escapeNexts, req.escapeNodeId ?? req.loseNodeId);
    } else {
      if (options?.hidden && (req.loseHidden || req.loseHiddenNexts?.length)) {
        nextNodeId = pickFromNexts(req.loseHiddenNexts, req.loseHidden ?? null)
          ?? pickFromNexts(req.loseNexts, req.loseNodeId);
      } else if (typeof options?.condIndex === 'number' && req.condLoses?.[options.condIndex]) {
        nextNodeId = req.condLoses[options.condIndex] ?? req.loseNodeId;
      } else {
        nextNodeId = pickFromNexts(req.loseNexts, req.loseNodeId);
      }
    }
    return { storyId: req.storyId, nextNodeId };
  }

  /**
   * Check whether a StoryGraph's Unity conditions allow it to run right now.
   * Enforces req, forbid, !exitConds, AND openConds, AND playConds.
   */
  isGraphConditionMet(
    g: MasterStoryGraph,
    flagsOrCtx: ReadonlySet<string> | StoryEvaluationContext,
  ): boolean {
    const ctx = this.toEvalContext(flagsOrCtx);

    // The unnumbered sparring prototypes have no trigger. Only their
    // NPC-bound counterparts should be offered during normal play.
    if (/^Test-\d+$/.test(g.id) && !g.openConds?.length && !g.playConds?.length &&
        !g.npcs.length && !g.maps.length) return false;

    // Standalone copies of the two night scenes also occur inside Role1-3.
    if (g.id === 'Role1-3-1' || g.id === 'Role1-3-2') return false;
    const reqOk = g.req.length === 0 || g.req.every((f) => ctx.flags.has(f));
    const forbidOk = g.forbid.every((f) => !ctx.flags.has(f));
    if (!reqOk || !forbidOk) return false;

    if (g.exitConds && g.exitConds.length > 0 && evaluateConditions(g.exitConds, ctx)) {
      return false;
    }
    if (g.openConds && g.openConds.length > 0 && !evaluateConditions(g.openConds, ctx)) {
      return false;
    }
    if (g.playConds && g.playConds.length > 0 && !evaluateConditions(g.playConds, ctx)) {
      return false;
    }
    return true;
  }

  /**
   * Silently evaluates & executes a headless StoryGraph (`headless: true`, no `scen`/`choice` UI nodes)
   * without opening StoryEventModal. Supports playEntries[], nexts[], and HoldNode suspension.
   */
  async executeHeadlessGraph(
    graph: MasterStoryGraph,
    ctx: StoryEvaluationContext,
    cb: StoryExecutionCallbacks,
  ): Promise<boolean> {
    const resumeId = this.resolveResumableNodeId(graph, ctx);
    let entryId: string | null = null;
    if (resumeId) {
      if (graph.exitConds && graph.exitConds.length > 0 && evaluateConditions(graph.exitConds, ctx)) {
        this.clearSuspended(graph.id, ctx.scenario);
        return false;
      }
      entryId = resumeId;
    } else {
      // A locked continuation is not a new start. Replaying the prefix can award loot twice.
      if (this.getSuspendedNodeIds(graph.id, ctx.scenario).length) return false;
      if (!this.isGraphConditionMet(graph, ctx)) return false;
      if (graph.playEntries && graph.playEntries.length > 0) {
        for (const eid of graph.playEntries) {
          const n = graph.nodes[eid];
          if (n && this.canNodeRun(n, graph, ctx)) {
            entryId = eid;
            break;
          }
        }
        if (!entryId) {
          const waitIds = graph.playEntries.filter((eid) => graph.nodes[eid]?.t === 'pass');
          if (waitIds.length > 0) {
            this.suspendStory(graph.id, waitIds, ctx.scenario);
          }
          return false;
        }
      } else {
        entryId = graph.start;
      }
    }

    if (!graph.headless) this.markStarted(graph, ctx.day ?? 1);
    this.clearSuspended(graph.id, ctx.scenario);

    let endedWithoutCompletion = false;
    const wrappedCb: StoryExecutionCallbacks = {
      ...cb,
      onHearsay: (key, msg) => {
        this.addHearsay(key, msg, ctx.day ?? 1);
        cb.onHearsay?.(key, msg);
      },
      onNews: (newsType, key, msg) => {
        this.addNews(newsType, key, msg, ctx.day ?? 1);
        cb.onNews?.(newsType, key, msg);
      },
      onStoryClose: (targetId) => {
        if (!targetId || targetId === graph.id) endedWithoutCompletion = true;
        this.markClosed(targetId || graph.id);
        this.clearSuspended(targetId || graph.id, ctx.scenario);
        cb.onStoryClose?.(targetId);
      },
      onStoryFail: (sid) => {
        if (!sid || sid === graph.id) endedWithoutCompletion = true;
        this.markFailed(sid || graph.id);
        this.clearSuspended(sid || graph.id, ctx.scenario);
        cb.onStoryFail?.(sid);
      },
      onStoryTimeout: (sid) => {
        if (!sid || sid === graph.id) endedWithoutCompletion = true;
        this.markTimedOut(sid || graph.id);
        this.clearSuspended(sid || graph.id, ctx.scenario);
        cb.onStoryTimeout?.(sid);
      },
    };

    const queue: string[] = entryId ? [entryId] : [];
    const visited = new Set<string>();
    let hops = 0;
    let suspended = false;

    while (queue.length > 0 && hops < 128) {
      const curId = queue.shift()!;
      if (visited.has(curId)) continue;
      visited.add(curId);
      hops++;

      const node: StoryNode | undefined = graph.nodes[curId];
      if (!node) continue;
      if (node.t === 'scen' || node.t === 'choice') {
        return false;
      }

      if (node.t === 'pass') {
        if (node.conds && !evaluateConditions(node.conds, ctx)) {
          this.suspendStory(graph.id, [curId], ctx.scenario);
          suspended = true;
          continue;
        }
        if (node.rand && node.rand.length > 0) {
          const picked = pickWeightedRandomBranch(node.rand, ctx);
          if (picked?.to) queue.push(picked.to);
          else if (node.nx) queue.push(node.nx);
          continue;
        }
        if (node.nexts && node.nexts.length > 0) {
          let matchedBranch = false;
          for (const tid of node.nexts) {
            const tNode = graph.nodes[tid];
            if (tNode && this.canNodeRun(tNode, graph, ctx)) {
              queue.push(tid);
              matchedBranch = true;
              break;
            }
          }
          if (!matchedBranch) {
            const waitIds = node.nexts.filter((tid) => graph.nodes[tid]?.t === 'pass');
            this.suspendStory(graph.id, waitIds.length > 0 ? waitIds : [curId], ctx.scenario);
            suspended = true;
          }
          continue;
        }
        if (node.nx) queue.push(node.nx);
        continue;
      }

      const res = executeActionNode(node, graph.id, this.getStoryTitle(graph.id), ctx, wrappedCb);

      if (res.suspendReason === 'unsupported') {
        this.suspendStory(graph.id, [curId], ctx.scenario);
        return false;
      }
      if (res.suspendReason === 'fight' && res.fightRequest) {
        this.setPendingFight(res.fightRequest);
        cb.onFightRequest?.(res.fightRequest);
        cb.onFight?.(res.fightRequest.battleId, res.fightRequest);
        return true;
      }
      if (res.suspendReason === 'ending') {
        cb.onEnding?.(node.id || graph.id);
        this.clearSuspended(graph.id, ctx.scenario);
        this.markCompleted(graph.id, ctx.day ?? 1);
        return true;
      }

      if (node.nexts && node.nexts.length > 1) {
        const hasPassOrCond = node.nexts.some((tid) => {
          const tn = graph.nodes[tid];
          return Boolean(tn && (tn.t === 'pass' || (tn.conds && tn.conds.length > 0)));
        });
        if (hasPassOrCond) {
          let matched = false;
          for (const tid of node.nexts) {
            const tn = graph.nodes[tid];
            if (tn && tn.t !== 'pass' && (!tn.conds || evaluateConditions(tn.conds, ctx))) {
              queue.push(tid);
              matched = true;
            } else if (tn && tn.t === 'pass' && !matched && this.canNodeRun(tn, graph, ctx)) {
              queue.push(tid);
              matched = true;
            }
          }
          if (!matched) {
            const waitIds = node.nexts.filter((tid) => graph.nodes[tid]?.t === 'pass');
            if (waitIds.length > 0) {
              this.suspendStory(graph.id, waitIds, ctx.scenario);
              suspended = true;
            }
          }
        } else {
          for (const tid of node.nexts) {
            if (graph.nodes[tid]) queue.push(tid);
          }
        }
      } else if (res.nextNodeId) {
        queue.push(res.nextNodeId);
      }
    }

    const remaining = queue.filter(id => !visited.has(id));
    if (remaining.length) {
      this.suspendStory(graph.id, [...this.getSuspendedNodeIds(graph.id, ctx.scenario), ...remaining], ctx.scenario);
      return true;
    }
    if (suspended) {
      return hops > 1;
    }

    this.clearSuspended(graph.id, ctx.scenario);
    if (!graph.repeat && !endedWithoutCompletion) {
      this.markCompleted(graph.id, ctx.day ?? 1);
    }
    return true;
  }

  /**
   * Returns all runnable non-headless stories for the current map (across ALL 308 maps),
   * WorldMap global[] stories, AND any suspended HoldNode stories ready to resume.
   */
  async getPendingMapStories(
    mapId: string,
    flagsOrCtx: ReadonlySet<string> | StoryEvaluationContext,
  ): Promise<PendingStoryEntry[]> {
    const ctx = this.toEvalContext(flagsOrCtx);
    const out: PendingStoryEntry[] = [];
    const seen = new Set<string>();

    // 1. Check suspended HoldNode stories first (across any map or WorldMap)
    const suspendedIds = new Set<string>(Object.keys(this.suspendedNodes));
    if (ctx.scenario) {
      for (const sid of ctx.scenario.suspendedNodes.keys()) suspendedIds.add(sid);
    }
    for (const sid of suspendedIds) {
      if (this.isStoryEnded(sid)) {
        continue;
      }
      const g = await this.getStoryGraph(sid);
      if (!g || g.headless) continue;
      const reqOk = g.req.length === 0 || g.req.every((f) => ctx.flags.has(f));
      const forbidOk = g.forbid.every((f) => !ctx.flags.has(f));
      if (!reqOk || !forbidOk) continue;
      if (g.exitConds && g.exitConds.length > 0 && evaluateConditions(g.exitConds, ctx)) continue;

      const resumeId = this.resolveResumableNodeId(g, ctx);
      if (resumeId) {
        seen.add(sid);
        out.push({ graph: g, initialNodeId: resumeId });
      }
    }

    // The opening clearing is private until the prologue resolves. Do not
    // let global messengers take control while the player waits or meditates.
    if (mapId === '5006' && !ctx.onWorldMap && this.getSuspendedNodeIds('Role1-1', ctx.scenario).length) {
      return out.filter(entry => entry.graph.id === 'Role1-1');
    }

    // 2. Check canonical map order + all byMap[mapId] + all global[] stories
    const canonical = CANONICAL_MAP_AUTO_ORDER[mapId] ?? [];
    const mapSpecific = mapId ? this.getMapStoryIds(mapId) : [];
    const globalList = this.index?.global ?? [];
    // Only eligible scenes can run. Chapter order breaks ties, never unlocks a branch.
    const mapped = new Set(Object.values(this.index?.byMap ?? {}).flat());
    const extra = [...this.courtOrder.keys(), ...this.chapterTitles.keys()].filter(id => ctx.onWorldMap || !mapped.has(id));
    const ranked = [...new Set([...mapSpecific, ...globalList, ...extra])].sort((a,b) =>
      (this.courtOrder.get(a) ?? Infinity) - (this.courtOrder.get(b) ?? Infinity));
    const candidates = [...canonical, ...ranked];

    for (const sid of candidates) {
      if (seen.has(sid)) continue;
      seen.add(sid);
      if (this.isStoryEnded(sid)) {
        continue;
      }
      if (this.getSuspendedNodeIds(sid, ctx.scenario).length > 0) continue;

      const g = await this.getStoryGraph(sid);
      if (!g || g.headless) continue;
      if (ctx.onWorldMap && g.maps.length && !g.maps.includes(ctx.currentWorldMapId || mapId) &&
          ![...(g.openConds ?? []), ...(g.playConds ?? [])].some(c => c.c === 'WorldMapAreaCondition' ||
            c.branches?.some(path => path.some(x => x.c === 'WorldMapAreaCondition')))) continue;
      if (!this.isGraphConditionMet(g, ctx)) continue;

      const entryId = this.resolveStoryEntryNodeId(g, ctx);
      const entryNode = g.nodes[entryId];
      if (!this.canNodeRun(entryNode, g, ctx)) continue;

      out.push({ graph: g, initialNodeId: entryId });
    }

    return out;
  }

  /**
   * Returns all runnable non-headless stories for an NPC dialogue interaction,
   * including any suspended HoldNode stories waiting on talking to this NPC.
   */
  async invitationFor(uid: number, context: StoryEvaluationContext) {
    const ctx = { ...context, talkingNpcUid: uid, npcFunction: 1 };
    const entries = await this.getPendingNpcStories(uid, ctx);
    return entries.find(({ graph, initialNodeId }) =>
      [ ...(graph.openConds ?? []), ...(graph.playConds ?? []),
        ...(graph.nodes[initialNodeId ?? graph.start]?.conds ?? []) ]
        .some(c => [c, ...(c.branches?.flat() ?? [])].some(x =>
          x.c === 'TriggerNpcFunctionCondition' && x.funcType === 1 && x.npcId === uid)));
  }

  async getPendingNpcStories(
    npcUid: number | undefined,
    flagsOrCtx: ReadonlySet<string> | StoryEvaluationContext,
  ): Promise<PendingStoryEntry[]> {
    const ctx = this.toEvalContext(flagsOrCtx);
    const out: PendingStoryEntry[] = [];
    const seen = new Set<string>();

    // 1. Suspended stories ready to resume during this NPC interaction
    const suspendedIds = new Set<string>(Object.keys(this.suspendedNodes));
    if (ctx.scenario) {
      for (const sid of ctx.scenario.suspendedNodes.keys()) suspendedIds.add(sid);
    }
    for (const sid of suspendedIds) {
      if (this.isStoryEnded(sid)) {
        continue;
      }
      const g = await this.getStoryGraph(sid);
      if (!g || g.headless) continue;
      const reqOk = g.req.length === 0 || g.req.every((f) => ctx.flags.has(f));
      const forbidOk = g.forbid.every((f) => !ctx.flags.has(f));
      if (!reqOk || !forbidOk) continue;
      if (g.exitConds && g.exitConds.length > 0 && evaluateConditions(g.exitConds, ctx)) continue;

      // A timed or proximity continuation belongs to the map, not the
      // conversation menu of whichever resident the player happens to click.
      const resumeId = this.getSuspendedNodeIds(sid, ctx.scenario).find(id => {
        const node = g.nodes[id];
        const talks = (c: StoryCondition): boolean =>
          ((c.c === 'TalkToNpcCondition' || c.c === 'TriggerNpcFunctionCondition') && !c.neg && (!c.npcId || c.npcId === npcUid)) ||
          Boolean(c.branches?.some(path => path.some(talks) && evaluateConditions(path, ctx)));
        return node?.conds?.some(talks) && this.canNodeRun(node, g, ctx);
      });
      if (resumeId) {
        seen.add(sid);
        out.push({ graph: g, initialNodeId: resumeId });
      }
    }

    // 2. NPC-indexed stories
    const npcStories = [...this.getNpcStoryIds(npcUid)].sort((a,b) =>
      (this.courtOrder.get(a) ?? Infinity) - (this.courtOrder.get(b) ?? Infinity));
    for (const sid of npcStories) {
      if (seen.has(sid)) continue;
      seen.add(sid);
      if (this.isStoryEnded(sid)) {
        continue;
      }
      if (this.getSuspendedNodeIds(sid, ctx.scenario).length > 0) continue;

      const g = await this.getStoryGraph(sid);
      if (!g || g.headless) continue;
      if (!this.isGraphConditionMet(g, ctx)) continue;

      const entryId = this.resolveStoryEntryNodeId(g, ctx);
      const entryNode = g.nodes[entryId];
      if (!this.canNodeRun(entryNode, g, ctx)) continue;

      out.push({ graph: g, initialNodeId: entryId });
    }

    return out;
  }

  /**
   * Auto-trigger canonical storyline event when entering a map (runs once per storyId).
   */
  async getAutoTriggerStory(
    mapId: string,
    flagsOrCtx: ReadonlySet<string> | StoryEvaluationContext,
  ): Promise<MasterStoryGraph | null> {
    const ctx = this.toEvalContext(flagsOrCtx);
    const ordered = CANONICAL_MAP_AUTO_ORDER[mapId];
    if (ordered && ordered.length > 0) {
      for (const sid of ordered) {
        if (this.isStoryEnded(sid)) {
          continue;
        }
        const g = await this.getStoryGraph(sid);
        if (!g) continue;
        if (this.isGraphConditionMet(g, ctx)) {
          const entryId = this.resolveStoryEntryNodeId(g, ctx);
          if (this.canNodeRun(g.nodes[entryId], g, ctx)) {
            return g;
          }
        }
      }
    }
    const pending = await this.getPendingMapStories(mapId, ctx);
    return pending[0]?.graph ?? null;
  }

  /**
   * Pick the first runnable story for an NPC or Map that hasn't been completed yet.
   */
  async pickNextStory(
    candidateIds: string[],
    flagsOrCtx: ReadonlySet<string> | StoryEvaluationContext,
    ignoreCompleted = false,
  ): Promise<MasterStoryGraph | null> {
    const ctx = this.toEvalContext(flagsOrCtx);
    for (const sid of candidateIds) {
      if (!ignoreCompleted && this.completedStories.has(sid)) continue;
      if (this.closedStories.has(sid) || this.timedOutStories.has(sid) || this.failedStories.has(sid)) continue;
      const g = await this.getStoryGraph(sid);
      if (!g) continue;
      if (this.isGraphConditionMet(g, ctx)) {
        const entryId = this.resolveStoryEntryNodeId(g, ctx);
        if (this.canNodeRun(g.nodes[entryId], g, ctx)) {
          return g;
        }
      }
    }
    return null;
  }

  /**
   * Progressive primary objective for HUD .r-tracker & Ký Sự top banner.
   */
  // Automatic encounters are keyed by story step so a new objective can still run today.
  readonly encounterDays = new Map<string,number>();

  private pinnedIds: string[] | null = null;
  // A null list auto-tracks until the player customizes the HUD.
  isTrackedStory(id: string): boolean {
    const rec = this.activeStories.get(id);
    if (!rec || rec.completed || this.isStoryEnded(id)) return false;
    // Legacy saves also contain background listeners waiting for their first trigger.
    const g = this.getCachedStoryGraph(id);
    return rec.journalObjective || this.journalLogs.some(log => log.storyId === id) ||
      (!!this.suspendedNodes[id]?.length && (rec.foreground ?? (!!g && !g.headless)));
  }

  pinnedGoals(goals: StoryTrackerGoal[]): StoryTrackerGoal[] {
    if (!this.pinnedIds) return goals.filter(g => !g.storyId.startsWith('quest:')).slice(0, 3);
    const byId = new Map(goals.map(goal => [goal.storyId, goal]));
    return this.pinnedIds.flatMap(id => byId.get(id) ?? []).slice(0, 3);
  }

  toggleGoal(id: string, goals: StoryTrackerGoal[]): void {
    const ids = this.pinnedGoals(goals).map(g => g.storyId);
    if (ids.includes(id)) this.pinnedIds = ids.filter(key => key !== id);
    else if (ids.length < 3 && goals.some(g => g.storyId === id)) this.pinnedIds = [...ids,id];
  }

  automaticGoals(): void { this.pinnedIds = null; }

  getPrimaryTracker(flags: ReadonlySet<string>): StoryTrackerGoal {
    if (flags.has('Role1-1 Hai không tướng giúp') && !this.completedStories.has('Role1-4-1')) {
      return { groupName: 'Chính tuyến', storyId: 'Role1-4-1', title: 'Rời rừng', hint: 'Ra bản đồ lớn để tiếp tục hành trình.', mapId: '1000' };
    }
    if (!this.completedStories.has('Role1-1')) {
      const m = FRIENDLY_STORY_TITLES['Role1-1'];
      return { groupName: 'Chính Tuyến · Mở Màn', storyId: 'Role1-1', title: m.title, hint: m.hint, mapId: '5006' };
    }
    const neutral = flags.has('Role1-1 Hai không tướng giúp');
    const templeBranch = flags.has('Role1-1_temple_heal') ? 'Role1-2' : flags.has('Role1-1_kidnap_luo')
      ? 'Role1-2-3'
      : flags.has('Role1-1_kidnap_yanzi')
        ? 'Role1-2-4'
        : 'Role1-2';
    if (
      !neutral && !this.completedStories.has(templeBranch) &&
      !this.completedStories.has('Role1-2') &&
      !this.completedStories.has('Role1-2-3') &&
      !this.completedStories.has('Role1-2-4')
    ) {
      const m = FRIENDLY_STORY_TITLES[templeBranch];
      return { groupName: 'Chính Tuyến · Phá Miếu', storyId: templeBranch, title: m.title, hint: m.hint, mapId: '1301' };
    }
    if (!neutral && !this.completedStories.has('Role1-3')) {
      const m = FRIENDLY_STORY_TITLES['Role1-3'];
      return { groupName: 'Chính Tuyến · Phá Miếu', storyId: 'Role1-3', title: m.title, hint: m.hint, mapId: '1301' };
    }
    if (!neutral && !this.timedOutStories.has('Role1-4') && !this.completedStories.has('Role1-4') && (flags.has('Role1-1_save_yanzi') || flags.has('Role1-1_save_luo'))) {
      const gathering = flags.has('Role1-4 Tiến vào Mê Tung Lâm');
      return { groupName: 'Chính tuyến', storyId: 'Role1-4', ...FRIENDLY_STORY_TITLES['Role1-4'],
        hint: gathering ? 'Mang 5 quả mọng hoặc 1 phần thịt rắn về Miếu Hoang trước khi hết hạn.'
          : 'Ra bản đồ lớn rồi đến Mê Tung Lâm tìm thức ăn.' };

    }
    if (!this.completedStories.has('Main10099-1')) {
      const m = FRIENDLY_STORY_TITLES['Main10099-1'];
      return { groupName: 'Chính Tuyến · Vô Danh Tiểu Thôn', storyId: 'Main10099-1', title: m.title, hint: m.hint, mapId: '1100' };
    }
    for (const rec of [...this.activeStories.values()].sort((a, b) =>
      Number(this.isCourtStory(b.id)) - Number(this.isCourtStory(a.id)))) {
      if (!rec.completed && !this.closedStories.has(rec.id) && !this.timedOutStories.has(rec.id) && !this.failedStories.has(rec.id)) {
        return {
          groupName: rec.groupName,
          storyId: rec.id,
          title: rec.title,
          hint: rec.tip,
          mapId: rec.mapId,
        };
      }
    }
    const w = FRIENDLY_STORY_TITLES['Wish-1'];
    return { groupName: 'Chính Tuyến Giang Hồ', storyId: 'Wish-1', title: w.title, hint: w.hint, mapId: '1100' };
  }

  /**
   * Progressive Journal listing for the current map (max 12 relevant unlocked/completed items).
   */
  getProgressiveMapEvents(currentMapId: string): Array<{ id: string; title: string; groupName: string; done: boolean }> {
    const rawIds = this.getMapStoryIds(currentMapId);
    const canonicalFirst = CANONICAL_MAP_AUTO_ORDER[currentMapId] ?? [];
    const merged: string[] = [];
    const seen = new Set<string>();
    for (const id of [...canonicalFirst, ...rawIds]) {
      if (!seen.has(id) && this.index?.storyMeta[id]) {
        seen.add(id);
        merged.push(id);
      }
    }
    return merged.slice(0, 12).map((id) => ({
      id,
      title: this.getStoryTitle(id),
      groupName: this.getStoryGroupName(id),
      done: this.completedStories.has(id),
    }));
  }

  searchStories(query: string, limit = 60): Array<{ id: string; title: string; groupName: string; done: boolean }> {
    if (!this.index) return [];
    const q = query.trim().toLowerCase();
    const out: Array<{ id: string; title: string; groupName: string; done: boolean }> = [];
    for (const [id, [, title]] of Object.entries(this.index.storyMeta)) {
      const disp = this.getStoryTitle(id);
      const grp = this.getStoryGroupName(id);
      if (
        q &&
        !id.toLowerCase().includes(q) &&
        !title.toLowerCase().includes(q) &&
        !disp.toLowerCase().includes(q) &&
        !grp.toLowerCase().includes(q)
      ) {
        continue;
      }
      out.push({ id, title: disp, groupName: grp, done: this.completedStories.has(id) });
      if (out.length >= limit) break;
    }
    return out;
  }

  exportSnapshot() {
    return {
      completedStories: [...this.completedStories],
      closedStories: [...this.closedStories],
      timedOutStories: [...this.timedOutStories],
      failedStories: [...this.failedStories],
      encounterDays: [...this.encounterDays.entries()],
      pinnedIds: this.pinnedIds?.slice() ?? null,
      activeStories: [...this.activeStories.values()],
      watchedVideos: [...this.watchedVideos],
      hearsayLogs: this.hearsayLogs,
      newsLogs: this.newsLogs,
      journalLogs: this.journalLogs,
      suspendedNodes: { ...this.suspendedNodes },
      lastBattleResult: this.lastBattleResult,
    };
  }

  importSnapshot(snap?: {
    completedStories?: string[];
    closedStories?: string[];
    timedOutStories?: string[];
    failedStories?: string[];
    encounterDays?: [string,number][];
    pinnedIds?: string[] | null;
    activeStories?: ActiveStoryRecord[];
    watchedVideos?: string[];
    hearsayLogs?: Array<{ key: string; text: string; day: number }>;
    newsLogs?: Array<{ newsType: number; key: string; text: string; day: number }>;
    journalLogs?: StoryJournalEntry[];
    suspendedNodes?: Record<string, string[]>;
    lastBattleResult?: number | null;
  }): void {
    this.reset();
    if (!snap) return;
    for (const [key,day] of snap.encounterDays ?? []) this.encounterDays.set(key,day);
    if (Array.isArray(snap.pinnedIds)) this.pinnedIds = [...new Set(snap.pinnedIds)].slice(0,3);
    for (const id of snap.completedStories ?? []) this.completedStories.add(id);
    for (const id of snap.closedStories ?? []) this.closedStories.add(id);
    for (const id of snap.timedOutStories ?? []) this.timedOutStories.add(id);
    for (const id of snap.failedStories ?? []) this.failedStories.add(id);
    for (const rec of snap.activeStories ?? []) {
      const title = rec.title === rec.id ? this.getStoryTitle(rec.id) : courtTitles[rec.id] ?? rec.title;
      this.activeStories.set(rec.id, { ...rec, title, tip: rec.tip?.replace(rec.id, title) });
    }
    for (const vid of snap.watchedVideos ?? []) this.watchedVideos.add(vid);
    if (Array.isArray(snap.hearsayLogs)) this.hearsayLogs = snap.hearsayLogs;
    if (Array.isArray(snap.newsLogs)) this.newsLogs = snap.newsLogs;
    if (Array.isArray(snap.journalLogs)) this.journalLogs = snap.journalLogs;
    if (snap.suspendedNodes && typeof snap.suspendedNodes === 'object') {
      for (const [sid, nids] of Object.entries(snap.suspendedNodes)) {
        if (sid && Array.isArray(nids) && nids.length > 0) {
          this.suspendedNodes[sid] = [...new Set(nids.filter(Boolean))];
        }
      }
    }
    if (typeof snap.lastBattleResult === 'number' || snap.lastBattleResult === null) {
      this.lastBattleResult = snap.lastBattleResult;
    }
  }
}
