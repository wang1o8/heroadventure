import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WEB_GAME_DIR = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(WEB_GAME_DIR, 'public');
const DATA_DIR = path.join(PUBLIC_DIR, 'data');
const SCRIPTS_DIR = path.join(WEB_GAME_DIR, 'scripts');

function readJson(filePath) {
  assert.equal(fs.existsSync(filePath), true, `Missing required file: ${filePath}`);
  const raw = fs.readFileSync(filePath, 'utf8');
  assert.ok(raw.trim().length > 0, `File is empty: ${filePath}`);
  return JSON.parse(raw);
}

function resolvePublicAsset(relPath) {
  assert.equal(typeof relPath, 'string', `Expected asset path string, got ${typeof relPath}`);
  const cleaned = relPath.trim().replace(/^\.\//, '').replace(/^\/+/, '');
  assert.ok(cleaned.length > 0, 'Asset path must not be empty');
  return path.join(PUBLIC_DIR, cleaned);
}

function extractCollection(data, preferredKeys = ['items', 'records', 'entries', 'tasks', 'data', 'list']) {
  if (Array.isArray(data)) return data;
  if (data && typeof data === 'object') {
    for (const key of preferredKeys) {
      if (Array.isArray(data[key])) return data[key];
    }
    return Object.entries(data);
  }
  return [];
}

function isNonEmptyJsonValue(data) {
  if (Array.isArray(data)) return data.length > 0;
  if (data && typeof data === 'object') return Object.keys(data).length > 0;
  return data !== null && data !== undefined && String(data).length > 0;
}

test('1. Legacy scenarios.json is removed', () => {
  const legacyPath = path.join(DATA_DIR, 'scenarios.json');
  assert.equal(fs.existsSync(legacyPath), false, 'public/data/scenarios.json must NOT exist');
});

test('2. Story chapters, 6 categories, 83 groups, >=2113 graphs, 22 headless graphs, zero SLG nodes', () => {
  const chaptersPath = path.join(DATA_DIR, 'story', 'story_chapters.json');
  const indexPath = path.join(DATA_DIR, 'story', 'story_index.json');
  const graphsDir = path.join(DATA_DIR, 'story', 'graphs');
  const storyConfigPath = path.join(SCRIPTS_DIR, 'StoryConfig.decoded.json');

  const compiledChapters = readJson(chaptersPath);
  const storyIndex = readJson(indexPath);

  const expectedCategories = [
    'main_court',
    'regions_cities',
    'sects_factions',
    'partners_pets',
    'side_dynamic',
    'dlc_routes',
  ];

  assert.ok(Array.isArray(compiledChapters.categories), 'story_chapters.categories must be an array');
  const actualCategoryIds = new Set(compiledChapters.categories.map((c) => c.id));
  for (const catId of expectedCategories) {
    assert.ok(actualCategoryIds.has(catId), `Missing MainStoryCategoryId: ${catId}`);
  }
  for (const cat of compiledChapters.categories) {
    assert.ok(typeof cat.title === 'string' && cat.title.trim().length > 0, `Category ${cat.id} missing title`);
    assert.ok(typeof cat.desc === 'string' && cat.desc.trim().length > 0, `Category ${cat.id} missing desc`);
  }

  assert.ok(Array.isArray(compiledChapters.chapters) && compiledChapters.chapters.length > 0, 'story_chapters.chapters must be non-empty');

  const chapterIds = new Set();
  const chapterStories = new Set();
  for (const ch of compiledChapters.chapters) {
    assert.ok(typeof ch.id === 'string' && ch.id.trim().length > 0, 'Chapter missing id');
    assert.ok(typeof ch.title === 'string' && ch.title.trim().length > 0, `Chapter ${ch.id} missing title`);
    assert.ok(actualCategoryIds.has(ch.category), `Chapter ${ch.id} has invalid category: ${ch.category}`);
    assert.equal(typeof ch.order, 'number', `Chapter ${ch.id} order must be a number`);
    assert.ok(Array.isArray(ch.stories) && ch.stories.length > 0, `Chapter ${ch.id} stories must be non-empty`);
    assert.equal(ch.id.toLowerCase().includes('slg'), false, `SLG chapter forbidden: ${ch.id}`);
    chapterIds.add(ch.id);
    for (const sid of ch.stories) {
      assert.ok(typeof sid === 'string' && sid.length > 0, `Invalid story ID in chapter ${ch.id}`);
      chapterStories.add(sid);
    }
  }

  const STORY_GROUP_SLUGS = {
    '主线': 'main_story',
    '小虾米立志': 'xiaoxiami_ambition',
    '燕歌行的故事': 'yan_gexing_story',
    '将军府的差事': 'general_manor_errands',
    '叶家军的故事': 'ye_family_army',
    '燕云铁军的故事': 'yanyun_iron_army',
    '康王登基syy': 'prince_kang_ascension',
    '死亡结局': 'death_endings',
    '无名小村的故事': 'nameless_village',
    '破庙的故事': 'ruined_temple',
    '迷踪林的故事': 'lost_woods',
    '十字坡的故事': 'shizi_slope',
    '琳琅馆的故事': 'linlang_pavilion',
    '无名山洞的故事': 'nameless_cave',
    '野狼谷的故事': 'wild_wolf_valley',
    '论道峰的故事': 'lundao_peak',
    '飞瀑峰的故事': 'waterfall_peak',
    '大王寨的故事': 'great_king_stockade',
    '废弃院落的故事': 'abandoned_courtyard',
    '月老祠的故事': 'yuelao_shrine',
    '楚襄城的故事': 'chuxiang_city',
    '大梁城的故事': 'daliang_city',
    '夜摩坊的故事': 'yemo_market',
    '霖安城的故事': 'linan_city',
    '浮屠寺的故事': 'futu_temple',
    '东南地区': 'southeast_region',
    '炎城的故事': 'yan_city',
    '西域之行': 'western_regions',
    '长安客栈的故事': 'changan_inn',
    '火蟾洞的故事': 'fire_toad_cave',
    '燕云地区': 'yanyun_region',
    '行辕大营的故事': 'headquarters_camp',
    '释法寺的故事': 'shifa_temple',
    '儒圣馆的故事': 'rusheng_academy',
    '道玄宗的故事': 'daoxuan_sect',
    '琅琊剑阁事件': 'langya_sword_pavilion',
    '青风寨的故事': 'qingfeng_stockade',
    '神捕门事件': 'shenbu_bureau',
    '九江水寨事件': 'jiujiang_water_fort',
    '燕子窝事件': 'yanzi_nest',
    '万兽山庄的故事': 'ten_thousand_beasts_manor',
    '妙音坊的故事': 'miaoyin_pavilion',
    '九黎部落的故事': 'jiuli_tribe',
    '圣火宗的故事': 'sacred_fire_sect',
    '摸金门事件': 'mojin_sect',
    '冷皮帮的故事': 'lengpi_gang',
    '5门派切磋新事件syy': 'five_sects_sparring',
    '灭门自动退门事件syy': 'sect_extinction_leave',
    '伙伴的故事': 'partner_stories',
    '宠物': 'pet_stories',
    '楚襄城悬赏': 'bounty_chuxiang',
    '大梁城悬赏': 'bounty_daliang',
    '霖安城悬赏': 'bounty_linan',
    '悬赏-缉拿要犯类型任务syy': 'bounty_wanted_fugitives',
    '节日庆典': 'festivals',
    '藏宝图': 'treasure_maps',
    '骰子事件1syy': 'dice_events_1',
    '骰子事件2syy': 'dice_events_2',
    '老魔头系列事件syy': 'old_demon_series',
    '大地图事件': 'overworld_events',
    '状态事件': 'status_events',
    '客栈事件syy': 'inn_events',
    '江湖事件syy': 'jianghu_encounters',
    '马车通知事件syy': 'carriage_notices',
    '全局状态检测事件syy': 'global_state_checks',
    '成就事件syy': 'achievement_events',
    '工作室事件': 'studio_events',
    '临时补救事件': 'quest_recovery_events',
    '新增无记录任务syy': 'unlogged_quests',
    '临时事件syy': 'sect_adjustment_events',
    '善后补漏事件syy': 'epilogue_cleanup_events',
    '无记录无关紧要的事件syy': 'minor_fame_events',
    '2023年11月3日事件syy': 'patch_2023_11_03',
    '2023年11月22日事件syy': 'patch_2023_11_22',
    '2023年12月12日事件syy': 'patch_2023_12_12',
    '2024年1月22日事件syy': 'patch_2024_01_22',
    '2024年1月25日18:49:02新增': 'patch_2024_01_25',
    '2024年4月11日12:15:18新增补丁事件': 'patch_2024_04_11',
    'DLC九流门': 'dlc_jiuliu_sect',
    'DLC纪茯苓': 'dlc_ji_fuling',
    'DLC蓬莱岛': 'dlc_penglai_island',
    'DLC论剑大会': 'dlc_sword_tournament',
    'DLC5清风遗痕': 'dlc5_qingfeng_legacy',
  };

  const storyConfig = readJson(storyConfigPath);
  const configGroups = (storyConfig.__items || []).map((item) => item.$k).filter(Boolean);
  assert.equal(configGroups.length, 83, 'Expected 83 groups in StoryConfig.decoded.json');
  const storyConfigStories = new Set();
  for (const item of storyConfig.__items || []) {
    const groupId = item.$k;
    const slugId = STORY_GROUP_SLUGS[groupId] ?? groupId;
    assert.ok(
      chapterIds.has(slugId) || chapterIds.has(groupId),
      `StoryConfig group missing from story_chapters.json: ${groupId} (slug ${slugId})`
    );
    const rawIds = String(item.$v?.StoryID || '');
    for (const sid of rawIds.split(',').map((s) => s.trim()).filter(Boolean)) {
      storyConfigStories.add(sid);
      assert.ok(chapterStories.has(sid), `StoryConfig story "${sid}" (group ${groupId}) missing from story_chapters.json`);
    }
  }

  assert.ok(storyIndex.storyMeta && typeof storyIndex.storyMeta === 'object', 'story_index.storyMeta missing');
  assert.ok(
    Number(storyIndex.totalMasterStories) >= 2113,
    `Expected totalMasterStories >= 2113, got ${storyIndex.totalMasterStories}`
  );

  assert.equal(fs.existsSync(graphsDir), true, 'public/data/story/graphs directory missing');
  const shardFiles = fs.readdirSync(graphsDir).filter((f) => /^g\d+\.json$/i.test(f)).sort();
  assert.ok(shardFiles.length >= 32, `Expected >= 32 graph shards, found ${shardFiles.length}`);

  const allGraphs = new Map();
  const shardByIndex = new Map();
  for (const file of shardFiles) {
    const match = file.match(/^g(\d+)\.json$/i);
    const shardIdx = Number(match[1]);
    const shardData = readJson(path.join(graphsDir, file));
    shardByIndex.set(shardIdx, shardData);
    for (const [gid, graph] of Object.entries(shardData)) {
      allGraphs.set(gid, graph);
    }
  }

  assert.ok(allGraphs.size >= 2113, `Expected >= 2113 compiled non-empty graphs across shards, found ${allGraphs.size}`);

  for (const [gid, graph] of allGraphs.entries()) {
    assert.ok(graph && typeof graph === 'object', `Invalid graph object for ${gid}`);
    assert.ok(graph.nodes && typeof graph.nodes === 'object', `Graph ${gid} missing nodes`);
    assert.ok(graph.start && graph.nodes[graph.start], `Graph ${gid} start node "${graph.start}" missing from nodes`);
    for (const [nid, node] of Object.entries(graph.nodes)) {
      const nodeType = String(node?.t ?? '');
      assert.equal(
        nodeType.toLowerCase().includes('slg'),
        false,
        `Forbidden SLG node found in graph ${gid} node ${nid}: ${nodeType}`
      );
    }
  }

  for (const sid of new Set([...chapterStories, ...storyConfigStories])) {
    const meta = storyIndex.storyMeta[sid];
    assert.ok(Array.isArray(meta) && meta.length >= 2, `Story "${sid}" missing in story_index.storyMeta`);
    const shardIdx = Number(meta[0]);
    const shard = shardByIndex.get(shardIdx);
    assert.ok(shard && shard[sid], `Story "${sid}" missing from graphs/g${String(shardIdx).padStart(2, '0')}.json`);
  }

  const headlessIds = [
    'R10019-1',
    'R10020-1',
    'R10029-1',
    'R10030-1',
    'R10049-Dead',
    'R10054-3',
    'R40685-1',
    'M20200-11-1',
    'B1000-21',
    'B1000-23',
    'Defend-2020-7A',
    'Defend-2020-7B',
    'Defend-2020-7C',
    'R10134-Dead',
    'M2348-14',
    'CR000',
    'R10064-3-path',
    'School-2010-4_patch',
    'Spe-2040-1_break',
    'MCTZ001',
    'MCTZ002',
    'MCTZ003',
  ];

  for (const hid of headlessIds) {
    const g = allGraphs.get(hid);
    assert.ok(g, `Missing headless StoryConfig graph: ${hid}`);
    assert.equal(g.headless, true, `Headless graph ${hid} must have headless: true`);
    const hasInteractiveNode = Object.values(g.nodes).some((n) => n.t === 'scen' || n.t === 'choice');
    assert.equal(hasInteractiveNode, false, `Headless graph ${hid} must not contain scen/choice nodes`);
  }
});

test('3. dlc_manifest.json includes dlc1..dlc5 (dlc5 Thanh Phong Di Ngan) and banner files exist', () => {
  const manifest = readJson(path.join(DATA_DIR, 'dlc_manifest.json'));
  assert.ok(Array.isArray(manifest.dlcs), 'dlc_manifest.dlcs must be an array');

  const byId = new Map(manifest.dlcs.map((d) => [d.id, d]));
  for (const id of ['dlc1', 'dlc2', 'dlc3', 'dlc4', 'dlc5']) {
    assert.ok(byId.has(id), `dlc_manifest.json missing ${id}`);
  }

  const dlc5 = byId.get('dlc5');
  assert.ok(
    typeof dlc5.name === 'string' && dlc5.name.includes('Thanh Phong Di Ngân'),
    `dlc5 name must include "Thanh Phong Di Ngân", got "${dlc5.name}"`
  );

  for (const dlc of manifest.dlcs) {
    assert.ok(Array.isArray(dlc.banners) && dlc.banners.length > 0, `DLC ${dlc.id} missing banners`);
    for (const banner of dlc.banners) {
      const diskPath = resolvePublicAsset(banner);
      assert.equal(fs.existsSync(diskPath), true, `Missing DLC banner on disk for ${dlc.id}: ${diskPath}`);
    }
  }
});

test('4. overworld_regions.json has mapId "600" (Thông Thiên Tháp) with playable: true', () => {
  const regions = readJson(path.join(DATA_DIR, 'overworld_regions.json'));
  assert.ok(Array.isArray(regions) && regions.length > 0, 'overworld_regions.json must be a non-empty array');

  let pagodaLoc = null;
  for (const region of regions) {
    for (const loc of region.locations || []) {
      if (String(loc.mapId) === '600') {
        pagodaLoc = loc;
        break;
      }
    }
    if (pagodaLoc) break;
  }

  assert.ok(pagodaLoc, 'mapId "600" not found in overworld_regions.json');
  assert.equal(pagodaLoc.playable, true, 'mapId "600" must have playable: true');
  assert.ok(
    typeof pagodaLoc.name === 'string' && pagodaLoc.name.includes('Thông Thiên Tháp'),
    `mapId "600" name must include "Thông Thiên Tháp", got "${pagodaLoc.name}"`
  );
});

test('5. endings_full.json has 48 valid entries and CG files exist under public/assets/endings/', () => {
  const endings = readJson(path.join(DATA_DIR, 'endings_full.json'));
  assert.ok(Array.isArray(endings), 'endings_full.json must be an array');
  assert.equal(endings.length, 48, `Expected 48 endings, got ${endings.length}`);

  for (const e of endings) {
    assert.ok(typeof e.id === 'string' && e.id.trim().length > 0, 'Ending missing id');
    assert.ok(typeof e.title === 'string' && e.title.trim().length > 0, `Ending ${e.id} has empty/null title`);
    assert.ok(typeof e.desc === 'string' && e.desc.trim().length > 0, `Ending ${e.id} has empty/null desc`);
    assert.ok(typeof e.image === 'string' && e.image.trim().length > 0, `Ending ${e.id} has empty/null image`);

    const diskPath = resolvePublicAsset(e.image);
    assert.equal(fs.existsSync(diskPath), true, `Missing ending CG file for ${e.id}: ${diskPath}`);
    const normalizedImg = e.image.replace(/^\.\//, '').replace(/^\/+/, '');
    assert.ok(
      normalizedImg.startsWith('assets/endings/'),
      `Ending ${e.id} image should reside under assets/endings/, got ${e.image}`
    );
  }
});

test('6. kungfu_full.json has 614 entries enriched with combat fields', () => {
  const kungfu = readJson(path.join(DATA_DIR, 'kungfu_full.json'));
  assert.ok(Array.isArray(kungfu), 'kungfu_full.json must be an array');
  assert.equal(kungfu.length, 614, `Expected 614 kungfu entries, got ${kungfu.length}`);

  for (const kf of kungfu) {
    assert.ok(typeof kf.id === 'string' && kf.id.length > 0, 'Kungfu entry missing id');
    assert.ok(typeof kf.name === 'string' && kf.name.trim().length > 0, `Kungfu ${kf.id} missing name`);
    assert.equal(typeof kf.mpCost, 'number', `Kungfu ${kf.id} missing numeric mpCost`);
    assert.equal(typeof kf.cooldown, 'number', `Kungfu ${kf.id} missing numeric cooldown`);
    assert.equal(typeof kf.range, 'number', `Kungfu ${kf.id} missing numeric range`);
    assert.ok(typeof kf.aoeShape === 'string' && kf.aoeShape.trim().length > 0, `Kungfu ${kf.id} missing aoeShape`);
  }
});

test('7. items_full.json (2228), npcs_full.json (8342), bounties_full.json (172 non-stubbed)', () => {
  const itemsRaw = readJson(path.join(DATA_DIR, 'items_full.json'));
  const items = extractCollection(itemsRaw, ['items', 'records', 'entries']);
  assert.equal(items.length, 2228, `Expected 2228 items in items_full.json, got ${items.length}`);

  const npcsRaw = readJson(path.join(DATA_DIR, 'npcs_full.json'));
  const npcs = extractCollection(npcsRaw, ['npcs', 'characters', 'records', 'entries']);
  assert.equal(npcs.length, 8342, `Expected 8342 entries in npcs_full.json, got ${npcs.length}`);

  const bountiesRaw = readJson(path.join(DATA_DIR, 'bounties_full.json'));
  const bounties = extractCollection(bountiesRaw, ['tasks', 'bounties', 'baseTasks', 'items']);
  assert.equal(bounties.length, 172, `Expected 172 tasks in bounties_full.json, got ${bounties.length}`);

  for (const rawTask of bounties) {
    const task = Array.isArray(rawTask) ? rawTask[1] : rawTask;
    assert.ok(task && typeof task === 'object', 'Invalid bounty task entry');
    assert.notEqual(
      task.encounterId,
      'sword_master_duel',
      `Bounty task ${task.id ?? task.uid} must not be stubbed to 'sword_master_duel'`
    );
  }
});

test('8. combat config JSONs exist with expected counts', () => {
  const expectedCounts = [
    { file: 'battlefields.json', count: 2254, keys: ['battlefields', 'records', 'entries', 'items'] },
    { file: 'auras.json', count: 69, keys: ['auras', 'records', 'entries', 'items'] },
    { file: 'sworn_combos.json', count: 28, keys: ['swornCombos', 'combos', 'records', 'entries', 'items'] },
  ];

  for (const { file, count, keys } of expectedCounts) {
    const data = readJson(path.join(DATA_DIR, 'combat', file));
    const list = extractCollection(data, keys);
    assert.equal(list.length, count, `Expected ${count} entries in combat/${file}, got ${list.length}`);
  }

  const buffs = readJson(path.join(DATA_DIR, 'combat', 'buffs.json'));
  assert.equal(isNonEmptyJsonValue(buffs), true, 'combat/buffs.json must be non-empty valid JSON');
});

test('9. public/data/systems/* JSONs are valid & non-empty and tutorial sprites exist', () => {
  const systemFiles = [
    'auctions.json',
    'sicbo.json',
    'riddles.json',
    'mining.json',
    'pagoda.json',
    'factions_rich.json',
    'news.json',
    'flocks.json',
    'competitions.json',
    'custom_diff.json',
    'fief_extended.json',
    'tailor_and_forge.json',
    'tutorial.json',
  ];

  for (const file of systemFiles) {
    const data = readJson(path.join(DATA_DIR, 'systems', file));
    assert.equal(isNonEmptyJsonValue(data), true, `systems/${file} must be non-empty valid JSON`);
  }

  const tutorialDir = path.join(PUBLIC_DIR, 'assets', 'ui', 'tutorial');
  assert.equal(fs.existsSync(tutorialDir), true, 'public/assets/ui/tutorial/ directory missing');
  const pngs = fs.readdirSync(tutorialDir).filter((f) => f.toLowerCase().endsWith('.png'));
  assert.ok(pngs.length >= 55, `Expected >= 55 tutorial PNGs in public/assets/ui/tutorial/, found ${pngs.length}`);

  const tutorialData = readJson(path.join(DATA_DIR, 'systems', 'tutorial.json'));
  const tutEntries = extractCollection(tutorialData, ['tutorials', 'items', 'entries', 'steps']);
  for (const rawEntry of tutEntries) {
    const entry = Array.isArray(rawEntry) ? rawEntry[1] : rawEntry;
    if (!entry || typeof entry !== 'object') continue;
    for (const imgField of ['image', 'sprite', 'icon', 'img']) {
      if (typeof entry[imgField] === 'string' && entry[imgField].trim()) {
        const diskPath = resolvePublicAsset(entry[imgField]);
        assert.equal(fs.existsSync(diskPath), true, `Missing tutorial image on disk: ${diskPath}`);
      }
    }
    if (Array.isArray(entry.images)) {
      for (const img of entry.images) {
        if (typeof img === 'string' && img.trim()) {
          const diskPath = resolvePublicAsset(img);
          assert.equal(fs.existsSync(diskPath), true, `Missing tutorial image on disk: ${diskPath}`);
        }
      }
    }
  }
});

function walkFiles(dir, predicate, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, predicate, out);
    else if (predicate(full)) out.push(full);
  }
  return out;
}

