import { useMemo, useState } from 'react';
import { isAdminSecretName } from '../core/adminMode';
import type { DlcSystem } from '../core/dlcSystem';
import type {
  AchievementFullDef,
  CreateRoleData,
  CreateRoleTraitDef,
  DifficultyDef,
  Dlc3PortraitDef,
} from '../core/gameCatalogs';
import {
  ATTRIBUTE_LABELS,
  WEAPON_MASTERY_LABELS,
  type FiveAttributes,
  type WeaponMasteries,
} from '../core/heroAttributes';
import type { StatBonus } from '../core/playerState';
import { getPortraitUrl } from '../core/portraitResolver';
import {
  loadUnlockedAchievementIds,
  UNLOCKED_ACH_STORAGE_KEY,
} from '../systems/achievementTracker';
import { CustomDiffModal } from './PlatformModals';

export { UNLOCKED_ACH_STORAGE_KEY };

export function loadUnlockedAchievements(): Set<string> {
  return loadUnlockedAchievementIds();
}

export interface CreatedProfile {
  name: string;
  charId: string;
  customPortraitUrl?: string;
  traitName: string;
  traitNames: string[];
  traitIds: string[];
  difficultyId: string;
  difficultyName: string;
  expMult: number;
  enemyMult: number;
  customDiffIds?: string[];
  customDiffMult?: number;
  customDiffScore?: number;
  bonusSilver: number;
  attrs: FiveAttributes;
  weaponFocus: keyof WeaponMasteries;
  weaponBonuses: Partial<WeaponMasteries>;
  fiefShared: boolean;
  bonus: StatBonus;
  isAdmin: boolean;
}

export const APPEARANCES = [
  { id: '100', label: 'Vô Danh Thiếu Hiệp', portraitKey: '100', sprite: './assets/sprites/Z100_stand1_01.png' },
  { id: '281', label: 'Lạc Thiên Tuyết', portraitKey: '281', sprite: './assets/sprites/Z281_stand1_01.png' },
  { id: '114', label: 'Hoa Thanh Thanh', portraitKey: '114', sprite: './assets/sprites/Z114_stand1_01.png' },
  { id: '340', label: 'Yến Ca Hành', portraitKey: '340', sprite: './assets/sprites/Z340_stand1_01.png' },
];

const WEAPON_ORIGIN_INFO: Record<keyof WeaponMasteries, { kungfu: string; weapon: string }> = {
  fist: { kungfu: 'Thị Tỉnh Quyền Pháp', weapon: 'Thô Bố Khỏa Thủ' },
  sword: { kungfu: 'Du Long Kiếm Pháp', weapon: 'Sinh Thiết Kiếm' },
  blade: { kungfu: 'Địa Đường Đao Pháp', weapon: 'Đại Khảm Đao' },
  spear: { kungfu: 'Lôi Đình Thương Pháp', weapon: 'Hồng Anh Thương' },
  short: { kungfu: 'Tiêu Dao Phiến Vũ', weapon: 'Chiết Phiến' },
  music: { kungfu: 'Âm Ba Công', weapon: 'Ngô Đồng Cầm' },
};

const RARITY_META: Record<number, { label: string; cls: string }> = {
  3: { label: 'Thiên phẩm', cls: 'tier-gold' },
  2: { label: 'Địa phẩm', cls: 'tier-purple' },
  1: { label: 'Huyền phẩm', cls: 'tier-blue' },
  0: { label: 'Phàm phẩm', cls: 'tier-green' },
};

const SURNAMES = ['Lâm', 'Tiêu', 'Diệp', 'Mộ Dung', 'Âu Dương', 'Lục', 'Tô', 'Trần', 'Vân', 'Lý', 'Sở', 'Độc Cô', 'Thẩm', 'Tần'];
const GIVEN_NAMES = ['Tiểu Phàm', 'Thanh Phong', 'Vô Kỵ', 'Kiếm Thu', 'Bạch Y', 'Phi Vũ', 'Tử Hiên', 'Lăng Sương', 'Trường Ca', 'Vô Danh', 'Thanh Vân', 'Nhất Kiếm'];

function pickWeightedTrait(pool: CreateRoleTraitDef[], exclude: Set<string>): CreateRoleTraitDef | null {
  const avail = pool.filter((t) => !exclude.has(t.id));
  if (avail.length === 0) return null;
  let total = 0;
  for (const t of avail) total += Math.max(1, t.genRate || (4 - t.rarity) * 6);
  let r = Math.random() * total;
  for (const t of avail) {
    r -= Math.max(1, t.genRate || (4 - t.rarity) * 6);
    if (r <= 0) return t;
  }
  return avail[0];
}

