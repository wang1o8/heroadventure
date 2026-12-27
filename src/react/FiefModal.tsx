import { useEffect, useMemo, useState } from 'react';
import type { DlcId, DlcSystem } from '../core/dlcSystem';
import {
  FIEF_CARETAKER_SCENES,
  FIEF_CHORE_OPTIONS,
  FiefSharedData,
  MAX_GARRISON_PER_BUILDING,
  MAX_SHARED_EQUIP,
  MAX_SHARED_KUNGFU,
  type FiefCaretakerState,
  type FiefExtendedConfig,
  type SharedEquipEntry,
  type SharedKungfuEntry,
} from '../core/fiefSharedData';
import type { DlcPackDef, FiefBuildingDef } from '../core/gameCatalogs';
import { RARITY_NAMES } from '../core/kungfuSystem';
import type { ItemDef } from '../core/playerState';
import { getPortraitUrl } from '../core/portraitResolver';

export interface FiefPartyCandidate {
  id: string;
  rawName?: string;
  name: string;
  portraitId?: string;
  title?: string;
}

export interface FiefKungfuCandidate {
  id: string;
  name: string;
  category: string;
  rarity: number;
  level: number;
  icon?: string | null;
  desc?: string;
}

interface FiefModalProps {
  dlcSystem: DlcSystem;
  dlcs: DlcPackDef[];
  fiefUnlocked: boolean;
  fame: number;
  silver: number;
  day: number;
  isAdmin?: boolean;
  fiefShared?: boolean;
  sharedData?: FiefSharedData;
  fiefExtended?: FiefExtendedConfig | null;
  partyMembers?: FiefPartyCandidate[];
  inventoryItems?: Array<{ item: ItemDef; qty: number }>;
  learnedKungfu?: FiefKungfuCandidate[];
  onUpgradeBuilding: (b: FiefBuildingDef, cost: number) => void;
  onHarvest: () => void;
  onToggleDlc: (id: DlcId) => void;
  onTravel: (mapId: string) => void;
  onDepositEquip?: (item: ItemDef) => void;
  onWithdrawEquip?: (entry: SharedEquipEntry) => void;
  onDepositKungfu?: (kf: FiefKungfuCandidate) => void;
  onWithdrawKungfu?: (entry: SharedKungfuEntry) => void;
  onCaretakerRewardSilver?: (amount: number, desc: string) => void;
  onClose: () => void;
}

let cachedFiefExtended: FiefExtendedConfig | null = null;

