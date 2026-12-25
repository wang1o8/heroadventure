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

  const storyConfig = readJson(storyConfigPath);
  const configGroups = (storyConfig.__items || []).map((item) => item.$k).filter(Boolean);
  assert.equal(configGroups.length, 83, 'Expected 83 groups in StoryConfig.decoded.json');
  const storyConfigStories = new Set();
  for (const item of storyConfig.__items || []) {
    const groupId = item.$k;
    assert.ok(chapterIds.has(groupId), `StoryConfig group missing from story_chapters.json: ${groupId}`);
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