function rollCandidateTraits(
  pool: CreateRoleTraitDef[],
  prevRolled: CreateRoleTraitDef[],
  lockedIds: Set<string>,
  count = 5,
): CreateRoleTraitDef[] {
  const result: CreateRoleTraitDef[] = [];
  const used = new Set<string>();
  for (let i = 0; i < count; i++) {
    const prev = prevRolled[i];
    if (prev && lockedIds.has(prev.id) && pool.some((p) => p.id === prev.id)) {
      result[i] = prev;
      used.add(prev.id);
    }
  }
  const goldPool = pool.filter((t) => t.rarity === 3);
  for (let i = 0; i < count; i++) {
    if (result[i]) continue;
    const pick =
      i === 0 && goldPool.length > 0 && Math.random() < 0.55
        ? pickWeightedTrait(goldPool, used)
        : pickWeightedTrait(pool, used);
    if (pick) {
      result[i] = pick;
      used.add(pick.id);
    }
  }
  return result.filter(Boolean);
}

interface CharacterCreateProps {
  difficulties: DifficultyDef[];
  createRoleData: CreateRoleData;
  achievementsFull?: AchievementFullDef[];
  dlc3Portraits: Dlc3PortraitDef[];
  dlcSystem: DlcSystem;
  onConfirm: (profile: CreatedProfile) => void;
  onBack: () => void;
}

