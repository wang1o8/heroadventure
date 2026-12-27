import { useEffect, useMemo, useState } from 'react';
import { RARITY_NAMES } from '../core/kungfuSystem';
import type { RawFullItem } from '../core/playerState';
import { getPortraitUrl } from '../core/portraitResolver';
import type { NpcFullRecord } from '../world/npcCalendar';
import {
  evaluateAchievement,
  getAchievementProgress,
  getAchievementPropertyValues,
  syncUnlockedAchievements,
  type AchievementSnapshot,
} from '../systems/achievementTracker';
import { APPEARANCES, loadUnlockedAchievements } from './CharacterCreate';
import { loadSavedUnlockedEndings } from './GameEndingModal';
import type { GameShellBridge } from './GameShell';

type Page = 'appearance' | 'achievements' | 'handbook';

export interface Achievement {
  id: number;
  name: string;
  tip: string;
  secret: boolean;
  points: number;
  params: string[];
  type: number;
}

export interface HandbookItem {
  id: number;
  name: string;
  image: string | null;
  price: number;
  desc: string;
  rarity?: number;
  category?: string;
}

export interface Handbook {
  achievements: Achievement[];
  items: HandbookItem[];
}

const TITLES: Record<Page, string> = {
  appearance: 'Dịch Dung & Thú Cưng',
  achievements: 'Thành Tựu Giang Hồ',
  handbook: 'Thiên Hạ Đồ Giám',
};

let cachedFullNpcs: NpcFullRecord[] | null = null;
let cachedFullItems: RawFullItem[] | null = null;

function fold(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/đ/g, 'd');
}

