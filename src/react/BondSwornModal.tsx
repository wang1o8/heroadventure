import { useEffect, useState } from 'react';
import {
  BOND_TYPE_LABELS,
  BondType,
  SwornManager,
  UIBonds,
  UIRestoreRelation,
  loadBondsConfig,
} from '../systems/bondSystem';

export interface BondCandidate {
  id: string;
  name: string;
  favor: number;
}

export interface HostileTarget {
  id: string;
  type: 'npc' | 'faction';
  name: string;
  relationValue: number;
}

export interface BondSwornModalProps {
  initialTab?: 'bonds' | 'sworn' | 'restore';
  candidates: BondCandidate[];
  hostileTargets: HostileTarget[];
  silver: number;
  day: number;
  eloquenceLevel?: number;
  hasItem: (itemId: string, qty: number) => boolean;
  consumeItem: (itemId: string, qty: number) => boolean;
  deductSilver: (amount: number) => boolean;
  onApplyRelationDelta: (targetId: string, newValue: number) => void;
  uiBonds?: UIBonds;
  swornManager?: SwornManager;
  onClose: () => void;
}

export function BondSwornModal({
  initialTab = 'bonds',
  candidates,
  hostileTargets,
  silver,
  day,
  eloquenceLevel = 0,
  hasItem,
  consumeItem,
  deductSilver,
  onApplyRelationDelta,
  uiBonds: extBonds,
  swornManager: extSworn,
  onClose,
}: BondSwornModalProps) {
  const [bondsMgr] = useState(() => extBonds ?? new UIBonds());
  const [swornMgr] = useState(() => extSworn ?? new SwornManager());
  const [restoreMgr] = useState(() => new UIRestoreRelation());

  const [tab, setTab] = useState<'bonds' | 'sworn' | 'restore'>(initialTab);
  const [bondType, setBondType] = useState<BondType>(BondType.Marriage);
  const [selectedNpcId, setSelectedNpcId] = useState<string>(candidates[0]?.id ?? '');
  const [swornGroupName, setSwornGroupName] = useState('Nghĩa Kết Kim Lan');
  const [swornPickIds, setSwornPickIds] = useState<string[]>(() =>
    candidates[0] ? [candidates[0].id] : [],
  );
  const [wineId, setWineId] = useState<string>('38001');
  const [status, setStatus] = useState<string>('');
  const [, setTick] = useState(0);

  useEffect(() => {
    let alive = true;
    void loadBondsConfig()
      .then((cfg) => {
        if (!alive) return;
        bondsMgr.setConfig(cfg);
        swornMgr.setConfig(cfg);
        if (cfg.swornWines[0]) setWineId(cfg.swornWines[0].itemId);
        setTick((t) => t + 1);
      })
      .catch((err) => {
        if (alive) setStatus(String(err));
      });
    return () => {
      alive = false;
    };
  }, [bondsMgr, swornMgr]);

  const handleFormBond = () => {
    const npc = candidates.find((c) => c.id === selectedNpcId);
    if (!npc) return;
    const res = bondsMgr.formBond(npc.id, npc.name, bondType, npc.favor, day);
    setStatus(res.message);
    setTick((t) => t + 1);
  };

  const toggleSwornMember = (id: string) => {
    setSwornPickIds((prev) =>
      prev.includes(id)
        ? prev.filter((x) => x !== id)
        : prev.length < 4
          ? [...prev, id]
          : prev,
    );
  };

  const handleSwornCeremony = () => {
    const members = candidates.filter((c) => swornPickIds.includes(c.id));
    const res = swornMgr.performCeremony({
      groupName: swornGroupName,
      members,
      wineItemId: wineId,
      day,
      hasItem,
      consumeItem,
      uiBonds: bondsMgr,
    });
    setStatus(res.message);
    setTick((t) => t + 1);
  };

  const handleMediate = (t: HostileTarget) => {
    const res = restoreMgr.mediate({
      targetId: t.id,
      targetType: t.type,
      targetName: t.name,
      currentValue: t.relationValue,
      eloquenceLevel,
      getSilver: () => silver,
      deductSilver,
      applyRelationDelta: onApplyRelationDelta,
    });
    setStatus(res.message);
    setTick((k) => k + 1);
  };

  const wines = swornMgr.getWines();
  const incenseId = swornMgr.getRequiredIncenseId();

  return (
    <div data-guide="BondSworn" className="modal-backdrop" onClick={onClose}>
      <div className="r-panel-card orig-menu-shell" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>💞 Kết Duyên · Kết Bái · Hòa Giải Giang Hồ</h2>
            <p className="modal-sub">Nguyệt Lão Từ (5016) · Lễ Kết Bái Kim Lan · Điều Giải Quan Hệ</p>
          </div>
          <div className="r-panel-head-right">
            <span className="pill">💰 {silver} Bạc</span>
            <button type="button" className="btn btn-icon" onClick={onClose} aria-label="Đóng">×</button>
          </div>
        </div>

        <div className="rel-tools" style={{ marginBottom: 12 }}>
          <button type="button" className={`btn ${tab === 'bonds' ? 'active' : ''}`} onClick={() => setTab('bonds')}>
            💞 Kết Duyên (UIBonds · {bondsMgr.bonds.length})
          </button>
          <button type="button" className={`btn ${tab === 'sworn' ? 'active' : ''}`} onClick={() => setTab('sworn')}>
            🍶 Kết Bái Huynh Đệ (UISworn)
          </button>
          <button type="button" className={`btn ${tab === 'restore' ? 'active' : ''}`} onClick={() => setTab('restore')}>
            🕊 Hòa Giải Quan Hệ ({hostileTargets.length})
          </button>
        </div>

        {status && (
          <div className="r-box" style={{ marginBottom: 12, borderColor: '#c7a269', color: '#ffe3a8' }}>
            {status}
          </div>
        )}

        {tab === 'bonds' && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
            <div className="r-box">
              <h3>Thiết Lập Duyên Phận (4 Loại BondType)</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 10 }}>
                {([BondType.Marriage, BondType.Sworn, BondType.Master, BondType.Retainer] as BondType[]).map((bt) => (
                  <button
                    key={bt}
                    type="button"
                    className={`btn ${bondType === bt ? 'active btn-accent' : ''}`}
                    style={{ textAlign: 'left' }}
                    onClick={() => setBondType(bt)}
                  >
                    {BOND_TYPE_LABELS[bt]}
                  </button>
                ))}
              </div>
              <select
                value={selectedNpcId}
                onChange={(e) => setSelectedNpcId(e.target.value)}
                style={{ width: '100%', marginBottom: 10 }}
              >
                {candidates.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} (Hảo cảm: {c.favor})
                  </option>
                ))}
              </select>
              <button type="button" className="btn btn-accent" disabled={candidates.length === 0} onClick={handleFormBond}>
                ✨ Kết Lập Duyên Phận
              </button>
            </div>

            <div className="r-box">
              <h3>Duyên Phận Đã Kết ({bondsMgr.bonds.length})</h3>
              {bondsMgr.bonds.length === 0 ? (
                <p className="r-muted">Chưa kết duyên với nhân vật nào.</p>
              ) : (
                bondsMgr.bonds.map((b, i) => (
                  <div key={`${b.npcId}_${b.bondType}_${i}`} className="r-row-card" style={{ padding: 8, marginBottom: 6 }}>
                    <strong>{b.npcName}</strong> · <span className="r-tag">{BOND_TYPE_LABELS[b.bondType]}</span>
                    <small className="r-muted" style={{ marginLeft: 8 }}>Ngày {b.day}</small>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {tab === 'sworn' && (
          <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: 14 }}>
            <div className="r-box">
              <h3>Lễ Kết Bái Kim Lan</h3>
              <label style={{ display: 'block', marginBottom: 8 }}>
                Tên Nghĩa Kết:{' '}
                <input
                  type="text"
                  value={swornGroupName}
                  onChange={(e) => setSwornGroupName(e.target.value)}
                  style={{ width: 220, padding: '4px 8px' }}
                />
              </label>
              <p className="r-muted" style={{ fontSize: 12, marginBottom: 8 }}>
                Yêu cầu: Hương Nến Kết Nghĩa (#{incenseId}) + 1 bình rượu kết bái + Hảo cảm &gt;= 60.
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
                {candidates.map((c) => {
                  const picked = swornPickIds.includes(c.id);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      className={`btn btn-sm ${picked ? 'active btn-accent' : ''}`}
                      onClick={() => toggleSwornMember(c.id)}
                    >
                      {picked ? '✓ ' : ''}{c.name} ({c.favor})
                    </button>
                  );
                })}
              </div>
              <select value={wineId} onChange={(e) => setWineId(e.target.value)} style={{ width: '100%', marginBottom: 10 }}>
                {wines.map((w) => (
                  <option key={w.itemId} value={w.itemId}>
                    {w.name} — {w.buffName}
                  </option>
                ))}
              </select>
              <button type="button" className="btn btn-accent" onClick={handleSwornCeremony}>
                🍶 Dâng Hương Cắt Máu Ăn Thề
              </button>
            </div>

            <div className="r-box">
              <h3>Kim Lan Phổ</h3>
              {swornMgr.sworn ? (
                <div>
                  <strong style={{ fontSize: 16, color: '#f7dfa3' }}>{swornMgr.sworn.groupName}</strong>
                  <p style={{ marginTop: 6 }}>Huynh đệ: {swornMgr.sworn.memberNames.join(', ')}</p>
                  <p className="r-muted">Phúc duyên rượu thề: {swornMgr.sworn.wineBuffName}</p>
                </div>
              ) : (
                <p className="r-muted">Chưa lập Kim Lan Phổ.</p>
              )}
            </div>
          </div>
        )}

        {tab === 'restore' && (
          <div className="r-box">
            <h3>Điều Giải Thù Oán</h3>
            {hostileTargets.length === 0 ? (
              <p className="r-muted">Hiện không có NPC hay môn phái nào thù địch với bạn.</p>
            ) : (
              hostileTargets.map((t) => {
                const { silverCost, targetValueAfter } = restoreMgr.computeMediationCost(
                  t.type,
                  t.relationValue,
                  eloquenceLevel,
                );
                return (
                  <div
                    key={t.id}
                    className="r-row-card"
                    style={{ padding: 10, marginBottom: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
                  >
                    <div>
                      <strong>{t.name}</strong> ({t.type === 'faction' ? 'Môn Phái' : 'Nhân Vật'})
                      <div className="r-muted" style={{ fontSize: 12 }}>
                        Quan hệ hiện tại: {t.relationValue} → Sau hòa giải: {targetValueAfter}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm btn-accent"
                      disabled={silver < silverCost}
                      onClick={() => handleMediate(t)}
                    >
                      🕊 Hòa giải ({silverCost} Bạc)
                    </button>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
    </div>
  );
}