export function CharacterCreate({
  difficulties,
  createRoleData,
  achievementsFull = [],
  dlc3Portraits,
  dlcSystem,
  onConfirm,
  onBack,
}: CharacterCreateProps) {
  const allTraits = createRoleData.playerTraits;
  const [unlockedAch] = useState<Set<string>>(() => loadUnlockedAchievements());

  const [step, setStep] = useState<'diff' | 'setup' | 'name'>('diff');
  const [diffIdx, setDiffIdx] = useState(1); // Bình Thường
  const [charIdx, setCharIdx] = useState(0);
  const [dlcPortrait, setDlcPortrait] = useState<string | null>(null);
  const [weaponFocus, setWeaponFocus] = useState<keyof WeaponMasteries>('sword');

  const [surname, setSurname] = useState('Vô Danh');
  const [givenName, setGivenName] = useState('Thiếu Hiệp');
  const [fiefShared, setFiefShared] = useState(true);

  const fullNamePreview = `${surname.trim()} ${givenName.trim()}`.trim();
  const isAdminName = isAdminSecretName(fullNamePreview);

  // Authentic 5-attribute system: base 1..10 (15 in Free/Admin)
  const [attrs, setAttrs] = useState<FiveAttributes>({
    strength: 6,
    constitution: 6,
    agility: 6,
    intelligence: 6,
    luck: 6,
  });
  const [lockedAttrs, setLockedAttrs] = useState<Set<keyof FiveAttributes>>(() => new Set());
  const [freePts, setFreePts] = useState(15);

  const activeDiff = difficulties[diffIdx] ?? difficulties[1] ?? {
    id: 'diff1',
    name: 'Bình Thường',
    image: './assets/ui/screens/Diff1_vi.png',
    desc: 'Cân bằng chuẩn theo bản gốc Đại Hiệp Lập Chí Truyện.',
    expMult: 1,
    enemyMult: 1,
    bonusSilver: 100,
  };
  const isFreeDiff = activeDiff.id === 'diff100';
  const maxAttrCap = isAdminName ? 25 : isFreeDiff ? 15 : 10;

  // Achievement bonus trait points (authentic Hero's Adventure mechanic!)
  const achBonusPoints = useMemo(() => {
    let pts = 0;
    for (const a of achievementsFull) {
      if (unlockedAch.has(String(a.uid))) {
        pts += a.traitPoints || 0;
      }
    }
    return pts;
  }, [achievementsFull, unlockedAch]);

  const basePoints = isFreeDiff
    ? (createRoleData.freeModeTraitPoints ?? 120)
    : (createRoleData.baseTraitPoints ?? 25);
  const totalTraitBudget = isAdminName ? 9999 : basePoints + achBonusPoints;

  // Determine whether a trait is unlocked for this player
  const isTraitUnlocked = (t: CreateRoleTraitDef): boolean => {
    if (isAdminName) return true;
    if (t.unlockedByDefault !== false) return true;
    if (t.unlockAchUid && unlockedAch.has(String(t.unlockAchUid))) return true;
    return false;
  };

  const availablePool = useMemo(
    () => allTraits.filter((t) => isTraitUnlocked(t)),
    [allTraits, isAdminName, unlockedAch],
  );
  const lockedCount = allTraits.length - availablePool.length;

  // Authentic Point-Budget Trait Selection (NO artificial 3-trait cap!)
  const [traitMode, setTraitMode] = useState<'library' | 'roll'>('library');
  const [rarityFilter, setRarityFilter] = useState<'avail' | 'locked' | 'all' | '3' | '2' | '1'>('avail');
  const [traitQuery, setTraitQuery] = useState('');
  const [lockedTraits, setLockedTraits] = useState<Set<string>>(() => new Set());
  const [showCustomDiff, setShowCustomDiff] = useState(false);
  const [customDiffIds, setCustomDiffIds] = useState<string[]>([]);
  const [customDiffMult, setCustomDiffMult] = useState(1);
  const [rolledTraits, setRolledTraits] = useState<CreateRoleTraitDef[]>(() => {
    const unlockedInit = allTraits.filter((t) => t.unlockedByDefault !== false);
    const pool = unlockedInit.length >= 5 ? unlockedInit : allTraits;
    return rollCandidateTraits(pool, [], new Set(), 5);
  });
  const [selectedTraits, setSelectedTraits] = useState<string[]>(() => {
    const unlockedInit = allTraits.filter((t) => t.unlockedByDefault !== false);
    const picks: string[] = [];
    let budget = 25;
    for (const prefName of ['Tay Chân Linh Hoạt', 'Lương Tài Mỹ Ngọc', 'Thân Cường Thể Kiện', 'Thể Lực Dồi Dào', 'Người Nhẹ Như Yến']) {
      const found = unlockedInit.find((t) => t.name === prefName || t.id === prefName);
      if (found && found.cost <= budget) {
        picks.push(found.id);
        budget -= found.cost;
      }
      if (picks.length >= 2) break;
    }
    if (picks.length === 0 && unlockedInit.length > 0) {
      const cheap = unlockedInit.filter((t) => t.cost <= 12).slice(0, 2);
      return cheap.map((t) => t.id);
    }
    return picks;
  });

  const selectedChar = APPEARANCES[charIdx];

  const chosenTraitObjs = useMemo(
    () => selectedTraits
      .map((id) => allTraits.find((t) => t.id === id))
      .filter((t): t is CreateRoleTraitDef => Boolean(t)),
    [selectedTraits, allTraits],
  );

  const usedTraitPoints = useMemo(
    () => chosenTraitObjs.reduce((sum, t) => sum + (t.cost || 0), 0),
    [chosenTraitObjs],
  );
  const remainingTraitPoints = totalTraitBudget - usedTraitPoints;

  const filteredLibrary = useMemo(() => {
    const q = traitQuery.trim().toLowerCase();
    return allTraits.filter((t) => {
      const unlocked = isTraitUnlocked(t);
      if (rarityFilter === 'avail' && !unlocked) return false;
      if (rarityFilter === 'locked' && unlocked) return false;
      if ((rarityFilter === '3' || rarityFilter === '2' || rarityFilter === '1') && String(t.rarity) !== rarityFilter) {
        return false;
      }
      if (q && !t.name.toLowerCase().includes(q) && !t.desc.toLowerCase().includes(q) && !(t.unlockAchName ?? '').toLowerCase().includes(q)) {
        return false;
      }
      return true;
    }).sort((a, b) => {
      // Unlocked first, then higher rarity, then lower cost
      const ua = isTraitUnlocked(a) ? 0 : 1;
      const ub = isTraitUnlocked(b) ? 0 : 1;
      if (ua !== ub) return ua - ub;
      if (b.rarity !== a.rarity) return b.rarity - a.rarity;
      return a.cost - b.cost;
    });
  }, [allTraits, rarityFilter, traitQuery, isAdminName, unlockedAch]);

  const selectDifficulty = (idx: number) => {
    setDiffIdx(idx);
    const nextFree = difficulties[idx]?.id === 'diff100';
    setFreePts(nextFree ? 25 : 15);
    const nextBudget = isAdminName
      ? 9999
      : (nextFree ? (createRoleData.freeModeTraitPoints ?? 120) : (createRoleData.baseTraitPoints ?? 25)) + achBonusPoints;
    // Trim excess traits if switching down from Tự Do to Normal
    setSelectedTraits((prev) => {
      const kept: string[] = [];
      let sum = 0;
      for (const id of prev) {
        const obj = allTraits.find((t) => t.id === id);
        if (!obj) continue;
        if (sum + obj.cost <= nextBudget) {
          kept.push(id);
          sum += obj.cost;
        }
      }
      return kept;
    });
  };

  const toggleAttrLock = (k: keyof FiveAttributes) => {
    setLockedAttrs((prev) => {
      const next = new Set(prev);
      if (next.has(k)) next.delete(k);
      else if (next.size < 3) next.add(k);
      return next;
    });
  };

  const rollAttributes = () => {
    const keys = Object.keys(ATTRIBUTE_LABELS) as Array<keyof FiveAttributes>;
    const next: FiveAttributes = { ...attrs };
    let totalBudget = isAdminName ? 80 : isFreeDiff ? 45 : 30;
    for (const k of keys) {
      if (lockedAttrs.has(k)) {
        totalBudget -= next[k];
      } else {
        next[k] = 1;
        totalBudget -= 1;
      }
    }
    const unlocked = keys.filter((k) => !lockedAttrs.has(k));
    if (unlocked.length === 0) return;
    let pool = Math.max(0, totalBudget);
    let safety = 300;
    while (pool > 0 && safety-- > 0) {
      const k = unlocked[Math.floor(Math.random() * unlocked.length)];
      if (next[k] < maxAttrCap) {
        next[k]++;
        pool--;
      }
    }
    setAttrs(next);
    setFreePts(pool + (isFreeDiff ? 10 : 5));
  };

  const adjustAttr = (k: keyof FiveAttributes, delta: number) => {
    if (delta > 0 && (freePts <= 0 || attrs[k] >= maxAttrCap)) return;
    if (delta < 0 && attrs[k] <= 1) return;
    setAttrs((prev) => ({ ...prev, [k]: prev[k] + delta }));
    setFreePts((p) => p - delta);
  };

  const rerollTraits = () => {
    const pool = availablePool.length >= 5 ? availablePool : allTraits;
    const nextRolled = rollCandidateTraits(pool, rolledTraits, lockedTraits, 5);
    setRolledTraits(nextRolled);
  };

  const toggleTraitLock = (id: string) => {
    setLockedTraits((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else if (next.size < 3) next.add(id);
      return next;
    });
  };

  const toggleTrait = (t: CreateRoleTraitDef) => {
    if (!isTraitUnlocked(t)) return;
    setSelectedTraits((prev) => {
      if (prev.includes(t.id)) {
        return prev.filter((x) => x !== t.id);
      }
      // Unlimited trait count — ONLY bounded by Trait Points!
      const cost = t.cost || 0;
      if (usedTraitPoints + cost > totalTraitBudget) return prev;
      return [...prev, t.id];
    });
  };

  const finishCreate = () => {
    const bonus: StatBonus = { maxHp: 0, maxMp: 0, atk: 0, def: 0, spd: 0 };
    const finalAttrs: FiveAttributes = { ...attrs };
    const weaponBonuses: Partial<WeaponMasteries> = {};
    let extraSilver = activeDiff.bonusSilver;

    for (const t of chosenTraitObjs) {
      const b = t.bonuses ?? {};
      finalAttrs.strength += b.str ?? 0;
      finalAttrs.constitution += b.con ?? 0;
      finalAttrs.agility += b.agi ?? 0;
      finalAttrs.intelligence += b.int ?? 0;
      finalAttrs.luck += b.luk ?? 0;

      bonus.maxHp = (bonus.maxHp ?? 0) + (b.hp ?? (t.rarity >= 2 ? 25 : 10));
      bonus.maxMp = (bonus.maxMp ?? 0) + (b.mp ?? (t.rarity >= 2 ? 15 : 5));
      bonus.atk = (bonus.atk ?? 0) + (b.atk ?? (t.rarity === 3 ? 6 : t.rarity === 2 ? 4 : 2));
      bonus.def = (bonus.def ?? 0) + (b.def ?? (t.rarity >= 2 ? 3 : 1));
      bonus.spd = (bonus.spd ?? 0) + (b.spd ?? (t.rarity === 3 ? 2 : 0));

      if (b.w_fist) weaponBonuses.fist = (weaponBonuses.fist ?? 0) + b.w_fist;
      if (b.w_sword) weaponBonuses.sword = (weaponBonuses.sword ?? 0) + b.w_sword;
      if (b.w_blade) weaponBonuses.blade = (weaponBonuses.blade ?? 0) + b.w_blade;
      if (b.w_pole) weaponBonuses.spear = (weaponBonuses.spear ?? 0) + b.w_pole;
      if (b.w_short) weaponBonuses.short = (weaponBonuses.short ?? 0) + b.w_short;
      if (b.w_music) weaponBonuses.music = (weaponBonuses.music ?? 0) + b.w_music;
      extraSilver += t.bonusCoin ? Math.min(2000, Math.round(t.bonusCoin / 10)) : 0;
    }

    const fullName = fullNamePreview || 'Vô Danh Thiếu Hiệp';
    onConfirm({
      name: fullName,
      charId: selectedChar.id,
      customPortraitUrl: dlcPortrait ?? undefined,
      traitName: chosenTraitObjs[0]?.name ?? 'Thân Khinh Như Yến',
      traitNames: chosenTraitObjs.map((c) => c.name),
      traitIds: chosenTraitObjs.map((c) => c.id),
      difficultyId: activeDiff.id,
      difficultyName: customDiffIds.length > 0 ? `${activeDiff.name} +${customDiffIds.length} Tùy biến` : activeDiff.name,
      expMult: activeDiff.expMult,
      enemyMult: Number((activeDiff.enemyMult * customDiffMult).toFixed(2)),
      customDiffIds,
      customDiffMult,
      customDiffScore: customDiffIds.length > 0 ? Math.round(Math.max(0, customDiffMult - 1) * 200) : 0,
      bonusSilver: extraSilver,
      attrs: finalAttrs,
      weaponFocus,
      weaponBonuses,
      fiefShared,
      bonus,
      isAdmin: isAdminName,
    });
  };

  const originInfo = WEAPON_ORIGIN_INFO[weaponFocus];

  return (
    <div className="r-create-screen orig-create-screen">
      <div className="r-create-card orig-create-card">
        <div className="orig-create-stepper">
          <button type="button" className={`orig-step-pill ${step === 'diff' ? 'active' : ''}`} onClick={() => setStep('diff')}>
            1. Chọn Độ Khó
          </button>
          <button type="button" className={`orig-step-pill ${step === 'setup' ? 'active' : ''}`} onClick={() => setStep('setup')}>
            2. Ngoại Hình · Ngũ Duy · Thiên Phú ({availablePool.length}/{allTraits.length} mở khóa)
          </button>
          <button type="button" className={`orig-step-pill ${step === 'name' ? 'active' : ''}`} onClick={() => setStep('name')}>
            3. Xưng Danh Giang Hồ
          </button>
        </div>

        {isAdminName && (
          <div className="admin-create-banner">
            👑 <strong>Chế độ Admin (Khoi nguyen) đã kích hoạt!</strong> Mở khóa toàn bộ {allTraits.length} Thiên Phú, 9999 điểm Thiên Phú, toàn bộ 449 bản đồ, 614 võ công, 84 huyệt vị và Gia Viên ngay từ Ngày 1.
          </div>
        )}

        {/* STEP 1: Authentic DiffSelect Vertical Plaques */}
        {step === 'diff' && (
          <div className="orig-diff-stage">
            <div className="r-create-head">
              <h2>Chọn Độ Khó Hành Tẩu</h2>
              <p>Điểm Thiên Phú khởi đầu chuẩn bản gốc — hoàn thành Thành Tựu để mở thêm Thiên Phú hiếm và tích lũy điểm chọn nhiều Thiên Phú cùng lúc!</p>
            </div>
            <div className="orig-diff-grid">
              {difficulties.map((d, idx) => {
                const active = idx === diffIdx;
                return (
                  <button
                    key={d.id}
                    type="button"
                    className={`orig-diff-plaque ${active ? 'active' : ''}`}
                    onClick={() => selectDifficulty(idx)}
                  >
                    <img src={d.image} alt={d.name} className="orig-diff-img" />
                    <div className="orig-diff-caption">
                      <strong>{d.name}</strong>
                      <small>EXP ×{d.expMult} · Địch ×{d.enemyMult}</small>
                    </div>
                  </button>
                );
              })}
            </div>
            <div className="r-box orig-diff-desc-box">
              <strong>{activeDiff.name}:</strong> {activeDiff.desc}
              <span className="pill" style={{ marginLeft: 10 }}>Khởi đầu +{activeDiff.bonusSilver} Bạc</span>
              <span className="pill" style={{ marginLeft: 6 }}>
                Điểm Thiên Phú: {totalTraitBudget}đ ({basePoints} gốc + {achBonusPoints} thành tựu)
              </span>
              <span className="pill" style={{ marginLeft: 6 }}>
                Chọn không giới hạn số lượng miễn đủ điểm!
              </span>
              <button
                type="button"
                className="btn btn-sm btn-accent"
                style={{ marginLeft: 10 }}
                onClick={() => setShowCustomDiff(true)}
              >
                ⚙ Độ Khó Tùy Biến {customDiffIds.length > 0 ? `(${customDiffIds.length} · ×${customDiffMult})` : ''}
              </button>
            </div>
            <div className="r-create-foot">
              <button className="r-btn-ghost" onClick={onBack}>← Sảnh Chính</button>
              <button className="r-btn-primary" onClick={() => setStep('setup')}>Bước Tiếp Theo →</button>
            </div>
          </div>
        )}

        {showCustomDiff && (
          <CustomDiffModal
            selectedIds={customDiffIds}
            onApply={(ids, mult) => {
              setCustomDiffIds(ids);
              setCustomDiffMult(mult);
              setShowCustomDiff(false);
            }}
            onClose={() => setShowCustomDiff(false)}
          />
        )}

        {/* STEP 2: Authentic RoleSet with Point-Budget Unlimited Traits & Achievement Locks */}
        {step === 'setup' && (
          <div className="orig-setup-stage">
            <div className="orig-setup-grid">
              <div className="r-box orig-create-left">
                <img
                  className="r-preview-portrait"
                  src={dlcPortrait || getPortraitUrl(selectedChar.portraitKey)}
                  alt={selectedChar.label}
                />
                <div className="r-preview-sprite-box">
                  <img src={selectedChar.sprite} alt={selectedChar.label} />
                  <span>{selectedChar.label}</span>
                </div>

                <div className="orig-mini-label">Danh tính nhanh</div>
                <div className="orig-inline-name-box">
                  <input
                    className="r-input"
                    placeholder="Họ"
                    value={surname}
                    maxLength={12}
                    onChange={(e) => setSurname(e.target.value)}
                  />
                  <input
                    className="r-input"
                    placeholder="Tên"
                    value={givenName}
                    maxLength={16}
                    onChange={(e) => setGivenName(e.target.value)}
                  />
                </div>

                <div className="orig-mini-label">Ngoại hình chuẩn</div>
                <div className="r-chip-grid">
                  {APPEARANCES.map((a, idx) => (
                    <button
                      key={a.id}
                      type="button"
                      className={`r-chip ${!dlcPortrait && idx === charIdx ? 'active' : ''}`}
                      onClick={() => { setCharIdx(idx); setDlcPortrait(null); }}
                    >
                      {a.label}
                    </button>
                  ))}
                </div>

                {dlcSystem.isEnabled('dlc3') && dlc3Portraits.length > 0 && (
                  <>
                    <div className="orig-mini-label" style={{ marginTop: 8 }}>★ Chân dung mở rộng (DLC 3)</div>
                    <div className="orig-dlc3-thumbs">
                      {dlc3Portraits.slice(0, 10).map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          className={`orig-dlc3-thumb ${dlcPortrait === p.image ? 'active' : ''}`}
                          onClick={() => setDlcPortrait(p.image)}
                          title={p.name}
                        >
                          <img src={p.image} alt={p.name} />
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>

              <div className="r-box orig-create-mid">
                <div className="orig-wudui-head">
                  <h3>Ngũ Đại Thuộc Tính</h3>
                  <button type="button" className="btn btn-sm btn-accent" onClick={rollAttributes}>
                    🎲 Tung Ngũ Duy
                  </button>
                </div>
                <p className="r-muted" style={{ fontSize: 12, marginBottom: 8 }}>
                  Điểm tự do: <strong style={{ color: '#ffe088' }}>{freePts}</strong> · Giới hạn {maxAttrCap} · Khóa tối đa 3 dòng ({lockedAttrs.size}/3)
                </p>
                <div className="orig-create-attrs">
                  {(Object.keys(ATTRIBUTE_LABELS) as Array<keyof FiveAttributes>).map((k) => {
                    const isLocked = lockedAttrs.has(k);
                    return (
                      <div key={k} className="orig-create-attr-row" title={ATTRIBUTE_LABELS[k].tip}>
                        <div className="orig-attr-name">
                          <button
                            type="button"
                            className={`orig-lock-btn ${isLocked ? 'locked' : ''}`}
                            onClick={() => toggleAttrLock(k)}
                            title={isLocked ? 'Bỏ khóa khi tung ngẫu nhiên' : 'Khóa chỉ số này khi tung ngẫu nhiên'}
                          >
                            {isLocked ? '🔒' : '🔓'}
                          </button>
                          <span>{ATTRIBUTE_LABELS[k].label}</span>
                        </div>
                        <div className="orig-attr-ctrl">
                          <button type="button" className="btn btn-sm" onClick={() => adjustAttr(k, -1)}>−</button>
                          <strong>{attrs[k]}</strong>
                          <button type="button" className="btn btn-sm" onClick={() => adjustAttr(k, 1)}>+</button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <h3 style={{ marginTop: 12 }}>Binh Khí Xuất Thân</h3>
                <div className="orig-weapon-chips">
                  {(Object.keys(WEAPON_MASTERY_LABELS) as Array<keyof WeaponMasteries>).map((wk) => (
                    <button
                      key={wk}
                      type="button"
                      className={`r-chip ${weaponFocus === wk ? 'active' : ''}`}
                      onClick={() => setWeaponFocus(wk)}
                    >
                      {WEAPON_MASTERY_LABELS[wk]}
                    </button>
                  ))}
                </div>
                <div className="orig-origin-note">
                  <span>Võ công khởi đầu: <strong>{originInfo.kungfu}</strong></span>
                  <span>Binh khí: <strong>{originInfo.weapon}</strong></span>
                </div>
              </div>

              <div className="r-box orig-create-right">
                <div className="orig-wudui-head">
                  <div>
                    <h3>Thiên Phú Bẩm Sinh ({chosenTraitObjs.length} đã chọn)</h3>
                    <div className="orig-trait-budget-bar">
                      <span>Điểm Thiên Phú còn: <strong className={remainingTraitPoints < 5 ? 'warn' : 'ok'}>{remainingTraitPoints}</strong> / {totalTraitBudget}đ</span>
                      <small>(Chọn thoải mái không giới hạn số lượng miễn còn đủ điểm · Thành tựu +{achBonusPoints}đ)</small>
                    </div>
                  </div>
                  <div className="orig-trait-mode-switch">
                    <button
                      type="button"
                      className={`btn btn-sm ${traitMode === 'library' ? 'active' : ''}`}
                      onClick={() => setTraitMode('library')}
                    >
                      📜 Chọn theo điểm
                    </button>
                    <button
                      type="button"
                      className={`btn btn-sm ${traitMode === 'roll' ? 'active' : ''}`}
                      onClick={() => setTraitMode('roll')}
                    >
                      🎲 Tung ngẫu nhiên
                    </button>
                  </div>
                </div>

                {traitMode === 'roll' ? (
                  <>
                    <div className="orig-roll-toolbar">
                      <span className="r-muted">Chỉ tung trong {availablePool.length} thiên phú đã mở khóa · Khóa tối đa 3 ({lockedTraits.size}/3)</span>
                      <button type="button" className="btn btn-sm btn-accent" onClick={rerollTraits}>
                        🎲 Tung lại 5 Thiên Phú
                      </button>
                    </div>
                    <div className="orig-create-traits-list roll-mode">
                      {rolledTraits.map((t) => {
                        const active = selectedTraits.includes(t.id);
                        const locked = lockedTraits.has(t.id);
                        const cantAfford = !active && remainingTraitPoints < t.cost;
                        const rm = RARITY_META[t.rarity] ?? RARITY_META[1];
                        return (
                          <div
                            key={t.id}
                            className={`r-trait-item authentic ${rm.cls} ${active ? 'active' : ''} ${cantAfford ? 'overbudget' : ''}`}
                          >
                            <div className="orig-trait-head" onClick={() => toggleTrait(t)}>
                              <span className={`orig-rarity-badge ${rm.cls}`}>{rm.label}</span>
                              <strong>{t.name}</strong>
                              <small className="orig-trait-cost">{t.cost}đ</small>
                              <button
                                type="button"
                                className={`orig-lock-btn ${locked ? 'locked' : ''}`}
                                onClick={(e) => { e.stopPropagation(); toggleTraitLock(t.id); }}
                                title={locked ? 'Bỏ khóa' : 'Khóa thiên phú này khi tung lại'}
                              >
                                {locked ? '🔒' : '🔓'}
                              </button>
                            </div>
                            <p className="orig-trait-desc" onClick={() => toggleTrait(t)}>{t.desc}</p>
                          </div>
                        );
                      })}
                    </div>
                  </>
                ) : (
                  <>
                    <div className="orig-lib-filters">
                      <button type="button" className={`btn btn-sm ${rarityFilter === 'avail' ? 'active' : ''}`} onClick={() => setRarityFilter('avail')}>
                        ✓ Sẵn có ({availablePool.length})
                      </button>
                      <button type="button" className={`btn btn-sm ${rarityFilter === 'locked' ? 'active' : ''}`} onClick={() => setRarityFilter('locked')}>
                        🔒 Thành tựu ({lockedCount})
                      </button>
                      <button type="button" className={`btn btn-sm ${rarityFilter === 'all' ? 'active' : ''}`} onClick={() => setRarityFilter('all')}>
                        Tất cả ({allTraits.length})
                      </button>
                      <button type="button" className={`btn btn-sm ${rarityFilter === '3' ? 'active' : ''}`} onClick={() => setRarityFilter('3')}>
                        ★ Kim
                      </button>
                      <button type="button" className={`btn btn-sm ${rarityFilter === '2' ? 'active' : ''}`} onClick={() => setRarityFilter('2')}>
                        ◆ Tím
                      </button>
                      <button type="button" className={`btn btn-sm ${rarityFilter === '1' ? 'active' : ''}`} onClick={() => setRarityFilter('1')}>
                        ● Lam
                      </button>
                      <input
                        className="orig-search-input"
                        placeholder="Tìm thiên phú..."
                        value={traitQuery}
                        onChange={(e) => setTraitQuery(e.target.value)}
                      />
                    </div>
                    <div className="orig-create-traits-list">
                      {filteredLibrary.map((t) => {
                        const unlocked = isTraitUnlocked(t);
                        const active = selectedTraits.includes(t.id);
                        const cantAfford = unlocked && !active && remainingTraitPoints < t.cost;
                        const rm = RARITY_META[t.rarity] ?? RARITY_META[1];
                        return (
                          <button
                            key={t.id}
                            type="button"
                            disabled={!unlocked || cantAfford}
                            className={`r-trait-item authentic ${rm.cls} ${active ? 'active' : ''} ${!unlocked ? 'trait-locked' : ''} ${cantAfford ? 'overbudget' : ''}`}
                            onClick={() => toggleTrait(t)}
                          >
                            <div className="orig-trait-head">
                              <span className={`orig-rarity-badge ${rm.cls}`}>{rm.label}</span>
                              <strong>{!unlocked ? '🔒 ' : ''}{t.name}</strong>
                              <small className="orig-trait-cost">{t.cost}đ</small>
                            </div>
                            <small>{t.desc}</small>
                            {!unlocked && (
                              <div className="trait-unlock-hint">
                                🔒 Mở khóa khi đạt Thành tựu: <b>{t.unlockAchName || 'Thành tựu ẩn'}</b>
                                {t.unlockAchDesc ? ` — ${t.unlockAchDesc}` : ''}
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}

                <div className="orig-chosen-strip">
                  <span>Đã chọn ({usedTraitPoints}/{totalTraitBudget}đ):</span>
                  {chosenTraitObjs.length === 0 ? (
                    <small className="r-muted">Chưa chọn thiên phú nào</small>
                  ) : (
                    chosenTraitObjs.map((t) => {
                      const rm = RARITY_META[t.rarity] ?? RARITY_META[1];
                      return (
                        <button
                          key={t.id}
                          type="button"
                          className={`orig-chosen-pill ${rm.cls}`}
                          onClick={() => toggleTrait(t)}
                          title="Nhấn để bỏ chọn và hoàn điểm"
                        >
                          {t.name} ({t.cost}đ) ×
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            </div>

            <div className="r-create-foot">
              <button className="r-btn-ghost" onClick={() => setStep('diff')}>← Chọn Độ Khó</button>
              <button className="r-btn-primary" onClick={() => setStep('name')}>Đặt Danh Tính →</button>
            </div>
          </div>
        )}

        {/* STEP 3: Authentic RoleName (Surname + Given Name + Easter Egg Khoi nguyen) */}
        {step === 'name' && (
          <div className="orig-rolename-stage">
            <img
              className="r-preview-portrait"
              src={dlcPortrait || getPortraitUrl(selectedChar.portraitKey)}
              alt={selectedChar.label}
              style={{ width: 120, height: 120, margin: '0 auto 12px' }}
            />
            <h2>Xin hỏi thiếu hiệp tôn tính đại danh?</h2>
            <p className="r-muted" style={{ marginBottom: 10 }}>
              Độ khó: <strong style={{ color: '#ffe088' }}>{activeDiff.name}</strong> · Binh khí:{' '}
              <strong style={{ color: '#ffe088' }}>{WEAPON_MASTERY_LABELS[weaponFocus]} ({originInfo.kungfu})</strong>
            </p>
            <div className="orig-chosen-strip" style={{ justifyContent: 'center', marginBottom: 14 }}>
              {chosenTraitObjs.map((t) => {
                const rm = RARITY_META[t.rarity] ?? RARITY_META[1];
                return <span key={t.id} className={`orig-chosen-pill ${rm.cls}`}>{t.name} ({t.cost}đ)</span>;
              })}
            </div>

            <div className="orig-rolename-inputs">
              <label>
                <span>Họ</span>
                <input className="r-input" value={surname} maxLength={12} onChange={(e) => setSurname(e.target.value)} />
              </label>
              <label>
                <span>Tên</span>
                <input className="r-input" value={givenName} maxLength={16} onChange={(e) => setGivenName(e.target.value)} />
              </label>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  setSurname(SURNAMES[Math.floor(Math.random() * SURNAMES.length)]);
                  setGivenName(GIVEN_NAMES[Math.floor(Math.random() * GIVEN_NAMES.length)]);
                }}
              >
                🎲 Đổi tên
              </button>
            </div>

            {dlcSystem.isEnabled('dlc1') && (
              <label className="orig-fief-share-toggle">
                <input type="checkbox" checked={fiefShared} onChange={(e) => setFiefShared(e.target.checked)} />
                <span>
                  <strong>Chia sẻ tiến độ Gia Viên (DLC 1)</strong> — Giữ nguyên cấp công trình khi mở khóa Vô Danh Gia Viên
                </span>
              </label>
            )}

            <div className="r-create-foot" style={{ justifyContent: 'center', gap: 18 }}>
              <button className="r-btn-ghost" onClick={() => setStep('setup')}>← Chỉnh Thuộc Tính</button>
              <button className="r-btn-primary" onClick={finishCreate}>
                {isAdminName ? '👑 Xông Pha Giang Hồ (Admin Mode) →' : 'Xông Pha Giang Hồ →'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