export function ArchiveModal({ page, bridge, close }: { page: Page; bridge: GameShellBridge; close: () => void }) {
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const [section, setSection] = useState<'Vật phẩm' | 'Nhân vật' | 'Võ học' | 'Bản đồ' | 'Kết cục'>('Vật phẩm');
  const [achFilter, setAchFilter] = useState<'all' | 'done' | 'todo' | 'secret'>('all');
  const [itemCatFilter, setItemCatFilter] = useState<string>('all');
  const [npcFilter, setNpcFilter] = useState<'all' | 'team' | 'boss' | 'pet'>('all');
  const [kfFilter, setKfFilter] = useState<'all' | 'external' | 'internal' | 'ultimate'>('all');
  const [rarityFilter, setRarityFilter] = useState<number>(-1);
  const [appSub, setAppSub] = useState<'look' | 'pets'>('look');
  const [look, setLook] = useState(bridge.getLook());

  const [fullNpcs, setFullNpcs] = useState<NpcFullRecord[]>(() => {
    const fromCal = bridge.calendar.getAllNpcRecords?.() ?? [];
    return fromCal.length > 0 ? fromCal : (cachedFullNpcs ?? []);
  });
  const [fullItems, setFullItems] = useState<RawFullItem[]>(() => cachedFullItems ?? []);

  useEffect(() => {
    if (page !== 'handbook') return;
    let alive = true;
    if (fullNpcs.length === 0) {
      void fetch('./data/npcs_full.json')
        .then((r) => (r.ok ? r.json() : []))
        .then((list: NpcFullRecord[]) => {
          if (!alive || !Array.isArray(list)) return;
          cachedFullNpcs = list;
          setFullNpcs(list);
          bridge.calendar.registerFullNpcs?.(list);
        })
        .catch(() => {});
    }
    if (fullItems.length === 0) {
      void fetch('./data/items_full.json')
        .then((r) => (r.ok ? r.json() : []))
        .then((list: RawFullItem[]) => {
          if (!alive || !Array.isArray(list)) return;
          cachedFullItems = list;
          setFullItems(list);
        })
        .catch(() => {});
    }
    return () => {
      alive = false;
    };
  }, [page, fullNpcs.length, fullItems.length, bridge.calendar]);

  const attr = bridge.heroProfile.attrs;
  const wm = bridge.heroProfile.weaponMasteries;
  const savedAch = useMemo(() => loadUnlockedAchievements(), [page]);
  const savedEndings = useMemo(() => new Set(loadSavedUnlockedEndings()), [page, section]);
  const timeInfo = bridge.getTimeLabel?.();
  const silverNow = bridge.getSilver();

  const achSnapshot = useMemo<AchievementSnapshot>(() => {
    const allEndings = new Set<string>(bridge.scenario.endings);
    for (const e of savedEndings) allEndings.add(e);

    const npcById = new Map<string, number>();
    const npcFavors: number[] = [];
    const seenNpcIds = new Set<string>();
    const pushNpc = (n: { id: string; uid?: number }) => {
      if (n.uid) npcById.set(n.id, n.uid);
      if (seenNpcIds.has(n.id)) return;
      seenNpcIds.add(n.id);
      if (bridge.getNpcFavor) {
        npcFavors.push(bridge.getNpcFavor(n.id).favor);
      }
    };
    for (const n of bridge.calendar?.characters ?? []) pushNpc(n);
    const quarterNow = timeInfo ? Math.floor(timeInfo.hour * 8) % 96 : 0;
    for (const n of bridge.calendar?.directory?.(quarterNow) ?? []) pushNpc(n);
    for (const rec of fullNpcs) {
      if (rec.uid) npcById.set(`npc_${rec.uid}`, rec.uid);
    }

    const partyUids = new Set<string | number>();
    for (const id of bridge.heroProfile.partyIds) {
      partyUids.add(id);
      if (id.startsWith('npc_')) partyUids.add(id.slice(4));
      const uid = npcById.get(id);
      if (uid) partyUids.add(uid);
    }

    const bondedNpcUids = new Set<string | number>();
    for (const b of bridge.uiBonds?.bonds ?? []) {
      bondedNpcUids.add(b.npcId);
      if (b.npcId.startsWith('npc_')) bondedNpcUids.add(b.npcId.slice(4));
      const uid = npcById.get(b.npcId);
      if (uid) bondedNpcUids.add(uid);
    }

    const kungfuSpd = bridge.kungfu?.getTotalBonus?.()?.spd ?? 0;
    const totalSpd =
      (bridge.playerState?.getEffectiveStats?.()?.spd ?? 14) +
      kungfuSpd +
      (bridge.forge?.getTotalBonus?.()?.spd ?? 0) +
      (bridge.heroProfile.getCombatBonus?.()?.spd ?? 0) +
      (bridge.dlcSystem?.getTotalFiefBonus?.()?.spd ?? 0);

    return {
      day: timeInfo?.day ?? 1,
      level: bridge.getLevel(),
      fame: bridge.heroProfile.fame,
      silver: silverNow,
      attrs: attr,
      weaponMasteries: wm,
      lifeSkills: {
        medicine: bridge.lifeSkills.getLevel('ls_medicine'),
        poison: bridge.lifeSkills.getLevel('ls_poison'),
        ambush: bridge.lifeSkills.getLevel('ls_ambush'),
      },
      totalSpd,
      kungfuSpd,
      hiddenWeaponUses: bridge.playerState?.hiddenWeaponUses ?? 0,
      flags: bridge.scenario.flags,
      endings: allEndings,
      npcFavors,
      partyUids,
      difficultyId: bridge.dlcSystem?.difficultyId,
      difficultyScore: Math.round(Math.max(0, ((bridge.dlcSystem?.enemyMult ?? 1) - 1) * 200)),
      consumedCategoryCounts: bridge.playerState?.consumedCategoryCounts ?? { food: 0, poison: 0, wine: 0 },
      bondedNpcUids,
      pagodaBestScore: bridge.pagodaManager?.bestScore ?? 0,
      swornCount: bridge.swornManager?.sworn?.memberIds?.length ?? 0,
    };
  }, [
    page,
    savedEndings,
    timeInfo?.day,
    timeInfo?.hour,
    silverNow,
    attr.strength,
    attr.constitution,
    attr.agility,
    attr.intelligence,
    attr.luck,
    wm.fist,
    wm.sword,
    wm.blade,
    wm.spear,
    wm.short,
    wm.music,
    bridge.heroProfile.fame,
    bridge.heroProfile.partyIds.size,
    bridge.getLevel(),
    bridge.pagodaManager?.bestScore,
    bridge.swornManager?.sworn?.memberIds?.length,
    bridge.uiBonds?.bonds?.length,
    bridge.playerState?.consumedCategoryCounts?.food,
    bridge.playerState?.consumedCategoryCounts?.poison,
    bridge.playerState?.consumedCategoryCounts?.wine,
    bridge.playerState?.hiddenWeaponUses,
    fullNpcs.length,
  ]);

  const achProps = useMemo(() => getAchievementPropertyValues(achSnapshot), [achSnapshot]);

  useEffect(() => {
    if (page !== 'achievements') return;
    syncUnlockedAchievements(bridge.book.achievements, achSnapshot);
  }, [page, bridge.book.achievements, achSnapshot]);

  const isAchUnlocked = (a: Achievement): boolean => {
    if (savedAch.has(String(a.id))) return true;
    return evaluateAchievement(a, achSnapshot, achProps);
  };

  const achSummary = useMemo(() => {
    let unlocked = 0;
    let pts = 0;
    let totalPts = 0;
    for (const a of bridge.book.achievements) {
      totalPts += a.points || 0;
      if (isAchUnlocked(a)) {
        unlocked++;
        pts += a.points || 0;
      }
    }
    return { unlocked, total: bridge.book.achievements.length, pts, totalPts };
  }, [bridge.book.achievements, savedAch, achSnapshot, achProps]);

  const needle = fold(query.trim());
  const matches = (name: string, id: number | string) => !needle || fold(`${name} ${id}`).includes(needle);

  const itemSource = useMemo(() => {
    if (fullItems.length >= bridge.book.items.length) {
      return fullItems.map((it) => ({
        id: Number(it.uid ?? it.id) || String(it.id),
        name: it.name,
        image: it.image ?? null,
        price: it.price ?? 0,
        desc: it.desc ?? '',
        rarity: typeof it.rarityTier === 'number' ? it.rarityTier : 0,
        category: it.isHiddenWeapon ? 'hidden_weapon' : it.isPoison ? 'poison' : (it.category ?? it.type ?? 'other'),
        slot: it.slot,
        isPoison: Boolean(it.isPoison),
        isHiddenWeapon: Boolean(it.isHiddenWeapon || it.hidWepKungfu),
      }));
    }
    return bridge.book.items.map((it) => ({
      ...it,
      slot: undefined as string | undefined,
      isPoison: false,
      isHiddenWeapon: false,
    }));
  }, [fullItems, bridge.book.items]);

  const npcSourceCount = fullNpcs.length > 0 ? fullNpcs.length : Object.keys(bridge.calendar.data.actors).length;

  const filteredData = useMemo(() => {
    if (page === 'achievements') {
      return bridge.book.achievements.filter((a) => {
        const done = isAchUnlocked(a);
        if (achFilter === 'done' && !done) return false;
        if (achFilter === 'todo' && (done || a.secret)) return false;
        if (achFilter === 'secret' && !a.secret) return false;
        return matches(a.secret && !done ? 'Bí mật' : a.name, a.id);
      });
    }

    if (section === 'Vật phẩm') {
      return itemSource.filter((i) => {
        if (itemCatFilter !== 'all') {
          if (itemCatFilter === 'poison' && !i.isPoison && i.category !== 'poison') return false;
          else if (itemCatFilter === 'hidden_weapon' && !i.isHiddenWeapon && i.category !== 'hidden_weapon') return false;
          else if (itemCatFilter !== 'poison' && itemCatFilter !== 'hidden_weapon' && i.category !== itemCatFilter) return false;
        }
        if (rarityFilter >= 0 && Math.max(0, Math.min(4, i.rarity ?? 0)) !== rarityFilter) return false;
        return matches(i.name, i.id);
      });
    }

    if (section === 'Nhân vật') {
      if (fullNpcs.length > 0) {
        return fullNpcs.filter((n) => {
          if (npcFilter === 'team' && !n.teamExtend) return false;
          if (npcFilter === 'boss' && !n.boss) return false;
          if (npcFilter === 'pet' && !n.isPet && !n.petExtend) return false;
          return matches(`${n.name} ${n.id}`, n.uid);
        });
      }
      return Object.entries(bridge.calendar.data.actors).filter(([uid, a]) => matches(a.name, uid));
    }

    if (section === 'Võ học') {
      return bridge.catalogs.kungfu.filter((k) => {
        if (kfFilter !== 'all' && k.category !== kfFilter) return false;
        if (rarityFilter >= 0 && Math.max(0, Math.min(4, k.rarity)) !== rarityFilter) return false;
        return matches(`${k.name} ${k.outerType ?? ''}`, k.uid ?? k.id);
      });
    }

    if (section === 'Bản đồ') {
      return Object.entries(bridge.calendar.data.names).filter(([id, name]) => matches(name, id));
    }

    return bridge.catalogs.endings.filter((e) => matches(`${e.title} ${e.desc}`, e.uid));
  }, [
    page,
    section,
    achFilter,
    itemCatFilter,
    npcFilter,
    kfFilter,
    rarityFilter,
    needle,
    itemSource,
    fullNpcs,
    bridge.book.achievements,
    bridge.catalogs.kungfu,
    bridge.catalogs.endings,
    bridge.calendar.data,
    achSummary,
  ]);

  const pageSize = section === 'Kết cục' || section === 'Bản đồ' ? 12 : 24;
  const last = Math.max(0, Math.ceil(filteredData.length / pageSize) - 1);
  const safeIndex = Math.min(index, last);
  const pageSlice = filteredData.slice(safeIndex * pageSize, safeIndex * pageSize + pageSize);
  const silver = bridge.getSilver();
  const heroName = bridge.getPartySummary()[0]?.name ?? 'Thiếu Hiệp';

  const renderPageCards = () => {
    if (page === 'achievements') {
      return (pageSlice as Achievement[]).map((a) => {
        const prog = getAchievementProgress(a, achSnapshot, achProps);
        const done = isAchUnlocked(a);
        const hidden = a.secret && !done;
        const pct = prog ? Math.min(100, Math.round((prog.current / prog.target) * 100)) : (done ? 100 : 0);
        return (
          <section key={a.id} className={`r-box orig-ach-card ${done ? 'complete' : ''}`}>
            <div className="orig-ach-head">
              <h3>{hidden ? 'Thành tựu bí mật' : a.name}</h3>
              <span className="r-tag">{a.points} điểm</span>
            </div>
            <p>{hidden ? 'Chưa tiết lộ điều kiện kích hoạt.' : a.tip}</p>
            {prog && (
              <div className="favor-bar" style={{ marginTop: 6 }}>
                <div className="favor-fill" style={{ width: `${pct}%`, background: done ? '#74cf8e' : '#e0b861' }} />
              </div>
            )}
            <small>
              {!prog ? (done ? '✓ Đã đạt' : 'Sự kiện giang hồ') : done ? '✓ Đã đạt' : `Tiến độ: ${prog.current} / ${prog.target}`}
            </small>
          </section>
        );
      });
    }

    if (section === 'Vật phẩm') {
      return (pageSlice as typeof itemSource).map((i) => {
        const rar = Math.max(0, Math.min(4, i.rarity ?? 0));
        return (
          <section className={`r-box orig-hb-item rar-tier-${rar}`} key={i.id}>
            <div className={`orig-item-frame rar-tier-${rar}`}>
              {i.image && <img loading="lazy" src={i.image} alt="" />}
            </div>
            <div className="orig-hb-body">
              <div className="r-row-title">
                <h3>{i.name}</h3>
                <span className={`r-tag rar-badge-${rar}`}>{RARITY_NAMES[rar]}</span>
              </div>
              <p>{i.desc}</p>
              <small>#{i.id} · {i.price} Bạc{i.isPoison ? ' · Độc dược' : i.isHiddenWeapon ? ' · Ám khí' : ''}</small>
            </div>
          </section>
        );
      });
    }

    if (section === 'Nhân vật') {
      if (fullNpcs.length > 0) {
        return (pageSlice as NpcFullRecord[]).map((n) => (
          <section className="r-box orig-hb-item" key={`${n.uid}-${n.id}`}>
            <img loading="lazy" className="book-image" src={getPortraitUrl(n.portrait || n.spriteId || '100')} alt={n.name} />
            <div className="orig-hb-body">
              <div className="r-row-title">
                <h3>{n.name}</h3>
                <span className="r-tag">
                  {n.boss ? 'BOSS' : n.teamExtend ? 'Đồng đội' : n.isPet ? 'Thú cưng' : `Lv.${n.level}`}
                </span>
              </div>
              <small>Mã #{n.uid} · Cấp {n.level}{n.silver > 0 ? ` · ${n.silver} Bạc` : ''}</small>
              <p>{n.bio || (bridge.calendar.data.slots[n.uid] ? 'Có lịch trình sinh hoạt trên bản đồ' : 'Nhân vật giang hồ')}</p>
            </div>
          </section>
        ));
      }
      return (pageSlice as Array<[string, { name: string; portraitId: string }]>).map(([uid, a]) => (
        <section className="r-box orig-hb-item" key={uid}>
          <img loading="lazy" className="book-image" src={getPortraitUrl(a.portraitId)} alt="" />
          <div className="orig-hb-body">
            <h3>{a.name}</h3>
            <small>Mã nhân vật #{uid}</small>
            <p>{bridge.calendar.data.slots[Number(uid)] ? 'Có lịch trình sinh hoạt trên bản đồ' : 'Nhân vật giang hồ'}</p>
          </div>
        </section>
      ));
    }

    if (section === 'Võ học') {
      return (pageSlice as typeof bridge.catalogs.kungfu).map((k) => {
        const rar = Math.max(0, Math.min(4, k.rarity));
        return (
          <section className={`r-box orig-hb-item rar-tier-${rar}`} key={k.id}>
            <div className={`orig-kf-frame small rar-tier-${rar}`}>
              <img loading="lazy" className="orig-kf-icon" src={k.icon || './assets/ui/menu/kungfu_sb.png'} alt="" />
            </div>
            <div className="orig-hb-body">
              <div className="r-row-title">
                <h3>{k.name}</h3>
                <span className={`r-tag rar-badge-${rar}`}>{RARITY_NAMES[rar]}</span>
              </div>
              <p>{k.desc}</p>
              <small>{k.outerType || k.category} · Tối đa {k.maxLevel} tầng</small>
            </div>
          </section>
        );
      });
    }

    if (section === 'Bản đồ') {
      return (pageSlice as Array<[string, string]>).map(([id, name]) => {
        const thumb = bridge.catalogs.thumbnails[id];
        return (
          <section className="r-box orig-hb-map" key={id}>
            {thumb && <img loading="lazy" className="orig-map-thumb" src={thumb} alt={name} />}
            <div className="orig-hb-map-foot">
              <div>
                <h3>{name}</h3>
                <small>Mã cảnh #{id}</small>
              </div>
              <span className="r-tag">Địa danh</span>
            </div>
          </section>
        );
      });
    }

    return (pageSlice as typeof bridge.catalogs.endings).map((e) => {
      const unlocked = bridge.scenario.endings.has(e.id) || savedEndings.has(e.id);
      const niceDesc = e.desc.replace(/\{PlayerName\}/g, heroName);
      return (
        <section className={`r-box orig-ending-card ${unlocked ? 'complete' : ''}`} key={e.id}>
          {e.image ? (
            <img loading="lazy" className="orig-ending-cg" src={e.image} alt={e.title} />
          ) : (
            <div className="orig-ending-placeholder">Kết cục #{e.uid}</div>
          )}
          <div className="orig-ending-meta">
            <div className="r-row-title">
              <h3>{e.title}</h3>
              <span className="r-tag">{unlocked ? '★ Đã mở' : `#${e.uid}`}</span>
            </div>
            <p>{niceDesc}</p>
          </div>
        </section>
      );
    });
  };

  return (
    <div className="modal-backdrop panel-book" onClick={close}>
      <div className="r-panel-card orig-menu-shell" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>{TITLES[page]}</h2>
            {page === 'achievements' && (
              <p className="modal-sub">
                Đã hoàn thành: {achSummary.unlocked} / {achSummary.total} · Tổng điểm thiên phú: {achSummary.pts} / {achSummary.totalPts}
              </p>
            )}
            {page === 'handbook' && (
              <p className="modal-sub">
                Vật phẩm ({itemSource.length.toLocaleString('vi')}) · Nhân vật ({npcSourceCount.toLocaleString('vi')}) · Võ học ({bridge.catalogs.kungfu.length}) · Kết cục ({bridge.catalogs.endings.length})
              </p>
            )}
            {page === 'appearance' && (
              <p className="modal-sub">
                Tùy biến diện mạo giang hồ hoặc thu phục & cưỡi Thú cưng ({bridge.catalogs.pets.length} linh thú) để tăng tốc độ di chuyển và chiến lực
              </p>
            )}
          </div>
          <div className="r-panel-head-right">
            {page === 'appearance' && <span className="pill">💰 {silver} Bạc</span>}
            <button className="btn btn-icon" onClick={close} aria-label="Đóng">×</button>
          </div>
        </div>

        {page === 'appearance' ? (
          <>
            <div className="rel-tools">
              <button className={`btn ${appSub === 'look' ? 'active' : ''}`} onClick={() => setAppSub('look')}>
                Dịch dung ngoại hình
              </button>
              <button className={`btn ${appSub === 'pets' ? 'active' : ''}`} onClick={() => setAppSub('pets')}>
                Thú cưng & Tọa kỵ ({bridge.heroProfile.ownedPets.size}/{bridge.catalogs.pets.length})
              </button>
            </div>

            {appSub === 'look' ? (
              <div className="look-grid">
                {APPEARANCES.map((a) => (
                  <div key={a.id} className="r-box">
                    <img className="look-image" src={getPortraitUrl(a.portraitKey)} alt={a.label} />
                    <h3>{a.label}</h3>
                    <img src={a.sprite} alt="" className="look-sprite" />
                    <button
                      className="btn btn-accent"
                      disabled={look === a.id}
                      onClick={() => {
                        setLook(a.id);
                        bridge.changeLook(a.id);
                      }}
                    >
                      {look === a.id ? '✓ Đang dùng' : 'Chọn ngoại hình'}
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="book-grid">
                {bridge.catalogs.pets.map((pet) => {
                  const owned = bridge.heroProfile.ownedPets.has(pet.id);
                  const active = bridge.heroProfile.activePetId === pet.id;
                  const mounted = bridge.heroProfile.mountedPetId === pet.id;
                  const petSt = owned ? bridge.heroProfile.getPetState?.(pet.id) : undefined;
                  return (
                    <section key={pet.id} className={`r-box orig-pet-card ${active ? 'complete' : ''}`}>
                      <div className="orig-pet-head">
                        <img className="orig-pet-avatar" src={getPortraitUrl(pet.portraitId)} alt={pet.name} />
                        <div>
                          <div className="r-row-title">
                            <h3>{pet.name}</h3>
                            <span className={`r-tag rar-badge-${pet.rarity}`}>{RARITY_NAMES[pet.rarity]}</span>
                          </div>
                          <small className="bonus-text">
                            +{pet.speedBonus}% Tốc chạy · +{pet.atkBonus} ATK · +{pet.hpBonus} HP
                          </small>
                          {petSt && (
                            <small className="r-muted" style={{ display: 'block', marginTop: 2 }}>
                              Lv.{petSt.level} · HP {petSt.hp}/{petSt.maxHp} · No {petSt.hunger}% · Trung thành {petSt.loyalty}
                            </small>
                          )}
                        </div>
                      </div>
                      {pet.favFoods.length > 0 && (
                        <p className="r-muted" style={{ fontSize: 12 }}>
                          Ưa thích: {pet.favFoods.join(', ')}
                        </p>
                      )}
                      <div style={{ marginTop: 8, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        {!owned ? (
                          <button
                            className="btn btn-sm btn-accent"
                            disabled={silver < pet.cost}
                            onClick={() => bridge.onAdoptPet(pet)}
                          >
                            Thuần phục ({pet.cost} Bạc)
                          </button>
                        ) : (
                          <>
                            <button
                              className={`btn btn-sm ${active ? '' : 'btn-accent'}`}
                              onClick={() => bridge.onSelectPet(active ? null : pet.id)}
                            >
                              {active ? 'Thu hồi xuất chiến' : '★ Xuất chiến'}
                            </button>
                            <button
                              className={`btn btn-sm ${mounted ? 'active' : ''}`}
                              onClick={() => bridge.heroProfile.toggleMountPet?.(pet.id)}
                            >
                              {mounted ? '✓ Đang cưỡi' : '🐎 Cưỡi thú'}
                            </button>
                          </>
                        )}
                      </div>
                    </section>
                  );
                })}
              </div>
            )}
          </>
        ) : (
          <>
            <div className="rel-tools">
              {page === 'handbook' && (['Vật phẩm', 'Nhân vật', 'Võ học', 'Bản đồ', 'Kết cục'] as const).map((name) => (
                <button
                  key={name}
                  className={`btn ${section === name ? 'active' : ''}`}
                  onClick={() => {
                    setSection(name);
                    setIndex(0);
                    setQuery('');
                    setRarityFilter(-1);
                  }}
                >
                  {name}
                </button>
              ))}
              {page === 'achievements' && ([
                ['all', 'Tất cả'],
                ['done', 'Đã đạt'],
                ['todo', 'Chưa đạt'],
                ['secret', 'Bí mật'],
              ] as const).map(([id, lbl]) => (
                <button
                  key={id}
                  className={`btn ${achFilter === id ? 'active' : ''}`}
                  onClick={() => { setAchFilter(id); setIndex(0); }}
                >
                  {lbl}
                </button>
              ))}
              <input
                type="search"
                placeholder="Tìm theo tên hoặc mã..."
                value={query}
                onChange={(e) => { setQuery(e.target.value); setIndex(0); }}
                onKeyDown={(e) => { if (e.key === 'Escape') close(); }}
              />
              <span>{filteredData.length.toLocaleString('vi')} mục</span>
              <button className="btn" disabled={safeIndex <= 0} onClick={() => setIndex(0)} title="Trang đầu">«</button>
              <button className="btn" disabled={safeIndex <= 0} onClick={() => setIndex(safeIndex - 1)}>‹</button>
              <span>{safeIndex + 1}/{last + 1}</span>
              <button className="btn" disabled={safeIndex >= last} onClick={() => setIndex(safeIndex + 1)}>›</button>
              <button className="btn" disabled={safeIndex >= last} onClick={() => setIndex(last)} title="Trang cuối">»</button>
            </div>

            {page === 'handbook' && section === 'Vật phẩm' && (
              <div className="rel-tools" style={{ paddingTop: 0 }}>
                {([
                  ['all', 'Tất cả'],
                  ['equipment', 'Trang bị'],
                  ['consumable', 'Tiêu hao'],
                  ['hidden_weapon', 'Ám khí'],
                  ['poison', 'Độc dược'],
                  ['book', 'Bí tịch'],
                  ['material', 'Vật liệu'],
                  ['other', 'Khác'],
                ] as const).map(([cid, lbl]) => (
                  <button
                    key={cid}
                    className={`btn btn-sm ${itemCatFilter === cid ? 'active' : ''}`}
                    onClick={() => { setItemCatFilter(cid); setIndex(0); }}
                  >
                    {lbl}
                  </button>
                ))}
                <select
                  value={rarityFilter}
                  onChange={(e) => { setRarityFilter(Number(e.target.value)); setIndex(0); }}
                >
                  <option value={-1}>Mọi phẩm chất</option>
                  {RARITY_NAMES.map((rn, rIdx) => (
                    <option key={rn} value={rIdx}>{rn}</option>
                  ))}
                </select>
              </div>
            )}

            {page === 'handbook' && section === 'Nhân vật' && (
              <div className="rel-tools" style={{ paddingTop: 0 }}>
                {([
                  ['all', `Tất cả (${npcSourceCount.toLocaleString('vi')})`],
                  ['team', 'Đồng đội chiêu mộ'],
                  ['boss', 'Cao thủ / BOSS'],
                  ['pet', 'Linh thú'],
                ] as const).map(([fid, lbl]) => (
                  <button
                    key={fid}
                    className={`btn btn-sm ${npcFilter === fid ? 'active' : ''}`}
                    onClick={() => { setNpcFilter(fid); setIndex(0); }}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            )}

            {page === 'handbook' && section === 'Võ học' && (
              <div className="rel-tools" style={{ paddingTop: 0 }}>
                {([
                  ['all', 'Tất cả'],
                  ['external', 'Ngoại công'],
                  ['internal', 'Nội công'],
                  ['ultimate', 'Tuyệt chiêu'],
                ] as const).map(([kid, lbl]) => (
                  <button
                    key={kid}
                    className={`btn btn-sm ${kfFilter === kid ? 'active' : ''}`}
                    onClick={() => { setKfFilter(kid); setIndex(0); }}
                  >
                    {lbl}
                  </button>
                ))}
                <select
                  value={rarityFilter}
                  onChange={(e) => { setRarityFilter(Number(e.target.value)); setIndex(0); }}
                >
                  <option value={-1}>Mọi phẩm chất</option>
                  {RARITY_NAMES.map((rn, rIdx) => (
                    <option key={rn} value={rIdx}>{rn}</option>
                  ))}
                </select>
              </div>
            )}

            <div
              className={`book-grid ${section === 'Kết cục' ? 'ending-grid' : ''}`}
              key={`${page}-${section}-${achFilter}-${itemCatFilter}-${npcFilter}-${kfFilter}-${rarityFilter}-${safeIndex}-${query}`}
            >
              {renderPageCards()}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