test('10. Vietnamese tutorial PNGs (55) + combat (7), HUD (13), and minigame (13) PNGs exist', () => {
  const tutDir = path.join(PUBLIC_DIR, 'assets', 'ui', 'tutorial');
  const tutPngs = fs.readdirSync(tutDir).filter((f) => f.toLowerCase().endsWith('.png'));
  assert.equal(tutPngs.length, 55, `Expected 55 tutorial PNGs, found ${tutPngs.length}`);

  const texDir = path.resolve(WEB_GAME_DIR, '..', 'Texture2D');
  if (fs.existsSync(texDir)) {
    for (const name of tutPngs) {
      const viSrc = path.join(texDir, name.replace(/\.png$/i, '_vi.png'));
      assert.equal(fs.existsSync(viSrc), true, `Missing *_vi.png reference in Texture2D: ${viSrc}`);
      const actualBuf = fs.readFileSync(path.join(tutDir, name));
      const viBuf = fs.readFileSync(viSrc);
      assert.equal(
        Buffer.compare(actualBuf, viBuf),
        0,
        `Tutorial PNG ${name} is not the Vietnamese *_vi.png variant!`
      );
    }
  }

  const requiredAssets = {
    combat: ['tile_gray', 'tile_green', 'tile_light', 'tile_red', 'tile_tint', 'tile_yellow', 'AccuAtkBar'],
    hud: ['icon_yincang', 'Battle_StealthOff', 'Battle_StealthOn', 'Meditation_Off', 'Meditation_On', 'Battle_SwitchBattle', 'Button_RecallPet', 'Attack', 'InstantKillBg', 'chatan', 'chatan1', 'menu1', 'menu10'],
    minigames: ['fishing', 'buchongwang', 'miningbg', 'miningToolBg', 'miningprogress', 'miningprogressbg', 'caiyao_1', 'UnlockGood', 'UnlockBad', 'unlock2', 'StealthA', 'StealthC', 'StealthN'],
  };
  for (const [sub, names] of Object.entries(requiredAssets)) {
    for (const name of names) {
      const p = path.join(PUBLIC_DIR, 'assets', 'ui', sub, `${name}.png`);
      assert.equal(fs.existsSync(p), true, `Missing required UI asset: ${p}`);
    }
  }
});