export function FiefModal({
  dlcSystem,
  dlcs,
  fiefUnlocked,
  fame,
  silver,
  day,
  isAdmin = false,
  fiefShared,
  sharedData: externalSharedData,
  fiefExtended: externalFiefExtended,
  partyMembers = [],
  inventoryItems = [],
  learnedKungfu = [],
  onUpgradeBuilding,
  onHarvest,
  onToggleDlc,
  onTravel,
  onDepositEquip,
  onWithdrawEquip,
  onDepositKungfu,
  onWithdrawKungfu,
  onCaretakerRewardSilver,
  onClose,
}: FiefModalProps) {
  const [tab, setTab] = useState<'fief' | 'garrison' | 'vault' | 'caretaker' | 'dlc'>('fief');
  const [vaultSub, setVaultSub] = useState<'equip' | 'kungfu'>('equip');
  const [selectedBuildingId, setSelectedBuildingId] = useState<string>('fief_1');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [, setLocalTick] = useState(0);

  const shared = useMemo(() => externalSharedData ?? new FiefSharedData(), [externalSharedData]);
  const [fiefExtended, setFiefExtended] = useState<FiefExtendedConfig | null>(
    () => externalFiefExtended ?? cachedFiefExtended,
  );

  useEffect(() => {
    if (externalFiefExtended) {
      setFiefExtended(externalFiefExtended);
      return;
    }
    if (cachedFiefExtended) return;
    let alive = true;
    void fetch('./data/systems/fief_extended.json')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: FiefExtendedConfig | null) => {
        if (!alive || !data) return;
        cachedFiefExtended = data;
        setFiefExtended(data);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [externalFiefExtended]);

  const buildings = dlcSystem.getBuildings();
  const bonus = dlcSystem.getTotalFiefBonus();
  const isSharedEnabled = fiefShared ?? dlcSystem.fiefShared;
  const canHarvest = fiefUnlocked && dlcSystem.lastHarvestDay < day && dlcSystem.isEnabled('dlc1');

  const garrisonEval = useMemo(() => {
    return shared.evaluateGarrisonBonuses(
      dlcSystem.fiefLevels,
      fiefExtended,
      (npcId) => partyMembers.find((m) => m.id === npcId),
    );
  }, [shared, dlcSystem.fiefLevels, fiefExtended, partyMembers, tab]);

  const activeBuilding = buildings.find((b) => b.id === selectedBuildingId) ?? buildings[0];

  const handleAssignGarrison = (buildingId: string, npcId: string) => {
    const res = shared.assignMemberToBuilding(buildingId, npcId, MAX_GARRISON_PER_BUILDING);
    setStatusMsg(res.ok ? 'Đã phái đồng đội trấn thủ công trình Gia Viên!' : (res.reason ?? 'Không thể trấn thủ.'));
    setLocalTick((t) => t + 1);
  };

  const handleRemoveGarrison = (buildingId: string, npcId: string) => {
    shared.removeMemberFromBuilding(buildingId, npcId);
    setStatusMsg('Đã rút đồng đội khỏi vị trí trấn thủ.');
    setLocalTick((t) => t + 1);
  };

  const handleDepositEquip = (item: ItemDef) => {
    if (!isSharedEnabled) {
      setStatusMsg('Chế độ Gia Viên dùng chung (fiefShared) đang tắt ở lượt chơi này.');
      setLocalTick((t) => t + 1);
      return;
    }
    if (shared.equips.length >= MAX_SHARED_EQUIP) {
      setStatusMsg(`Kho trang bị dùng chung đã đầy (tối đa ${MAX_SHARED_EQUIP} món).`);
      setLocalTick((t) => t + 1);
      return;
    }
    if (onDepositEquip) {
      onDepositEquip(item);
      setStatusMsg(`Đã cất 【${item.name}】 vào Kho Dùng Chung (giữ qua nhiều lượt chơi)!`);
    } else {
      const res = shared.depositEquip(
        {
          itemId: item.id,
          name: item.name,
          slot: item.slot ?? item.petSlot,
          rarityTier: item.rarityTier ?? 0,
          image: item.image,
          desc: item.desc,
        },
        isSharedEnabled,
      );
      setStatusMsg(
        res.ok
          ? `Đã cất 【${item.name}】 vào Kho Dùng Chung (giữ qua nhiều lượt chơi)!`
          : (res.reason ?? 'Không thể cất trang bị.'),
      );
    }
    setLocalTick((t) => t + 1);
  };

  const handleWithdrawEquip = (idx: number) => {
    const entry = shared.equips[idx];
    if (!entry) return;
    if (onWithdrawEquip) {
      onWithdrawEquip(entry);
      setStatusMsg(`Đã lấy 【${entry.name}】 từ Kho Dùng Chung vào hành nang!`);
    } else {
      const removed = shared.withdrawEquip(idx);
      if (removed) {
        setStatusMsg(`Đã lấy 【${removed.name}】 từ Kho Dùng Chung vào hành nang!`);
      }
    }
    setLocalTick((t) => t + 1);
  };

  const handleDepositKungfu = (kf: FiefKungfuCandidate) => {
    if (!isSharedEnabled) {
      setStatusMsg('Chế độ Gia Viên dùng chung (fiefShared) đang tắt ở lượt chơi này.');
      setLocalTick((t) => t + 1);
      return;
    }
    if (shared.kungfus.length >= MAX_SHARED_KUNGFU) {
      setStatusMsg(`Tàng Kinh Các dùng chung đã đầy (tối đa ${MAX_SHARED_KUNGFU} bí tịch).`);
      setLocalTick((t) => t + 1);
      return;
    }
    if (shared.kungfus.some((k) => k.kungfuId === kf.id)) {
      setStatusMsg(`【${kf.name}】 đã có trong kho dùng chung.`);
      setLocalTick((t) => t + 1);
      return;
    }
    if (onDepositKungfu) {
      onDepositKungfu(kf);
      setStatusMsg(`Đã lưu truyền bí tịch 【${kf.name}】 vào Tàng Kinh Các dùng chung!`);
    } else {
      const res = shared.depositKungfu(
        {
          kungfuId: kf.id,
          name: kf.name,
          category: kf.category,
          rarity: kf.rarity,
          level: kf.level,
          icon: kf.icon,
          desc: kf.desc,
        },
        isSharedEnabled,
      );
      setStatusMsg(
        res.ok
          ? `Đã lưu truyền bí tịch 【${kf.name}】 vào Tàng Kinh Các dùng chung!`
          : (res.reason ?? 'Không thể lưu bí tịch.'),
      );
    }
    setLocalTick((t) => t + 1);
  };

  const handleWithdrawKungfu = (idx: number) => {
    const entry = shared.kungfus[idx];
    if (!entry) return;
    if (onWithdrawKungfu) {
      onWithdrawKungfu(entry);
      setStatusMsg(`Đã lĩnh hội lại bí tịch 【${entry.name}】 từ Tàng Kinh Các!`);
    } else {
      const removed = shared.withdrawKungfu(idx);
      if (removed) {
        setStatusMsg(`Đã lĩnh hội lại bí tịch 【${removed.name}】 từ Tàng Kinh Các!`);
      }
    }
    setLocalTick((t) => t + 1);
  };

  const equipCandidates = inventoryItems.filter(
    (e) => e.qty > 0 && (e.item.type === 'equipment' || e.item.category === 'equipment'),
  );

  return (
    <div className="modal-backdrop panel-fief" onClick={onClose}>
      <div className="r-panel-card orig-menu-shell" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>Vô Danh Gia Viên & Nội Dung DLC</h2>
            <p className="modal-sub">
              {fiefUnlocked
                ? `Phồn vinh: ${bonus.fiefScore + garrisonEval.totalScore} · Cộng hưởng: +${bonus.maxHp} HP · +${bonus.maxMp} MP · +${bonus.atk} ATK · +${bonus.def} DEF · +${bonus.dailySilver} Bạc/ngày`
                : 'Gia Viên mở khóa theo tiến độ giang hồ chuẩn (Hồi II / Đại Lương Thành / Danh vọng ≥ 3)'}
            </p>
          </div>
          <div className="r-panel-head-right">
            <span className="pill">💰 {silver} Bạc</span>
            <button className="btn btn-icon" onClick={onClose} aria-label="Đóng">×</button>
          </div>
        </div>

        <div className="rel-tools">
          <button className={`btn ${tab === 'fief' ? 'active' : ''}`} onClick={() => setTab('fief')}>
            {fiefUnlocked ? '🏡 Kiến Thiết (DLC 1)' : '🔒 Vô Danh Gia Viên'}
          </button>
          {fiefUnlocked && (
            <>
              <button className={`btn ${tab === 'garrison' ? 'active' : ''}`} onClick={() => setTab('garrison')}>
                🛡 Trấn Thủ ({shared.getAllGarrisonedNpcIds().length})
              </button>
              <button className={`btn ${tab === 'vault' ? 'active' : ''}`} onClick={() => setTab('vault')}>
                📦 Kho Dùng Chung ({shared.equips.length}/{MAX_SHARED_EQUIP} · {shared.kungfus.length}/{MAX_SHARED_KUNGFU})
              </button>
              <button className={`btn ${tab === 'caretaker' ? 'active' : ''}`} onClick={() => setTab('caretaker')}>
                🧹 Quản Gia (500..508)
              </button>
            </>
          )}
          <button className={`btn ${tab === 'dlc' ? 'active' : ''}`} onClick={() => setTab('dlc')}>
            Quản Lý {dlcs.length} Gói DLC ({dlcSystem.activeCount()}/{dlcs.length})
          </button>
          {fiefUnlocked && dlcSystem.isEnabled('dlc1') && (
            <button className="btn btn-accent" onClick={() => { onClose(); onTravel('500'); }}>
              → Về cảnh Gia Viên (Map 500)
            </button>
          )}
          {(fiefUnlocked || isAdmin) && dlcSystem.isEnabled('dlc2') && (
            <button className="btn" onClick={() => { onClose(); onTravel('2150'); }}>
              → Cửu Lưu Môn (DLC 2)
            </button>
          )}
          {(fiefUnlocked || isAdmin) && dlcSystem.isEnabled('dlc4') && (
            <button className="btn" onClick={() => { onClose(); onTravel('20500'); }}>
              → Hoàng Mộc Cảng (DLC 4)
            </button>
          )}
        </div>

        {statusMsg && (
          <div className="r-box" style={{ marginBottom: 10, padding: '8px 12px', borderColor: '#d9b466' }}>
            <small>{statusMsg}</small>
          </div>
        )}

        {tab !== 'dlc' && !fiefUnlocked && (
          <div className="r-box fief-locked-box">
            <div className="fief-lock-icon">🏯</div>
            <h3>Vô Danh Gia Viên chưa mở khóa!</h3>
            <p className="r-muted" style={{ maxWidth: 560, margin: '8px auto 14px', lineHeight: 1.65 }}>
              Theo đúng cốt truyện bản gốc <strong>Đại Hiệp Lập Chí Truyện (DLC 1: Thư Sinh Đắc Chí)</strong>,
              thiếu hiệp mới chân ướt chân ráo rời khỏi Miếu Hoang chưa sở hữu địa khế Gia Viên.
            </p>
            <div className="fief-unlock-checklist">
              <div className="fief-req-item">
                <span>1</span>
                <div>
                  <strong>Hoàn thành Hồi I hoặc đặt chân tới Đại Lương Thành</strong>
                  <small>Nhận địa khế Gia Viên tại Vô Danh Địa Khu / Đại Lương Thành</small>
                </div>
              </div>
              <div className="fief-req-item">
                <span>2</span>
                <div>
                  <strong>Hoặc đạt Danh Vọng Giang Hồ ≥ 3</strong>
                  <small>Hiện tại: <b>{fame} / 3</b> Danh vọng (nhận treo thưởng tại Nha Môn hoặc hành hiệp trượng nghĩa)</small>
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === 'fief' && fiefUnlocked && (
          <>
            <div className="r-box orig-fief-banner">
              <div>
                <h3>Thu Hoạch Gia Viên · Ngày {day}</h3>
                <p className="r-muted">
                  Mỗi ngày có thể về Gia Viên thu hoạch +{Math.max(50, bonus.dailySilver)} Bạc, hồi đầy Thể lực & Tâm tình và lĩnh ngộ +1 Điểm Võ Đạo (khi Ngộ Đạo Bi ≥ Lv.1).
                </p>
              </div>
              <button className="btn btn-accent" disabled={!canHarvest} onClick={onHarvest}>
                {canHarvest ? `Thu hoạch ngày ${day}` : 'Hôm nay đã thu hoạch'}
              </button>
            </div>

            <div className="book-grid">
              {buildings.map((b) => {
                const lv = dlcSystem.getBuildingLevel(b.id);
                const cost = dlcSystem.getUpgradeCost(b);
                const maxed = lv >= b.maxLevel;
                const assignedCount = shared.getBuildingGarrison(b.id).length;
                return (
                  <section key={b.id} className={`r-box orig-fief-card ${lv > 0 ? 'built' : ''}`}>
                    <div className="r-row-title">
                      <h3>{b.name}</h3>
                      <span className="r-tag">Lv.{lv} / {b.maxLevel}</span>
                    </div>
                    <p>{b.desc}</p>
                    <small className="r-muted">
                      Trấn thủ: {assignedCount} đồng đội · Điểm công trình: {garrisonEval.buildingScores[b.id] ?? 0}
                    </small>
                    <div className="favor-bar" style={{ margin: '8px 0' }}>
                      <div className="favor-fill" style={{ width: `${(lv / b.maxLevel) * 100}%`, background: '#e7be62' }} />
                    </div>
                    <div className="orig-shop-foot">
                      <small>{maxed ? 'Đã kiến thiết tối đa' : `Nâng cấp: ${cost} Bạc`}</small>
                      <div style={{ display: 'flex', gap: 6 }}>
                        {b.toMapId && (
                          <button className="btn btn-sm" onClick={() => { onClose(); onTravel(b.toMapId); }}>
                            Vào cảnh
                          </button>
                        )}
                        <button
                          className="btn btn-sm btn-accent"
                          disabled={maxed || silver < cost}
                          onClick={() => onUpgradeBuilding(b, cost)}
                        >
                          {maxed ? 'Tối đa' : lv === 0 ? 'Xây dựng' : `Nâng Lv.${lv + 1}`}
                        </button>
                      </div>
                    </div>
                  </section>
                );
              })}
            </div>
          </>
        )}

        {tab === 'garrison' && fiefUnlocked && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <section className="r-box">
              <h3>Phái Đồng Đội Trấn Thủ</h3>
              <div className="rel-tools" style={{ padding: '6px 0' }}>
                {buildings.map((b) => (
                  <button
                    key={b.id}
                    className={`btn btn-sm ${activeBuilding?.id === b.id ? 'active' : ''}`}
                    onClick={() => setSelectedBuildingId(b.id)}
                  >
                    {b.name} ({shared.getBuildingGarrison(b.id).length})
                  </button>
                ))}
              </div>
              {activeBuilding && (
                <div>
                  <p className="r-muted" style={{ marginBottom: 8 }}>
                    <strong>{activeBuilding.name}</strong> (Lv.{dlcSystem.getBuildingLevel(activeBuilding.id)}) —
                    Đang trấn thủ: {shared.getBuildingGarrison(activeBuilding.id).length}/{MAX_GARRISON_PER_BUILDING}
                  </p>
                  <div className="garrison-grid">
                    {partyMembers.length === 0 ? (
                      <p className="r-muted">Chưa có đồng đội trong đội. Hãy kết giao và mời đồng đội (Hảo cảm ≥ 25) để phái về trấn thủ Gia Viên.</p>
                    ) : (
                      partyMembers.map((m) => {
                        const assignedHere = shared.getBuildingGarrison(activeBuilding.id).includes(m.id);
                        return (
                          <div key={m.id} className="r-row-card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '6px 10px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              {m.portraitId && (
                                <img src={getPortraitUrl(m.portraitId)} alt={m.name} style={{ width: 32, height: 32, borderRadius: 4, objectFit: 'cover' }} />
                              )}
                              <div>
                                <strong>{m.name}</strong>
                                {m.title && <small className="r-muted" style={{ display: 'block' }}>{m.title}</small>}
                              </div>
                            </div>
                            {assignedHere ? (
                              <button className="btn btn-sm" onClick={() => handleRemoveGarrison(activeBuilding.id, m.id)}>
                                Rút về
                              </button>
                            ) : (
                              <button className="btn btn-sm btn-accent" onClick={() => handleAssignGarrison(activeBuilding.id, m.id)}>
                                Phái trấn thủ
                              </button>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </section>

            <section className="r-box">
              <h3>Cộng Hưởng & Mốc Phồn Vinh ({garrisonEval.totalScore} điểm)</h3>
              <h4 style={{ marginTop: 8, color: '#f2d590' }}>Cộng hưởng Đồng đội ({garrisonEval.activeHelpers.length})</h4>
              {garrisonEval.activeHelpers.length === 0 ? (
                <p className="r-muted" style={{ fontSize: 12.5 }}>
                  Chưa kích hoạt cộng hưởng cặp đôi nào. Ví dụ trong bản gốc:{' '}
                  {fiefExtended?.npcHelpers.slice(0, 3).map((h) => h.name).join(', ') || 'Thích môn tình nghĩa, Đạo môn tình nghĩa, Kiếm Các tình nghĩa'}.
                </p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 10 }}>
                  {garrisonEval.activeHelpers.map((h) => (
                    <div key={h.uid} className="r-row-card done" style={{ padding: '6px 10px' }}>
                      <strong>★ {h.name}</strong>
                      <small style={{ display: 'block' }}>{h.desc}</small>
                    </div>
                  ))}
                </div>
              )}

              <h4 style={{ marginTop: 10, color: '#f2d590' }}>Mốc Phần Thưởng Điểm Gia Viên ({garrisonEval.unlockedPrizes.length})</h4>
              <div style={{ maxHeight: 210, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 5 }}>
                {(fiefExtended?.scorePrizes ?? []).slice(0, 14).map((p) => {
                  const unlocked = garrisonEval.unlockedPrizes.some((u) => u.uid === p.uid);
                  return (
                    <div key={p.uid} className={`r-row-card ${unlocked ? 'done' : ''}`} style={{ padding: '5px 8px', display: 'flex', justifyContent: 'space-between' }}>
                      <span>{p.desc || p.name}</span>
                      <span className="r-tag">{unlocked ? '✓ Đã mở' : `Mốc ${p.targetScore}`}</span>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        )}

        {tab === 'vault' && fiefUnlocked && (
          <div>
            <div className="r-box" style={{ marginBottom: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <strong>Kho Dùng Chung Liên Lượt Chơi (FiefSharedData)</strong>
                <p className="r-muted" style={{ margin: '2px 0 0', fontSize: 12.5 }}>
                  Lưu giữ tối đa {MAX_SHARED_EQUIP} trang bị (UIFiefEquip) và {MAX_SHARED_KUNGFU} bí tịch võ học (UIFiefKungfu) sang các lượt chơi mới.
                </p>
              </div>
              <span className="r-tag">{isSharedEnabled ? '✓ Đang bật Chia Sẻ Gia Viên' : '🔒 Chia sẻ đang tắt'}</span>
            </div>

            <div className="rel-tools" style={{ paddingTop: 0 }}>
              <button className={`btn btn-sm ${vaultSub === 'equip' ? 'active' : ''}`} onClick={() => setVaultSub('equip')}>
                UIFiefEquip · Trang bị ({shared.equips.length}/{MAX_SHARED_EQUIP})
              </button>
              <button className={`btn btn-sm ${vaultSub === 'kungfu' ? 'active' : ''}`} onClick={() => setVaultSub('kungfu')}>
                UIFiefKungfu · Bí tịch ({shared.kungfus.length}/{MAX_SHARED_KUNGFU})
              </button>
            </div>

            {vaultSub === 'equip' ? (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <section className="r-box">
                  <h3>Trong Kho Dùng Chung ({shared.equips.length}/{MAX_SHARED_EQUIP})</h3>
                  {shared.equips.length === 0 ? (
                    <p className="r-muted">Kho dùng chung chưa có trang bị nào.</p>
                  ) : (
                    shared.equips.map((e, idx) => (
                      <div key={`${e.itemId}-${idx}`} className="r-row-card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 10px', marginBottom: 6 }}>
                        <div>
                          <strong>{e.name}</strong>
                          <span className={`r-tag rar-badge-${e.rarityTier}`} style={{ marginLeft: 8 }}>{RARITY_NAMES[e.rarityTier] ?? 'Đinh'}</span>
                        </div>
                        <button className="btn btn-sm btn-accent" onClick={() => handleWithdrawEquip(idx)}>Lấy ra</button>
                      </div>
                    ))
                  )}
                </section>
                <section className="r-box">
                  <h3>Trang Bị Trong Hành Nang ({equipCandidates.length})</h3>
                  {equipCandidates.length === 0 ? (
                    <p className="r-muted">Hãy tháo trang bị hoặc mở rương để có đồ cất vào kho dùng chung.</p>
                  ) : (
                    equipCandidates.slice(0, 20).map(({ item, qty }) => (
                      <div key={item.id} className="r-row-card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 10px', marginBottom: 6 }}>
                        <div>
                          <strong>{item.name}</strong> <small className="r-muted">×{qty}</small>
                        </div>
                        <button
                          className="btn btn-sm"
                          disabled={!isSharedEnabled || shared.equips.length >= MAX_SHARED_EQUIP}
                          onClick={() => handleDepositEquip(item)}
                        >
                          Cất vào kho
                        </button>
                      </div>
                    ))
                  )}
                </section>
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <section className="r-box">
                  <h3>Tàng Kinh Các Dùng Chung ({shared.kungfus.length}/{MAX_SHARED_KUNGFU})</h3>
                  {shared.kungfus.length === 0 ? (
                    <p className="r-muted">Chưa lưu bí tịch nào qua các lượt chơi.</p>
                  ) : (
                    shared.kungfus.map((k, idx) => (
                      <div key={`${k.kungfuId}-${idx}`} className="r-row-card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 10px', marginBottom: 6 }}>
                        <div>
                          <strong>{k.name}</strong> <small className="r-muted">Tầng {k.level}</small>
                        </div>
                        <button className="btn btn-sm btn-accent" onClick={() => handleWithdrawKungfu(idx)}>Lĩnh hội</button>
                      </div>
                    ))
                  )}
                </section>
                <section className="r-box">
                  <h3>Võ Học Đã Lĩnh Ngộ ({learnedKungfu.length})</h3>
                  {learnedKungfu.length === 0 ? (
                    <p className="r-muted">Chưa có võ học để lưu truyền.</p>
                  ) : (
                    learnedKungfu.slice(0, 20).map((kf) => (
                      <div key={kf.id} className="r-row-card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 10px', marginBottom: 6 }}>
                        <div>
                          <strong>{kf.name}</strong> <small className="r-muted">Tầng {kf.level}</small>
                        </div>
                        <button
                          className="btn btn-sm"
                          disabled={!isSharedEnabled || shared.kungfus.length >= MAX_SHARED_KUNGFU}
                          onClick={() => handleDepositKungfu(kf)}
                        >
                          Lưu bí tịch
                        </button>
                      </div>
                    ))
                  )}
                </section>
              </div>
            )}
          </div>
        )}

        {tab === 'caretaker' && fiefUnlocked && (
          <div className="book-grid">
            {FIEF_CARETAKER_SCENES.map((scene) => {
              const ct = shared.ensureCaretaker(scene.mapId);
              const collectedToday = ct.lastCollectDay >= day;
              return (
                <section key={scene.mapId} className="r-box orig-fief-card">
                  <div className="r-row-title">
                    <h3>{scene.caretakerName}</h3>
                    <span className="r-tag">Map {scene.mapId}</span>
                  </div>
                  <p style={{ marginBottom: 4 }}>
                    <strong>{scene.name}</strong> · {scene.role}
                  </p>
                  <small className="r-muted" style={{ display: 'block', marginBottom: 8 }}>
                    Thân mật: {ct.affection}/100 · Thu hoạch hôm nay: {collectedToday ? '✓ Đã nhận' : 'Chưa nhận'}
                  </small>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
                    <select
                      value={ct.chore}
                      onChange={(e) => {
                        shared.setCaretakerChore(scene.mapId, e.target.value as FiefCaretakerState['chore']);
                        setStatusMsg(`Đã giao việc cho ${scene.caretakerName}.`);
                        setLocalTick((t) => t + 1);
                      }}
                    >
                      {FIEF_CHORE_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>{opt.label} (+{opt.yieldSilver} Bạc/ngày)</option>
                      ))}
                    </select>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <button
                      className="btn btn-sm btn-accent"
                      disabled={collectedToday}
                      onClick={() => {
                        const res = shared.collectCaretakerYield(scene.mapId, day);
                        if (res.ok) {
                          onCaretakerRewardSilver?.(res.silver, res.desc);
                        }
                        setStatusMsg(res.desc);
                        setLocalTick((t) => t + 1);
                      }}
                    >
                      {collectedToday ? 'Đã thu hôm nay' : 'Thu sản vật'}
                    </button>
                    <button
                      className="btn btn-sm"
                      onClick={() => {
                        const aff = shared.talkOrGiftCaretaker(scene.mapId, 8);
                        setStatusMsg(`Đã thăm hỏi ${scene.caretakerName} (Thân mật → ${aff}/100).`);
                        setLocalTick((t) => t + 1);
                      }}
                    >
                      💬 Thăm hỏi (+8)
                    </button>
                    <button
                      className="btn btn-sm"
                      onClick={() => {
                        onClose();
                        onTravel(scene.mapId);
                      }}
                    >
                      Đi tới
                    </button>
                  </div>
                </section>
              );
            })}
          </div>
        )}

        {tab === 'dlc' && (
          <div className="book-grid ending-grid">
            {dlcs.map((d) => {
              const on = dlcSystem.isEnabled(d.id);
              return (
                <section key={d.id} className={`r-box orig-ending-card ${on ? 'complete' : ''}`}>
                  <img src={d.banners[0]} alt={d.name} className="orig-ending-cg" />
                  <div className="orig-ending-meta">
                    <div className="r-row-title">
                      <h3>{d.code} · {d.name}</h3>
                      <span className="r-tag">{on ? '✓ Kích hoạt' : 'Tắt'}</span>
                    </div>
                    <p>{d.desc}</p>
                    <button
                      className={`btn btn-sm ${on ? '' : 'btn-accent'}`}
                      style={{ marginTop: 8 }}
                      onClick={() => onToggleDlc(d.id)}
                    >
                      {on ? 'Tạm tắt gói này' : 'Kích hoạt ngay'}
                    </button>
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