test('11. Zero CJK characters and zero raw story keys in all runtime public/data/** JSONs', () => {
  const cjkRe = /[\u4e00-\u9fff]/;
  const jsonFiles = walkFiles(DATA_DIR, (f) => f.toLowerCase().endsWith('.json'));
  const offenders = [];

  for (const file of jsonFiles) {
    const rel = path.relative(DATA_DIR, file).replace(/\\/g, '/');
    if (rel.startsWith('i18n/chinese') || rel.startsWith('decoded/')) continue;
    const txt = fs.readFileSync(file, 'utf8');
    const m = txt.match(cjkRe);
    if (m) {
      offenders.push(`${rel} (e.g. "${m[0]}")`);
    }
  }
  assert.equal(offenders.length, 0, `CJK characters found in runtime JSONs: ${offenders.slice(0, 10).join(', ')}`);

  // Verify zero raw internal story choice/talk keys (both with and without '_' before 'option')
  const rawChoiceKeyRe = /^(?:Role\d+-\d+option|M\d+-\d+_option|[A-Za-z0-9-]+_(?:op|option))|[A-Za-z0-9-]+option\d+(?:_\d+)?$/;
  const rawTalkKeyRe = /^[A-Za-z0-9-]+(?:_[A-Za-z0-9-]+)+$/;
  const rawChoiceHits = [];
  for (const gf of walkFiles(path.join(DATA_DIR, 'story', 'graphs'), (f) => /^g\d+\.json$/i.test(path.basename(f)))) {
    const gdata = readJson(gf);
    for (const [gid, g] of Object.entries(gdata)) {
      for (const [nid, n] of Object.entries(g.nodes || {})) {
        if (n.t === 'choice' && typeof n.l === 'string' && rawChoiceKeyRe.test(n.l)) {
          rawChoiceHits.push(`${gid}/${nid}: ${n.l}`);
        }
        for (const ch of n.ch || []) {
          if (typeof ch.l === 'string' && rawChoiceKeyRe.test(ch.l)) {
            rawChoiceHits.push(`${gid}/${nid}: ${ch.l}`);
          }
        }
      }
    }
  }
  assert.equal(rawChoiceHits.length, 0, `Raw choice keys leaked: ${rawChoiceHits.slice(0, 10).join(', ')}`);

  const rawTalkHits = [];
  for (const df of walkFiles(path.join(DATA_DIR, 'story', 'dialogs'), (f) => /^b\d+\.json$/i.test(path.basename(f)))) {
    const ddata = readJson(df);
    for (const [sid, sobj] of Object.entries(ddata)) {
      for (const st of sobj.s || []) {
        if (st.t === 'talk' && typeof st.m === 'string' && !st.m.includes(' ') && rawTalkKeyRe.test(st.m)) {
          rawTalkHits.push(`${sid}: ${st.m}`);
        }
      }
    }
  }
  assert.equal(rawTalkHits.length, 0, `Raw talk keys leaked: ${rawTalkHits.slice(0, 10).join(', ')}`);
});

test('12. Zero CJK characters across src/**/*.{ts,tsx,css} and index.html', () => {
  const cjkRe = /[\u4e00-\u9fff]/;
  const srcFiles = [
    path.join(WEB_GAME_DIR, 'index.html'),
    ...walkFiles(path.join(WEB_GAME_DIR, 'src'), (f) => /\.(ts|tsx|css)$/i.test(f)),
  ];
  const offenders = [];
  for (const file of srcFiles) {
    if (!fs.existsSync(file)) continue;
    const rel = path.relative(WEB_GAME_DIR, file).replace(/\\/g, '/');
    const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
    lines.forEach((line, idx) => {
      if (cjkRe.test(line)) {
        offenders.push(`${rel}:${idx + 1}`);
      }
    });
  }
  assert.equal(
    offenders.length,
    0,
    `CJK characters found in src/ or index.html (${offenders.length} lines): ${offenders.slice(0, 15).join(', ')}`
  );
});

test('13. Story multi-branch reachability, zero broken pointers/scens/battlefields, aligned flags/props, and pagoda buffLoc keys', () => {
  const graphs = new Map();
  for (const gf of walkFiles(path.join(DATA_DIR, 'story', 'graphs'), (f) => /^g\d+\.json$/i.test(path.basename(f)))) {
    const gdata = readJson(gf);
    for (const [gid, g] of Object.entries(gdata)) graphs.set(gid, g);
  }
  const dialogs = new Set();
  for (const df of walkFiles(path.join(DATA_DIR, 'story', 'dialogs'), (f) => /^b\d+\.json$/i.test(path.basename(f)))) {
    const ddata = readJson(df);
    for (const sid of Object.keys(ddata)) dialogs.add(sid);
  }
  const battlefields = readJson(path.join(DATA_DIR, 'combat', 'battlefields.json'));

  const SINGLE_PTRS = [
    'nx', 'go', 'timeout', 'win', 'lose', 'escape', 'winHidden', 'loseHidden',
    'win1', 'win2', 'prize', 'cost', 'cancel', 'uiOut', 'break', 'compereDead',
    'stealed', 'player', 'banker',
  ];
  const LIST_PTRS = [
    'nexts', 'goNexts', 'timeoutNexts', 'winNexts', 'loseNexts', 'escapeNexts',
    'winHiddenNexts', 'loseHiddenNexts', 'prizeNexts', 'costNexts', 'cancelNexts',
    'uiOutNexts', 'breakNexts', 'compereDeadNexts', 'stealedNexts',
    'playerNexts', 'bankerNexts',
  ];

  function reachableNonInlinedNodes(g) {
    const nodes = g.nodes || {};
    const seeds = Array.isArray(g.playEntries) && g.playEntries.length > 0 ? g.playEntries : [g.start];
    const vis = new Set();
    const queue = [...seeds];
    while (queue.length > 0) {
      const cur = queue.shift();
      if (!cur || vis.has(cur) || !nodes[cur]) continue;
      vis.add(cur);
      const nd = nodes[cur];
      const nextIds = [];
      for (const f of SINGLE_PTRS) if (nd[f]) nextIds.push(nd[f]);
      for (const lf of LIST_PTRS) if (Array.isArray(nd[lf])) nextIds.push(...nd[lf]);
      for (const cl of ['condWins', 'condLoses']) {
        if (Array.isArray(nd[cl])) nextIds.push(...nd[cl].filter(Boolean));
      }
      for (const cl of ['condWinNexts', 'condLoseNexts']) {
        if (Array.isArray(nd[cl])) {
          for (const sub of nd[cl]) if (Array.isArray(sub)) nextIds.push(...sub);
        }
      }
      for (const ch of nd.ch || []) {
        if (ch.to) nextIds.push(ch.to);
        if (Array.isArray(ch.nexts)) nextIds.push(...ch.nexts);
      }
      for (const rb of nd.rand || []) {
        if (rb.to) nextIds.push(rb.to);
        if (Array.isArray(rb.nexts)) nextIds.push(...rb.nexts);
      }
      for (const tid of nextIds) {
        if (nodes[tid] && !vis.has(tid)) queue.push(tid);
      }
    }
    return vis;
  }

  // 1) Zero broken node pointers, zero missing scen.k, zero missing predefined battleIds, zero un-normalized props
  const brokenPtrs = [];
  const missingScens = [];
  const missingBfs = [];
  const badProps = [];
  const BAD_PROPS = new Set(['Đỡ Tiền HP', 'Đẳng cấp', 'Thanh danh cấp bậc', 'Nhạc khí', 'Đội ngũ Thể lực', 'Đội ngũ Tâm tình']);

  const checkConds = (gid, where, conds) => {
    for (const c of conds || []) {
      if (c.prop && (BAD_PROPS.has(c.prop) || c.prop.startsWith('Kỹ Năng_') || c.prop.startsWith('Năng lực kinh nghiệm_'))) {
        badProps.push(`${gid}/${where}: prop=${c.prop}`);
      }
      if (c.tag && /^Role1-1\s+(?:Miếu|Trói|Cứu)/.test(c.tag)) {
        badProps.push(`${gid}/${where}: splitFlag=${c.tag}`);
      }
    }
  };

  for (const [gid, g] of graphs.entries()) {
    const nodes = g.nodes || {};
    checkConds(gid, 'openConds', g.openConds);
    checkConds(gid, 'playConds', g.playConds);
    checkConds(gid, 'exitConds', g.exitConds);

    for (const [nid, n] of Object.entries(nodes)) {
      if (n.t === 'scen' && n.k && !dialogs.has(n.k)) missingScens.push(`${gid}/${nid}: ${n.k}`);
      if (n.t === 'fight' && n.mode === 'predefined' && n.b && !battlefields[n.b]) missingBfs.push(`${gid}/${nid}: ${n.b}`);
      for (const f of SINGLE_PTRS) if (n[f] && !nodes[n[f]]) brokenPtrs.push(`${gid}/${nid}.${f}->${n[f]}`);
      for (const lf of LIST_PTRS) {
        for (const t of n[lf] || []) if (t && !nodes[t]) brokenPtrs.push(`${gid}/${nid}.${lf}->${t}`);
      }
      for (const ch of n.ch || []) {
        if (ch.to && !nodes[ch.to]) brokenPtrs.push(`${gid}/${nid}.ch->${ch.to}`);
        checkConds(gid, `${nid}.ch`, ch.conds);
      }
      for (const rb of n.rand || []) {
        if (rb.to && !nodes[rb.to]) brokenPtrs.push(`${gid}/${nid}.rand->${rb.to}`);
        checkConds(gid, `${nid}.rand`, rb.conds);
      }
      checkConds(gid, nid, n.conds);
      if ((n.t === 'prop' || n.t === 'team_prop' || n.t === 'faction_npc_prop') && n.k) {
        if (BAD_PROPS.has(n.k) || n.k.startsWith('Kỹ Năng_') || n.k.startsWith('Năng lực kinh nghiệm_')) {
          badProps.push(`${gid}/${nid}.k=${n.k}`);
        }
      }
    }
  }

  assert.equal(brokenPtrs.length, 0, `Broken node pointers: ${brokenPtrs.slice(0, 10).join(', ')}`);
  assert.equal(missingScens.length, 0, `Missing dialog keys: ${missingScens.slice(0, 10).join(', ')}`);
  assert.equal(missingBfs.length, 0, `Missing predefined battlefields: ${missingBfs.slice(0, 10).join(', ')}`);
  assert.equal(badProps.length, 0, `Un-normalized props or split Role1-1 flags: ${badProps.slice(0, 10).join(', ')}`);

  // 2) Role1-1..Role1-6 multi-branch reachability & canonical Role1-1* flags across openConds/playConds/exitConds
  const r11 = graphs.get('Role1-1');
  const r11Vis = reachableNonInlinedNodes(r11);
  assert.equal(r11Vis.has('n14'), true, 'Role1-1 Hoa Thanh Thanh branch (n14) must be reachable from n6');
  const r11NonChoiceOrphans = Object.entries(r11.nodes).filter(([id, n]) => !r11Vis.has(id) && n.t !== 'choice');
  assert.ok(r11NonChoiceOrphans.length <= 3, `Role1-1 has unexpected non-choice orphans: ${r11NonChoiceOrphans.map(([id]) => id)}`);

  for (const gid of ['Role1-2', 'Role1-2-3', 'Role1-2-4', 'Role1-3', 'Role1-4', 'Role1-6']) {
    const g = graphs.get(gid);
    const vis = reachableNonInlinedNodes(g);
    const nonChoiceOrphans = Object.entries(g.nodes).filter(([id, n]) => !vis.has(id) && n.t !== 'choice');
    assert.equal(nonChoiceOrphans.length, 0, `${gid} has orphaned nodes: ${nonChoiceOrphans.map(([id]) => id).join(', ')}`);
  }

  const r16 = graphs.get('Role1-6');
  assert.ok(Array.isArray(r16.playEntries) && r16.playEntries.length >= 2, 'Role1-6 must have >= 2 playEntries');
  const r16Vis = reachableNonInlinedNodes(r16);
  const r16_1Reachable = [...r16Vis].some((nid) => r16.nodes[nid]?.k === 'Role1-6_1');
  assert.equal(r16_1Reachable, true, 'Role1-6_1 must be reachable via Role1-6.playEntries');

  // Verify canonical Role1-1* flag alignment across Role1-2..Role1-3-2
  assert.ok(graphs.get('Role1-2').openConds.some((c) => c.tag === 'Role1-1_temple_heal'), 'Role1-2 openConds must use Role1-1_temple_heal');
  assert.ok(graphs.get('Role1-2-3').openConds.some((c) => c.tag === 'Role1-1_kidnap_luo'), 'Role1-2-3 openConds must use Role1-1_kidnap_luo');
  assert.ok(graphs.get('Role1-2-4').openConds.some((c) => c.tag === 'Role1-1_kidnap_yanzi'), 'Role1-2-4 openConds must use Role1-1_kidnap_yanzi');
  assert.ok(graphs.get('Role1-3-1').openConds.some((c) => c.tag === 'Role1-1_save_yanzi'), 'Role1-3-1 openConds must use Role1-1_save_yanzi');
  assert.ok(graphs.get('Role1-3-2').openConds.some((c) => c.tag === 'Role1-1_save_luo'), 'Role1-3-2 openConds must use Role1-1_save_luo');

  // Verify School-2040-1, M20209-1, M1000-28, MCTZ001 multi-branch completeness
  const s2040 = graphs.get('School-2040-1');
  assert.ok(Object.values(s2040.nodes).some((n) => n.t === 'flag' && Array.isArray(n.nexts) && n.nexts.length === 3), 'School-2040-1 WriteStringNode must have 3 nexts');
  const m20209 = graphs.get('M20209-1');
  assert.ok(Object.values(m20209.nodes).some((n) => n.t === 'tutorial' && Array.isArray(n.nexts) && n.nexts.length === 2), 'M20209-1 TutorialNode must have 2 nexts');
  assert.ok((graphs.get('M1000-28').playEntries || []).length >= 9, 'M1000-28 must have 9 playEntries');
  assert.ok((graphs.get('MCTZ001').playEntries || []).length >= 6, 'MCTZ001 must have 6 playEntries');

  // 3) pagoda.json buffLoc keys match PagodaManager.buffIdToCard()
  const pagoda = readJson(path.join(DATA_DIR, 'systems', 'pagoda.json'));
  assert.ok(pagoda.buffLoc && typeof pagoda.buffLoc === 'object', 'pagoda.json missing buffLoc');
  for (const bid of pagoda.playerBuffsSelf || []) {
    const key = `pagoda_self_${bid % 1000}`;
    assert.ok(typeof pagoda.buffLoc[key] === 'string' && pagoda.buffLoc[key].length > 0, `pagoda.json buffLoc missing ${key}`);
  }
  for (const bid of pagoda.playerBuffsEnemy || []) {
    const key = `pagoda_enemy_${bid % 1000}`;
    assert.ok(typeof pagoda.buffLoc[key] === 'string' && pagoda.buffLoc[key].length > 0, `pagoda.json buffLoc missing ${key}`);
  }
});
