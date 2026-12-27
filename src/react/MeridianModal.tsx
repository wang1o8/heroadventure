import { confirmAction } from '../ui/confirmAction';
import { useState } from 'react';
import type { AcupointNodeDef, KungfuSystem } from '../core/kungfuSystem';
import { PartySidebar, type PartyMemberSummary } from './PartySidebar';

interface MeridianModalProps {
  kungfu: KungfuSystem;
  daoPoints: number;
  isAdmin: boolean;
  partyMembers: PartyMemberSummary[];
  petName?: string;
  petPortraitId?: string;
  onUnlockNode: (node: AcupointNodeDef) => void;
  onUnlockAllAdmin: () => void;
  onResetMeridians: () => void;
  onClose: () => void;
}

export function MeridianModal({
  kungfu,
  daoPoints,
  isAdmin,
  partyMembers,
  petName,
  petPortraitId,
  onUnlockNode,
  onUnlockAllAdmin,
  onResetMeridians,
  onClose,
}: MeridianModalProps) {
  const branches = kungfu.branches;
  const [branchId, setBranchId] = useState(branches[0]?.id ?? 'wind');
  const activeBranch = branches.find((b) => b.id === branchId) ?? branches[0];
  const [selectedNodeId, setSelectedNodeId] = useState<string>(activeBranch?.nodes[0]?.id ?? '');

  if (!activeBranch) {
    return (
      <div className="modal-backdrop panel-meridian" onClick={onClose}>
        <div className="r-panel-card" onClick={(e) => e.stopPropagation()}>
          <div className="modal-header">
            <h2>Võ Đạo & Kinh Mạch</h2>
            <button className="btn btn-icon" onClick={onClose}>×</button>
          </div>
          <p className="r-muted">Đang tải dữ liệu kinh mạch...</p>
        </div>
      </div>
    );
  }

  const selectedNode = activeBranch.nodes.find((n) => n.id === selectedNodeId) ?? activeBranch.nodes[0];
  const displayNodeName = (n: AcupointNodeDef) => {
    if (/^Huyệt\s+[a-z]+\d+$/i.test(n.name)) {
      const num = n.name.replace(/\D+/g, '');
      return `${n.big || n.isBig ? 'Đại Huyệt' : 'Tiểu Huyệt'} · ${activeBranch.short} #${num}`;
    }
    return n.name;
  };
  const unlockedCount = activeBranch.nodes.filter((n) => kungfu.unlockedAcupoints.has(n.id)).length;
  const totalUnlocked = kungfu.unlockedAcupoints.size;
  const brColor = activeBranch.color ?? '#e2be6c';

  // Use exact 3-way branching tree coordinates from AcupointData.json (xPct 6..88, yPct 22/50/78)
  const posOf = (n: AcupointNodeDef) => {
    if (typeof n.xPct === 'number' && typeof n.yPct === 'number') {
      return { x: (n.xPct / 100) * 680, y: (n.yPct / 100) * 340 };
    }
    return { x: 80, y: 170 };
  };

  const nodePos = new Map(activeBranch.nodes.map((n) => [n.id, posOf(n)]));
  const isOpened = selectedNode ? kungfu.unlockedAcupoints.has(selectedNode.id) : false;
  const canOpen = selectedNode ? kungfu.canUnlockNode(selectedNode) : false;
  const firstPrereqId = selectedNode?.prereqId || selectedNode?.parents?.[0];
  const prereqNode = firstPrereqId ? kungfu.getNodeById(firstPrereqId) : undefined;

  return (
    <div className="modal-backdrop panel-meridian" onClick={onClose}>
      <div className="r-panel-card orig-menu-shell" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>Võ Đạo · Lục Mạch Kinh Lạc</h2>
            <p className="modal-sub">
              {activeBranch.desc} · Đã thông {totalUnlocked}/84 huyệt · Nhận Điểm Võ Đạo khi Thăng cấp, Võ công Đại thành (Tầng 10) hoặc hoàn thành Thành tựu
            </p>
          </div>
          <div className="r-panel-head-right">
            <span className="pill">✦ {daoPoints} Điểm Võ Đạo</span>
            {isAdmin && (
              <button className="btn btn-sm btn-accent" onClick={onUnlockAllAdmin}>
                👑 [Admin] Thông toàn bộ 84 huyệt
              </button>
            )}
            <button
              className="btn btn-sm"
              disabled={totalUnlocked === 0}
              onClick={onResetMeridians}
              title="Hoàn trả toàn bộ Điểm Võ Đạo đã dùng"
            >
              Tẩy kinh mạch
            </button>
            <button className="btn btn-icon" onClick={onClose} aria-label="Đóng">×</button>
          </div>
        </div>

        <div className="orig-meridian-layout">
          <PartySidebar members={partyMembers} petName={petName} petPortraitId={petPortraitId} />

          <div className="r-box orig-meridian-main">
            <div className="orig-meridian-body">
              <div className="orig-jingmai-arc" role="tablist" aria-label="Lục Mạch Võ Đạo">
                {branches.map((br) => {
                  const active = br.id === activeBranch.id;
                  const count = br.nodes.filter((n) => kungfu.unlockedAcupoints.has(n.id)).length;
                  return (
                    <button
                      key={br.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      className={`orig-jm-wheel ${active ? 'active' : ''}`}
                      style={{ '--jm-color': br.color ?? '#e2be6c' } as React.CSSProperties}
                      onClick={() => {
                        setBranchId(br.id);
                        setSelectedNodeId(br.nodes[0]?.id ?? '');
                      }}
                    >
                      <strong>{br.short}</strong>
                      <small>{count}/{br.nodes.length}</small>
                    </button>
                  );
                })}
              </div>

              <div className="orig-meridian-stage">
                <div className="orig-meridian-banner">
                  <strong style={{ color: brColor }}>{activeBranch.short} · {activeBranch.title}</strong>
                  <span>
                    Trục chính (1→5) → Phân 3 nhánh (Thượng 6→8 · Trung 9→11 · Hạ 12→14) · Đã thông {unlockedCount}/{activeBranch.nodes.length}
                  </span>
                </div>

                <div className="orig-constellation-wrap">
                  <svg className="orig-constellation-svg" viewBox="0 0 680 340" preserveAspectRatio="xMidYMid meet">
                    {/* Branch guide labels */}
                    <text x="645" y="42" fill="#b49d78" fontSize="11" textAnchor="end">Nhánh Thượng</text>
                    <text x="645" y="138" fill="#b49d78" fontSize="11" textAnchor="end">Nhánh Trung</text>
                    <text x="645" y="236" fill="#b49d78" fontSize="11" textAnchor="end">Nhánh Hạ</text>

                    {/* Exact directed prerequisite edges */}
                    {activeBranch.nodes.map((n) => {
                      const parentIds = n.prereqId ? [n.prereqId] : (n.parents ?? []);
                      if (parentIds.length === 0) return null;
                      const to = nodePos.get(n.id);
                      if (!to) return null;
                      return parentIds.map((pid) => {
                        const from = nodePos.get(pid);
                        if (!from) return null;
                        const lit = kungfu.unlockedAcupoints.has(n.id) && kungfu.unlockedAcupoints.has(pid);
                        const nextAvail = !kungfu.unlockedAcupoints.has(n.id) && kungfu.unlockedAcupoints.has(pid);
                        return (
                          <line
                            key={`${pid}-${n.id}`}
                            x1={from.x}
                            y1={from.y}
                            x2={to.x}
                            y2={to.y}
                            stroke={lit ? brColor : nextAvail ? '#e2be6c' : '#584732'}
                            strokeWidth={lit ? 3.5 : nextAvail ? 2.4 : 1.8}
                            strokeDasharray={lit ? undefined : '5 4'}
                            opacity={lit ? 0.96 : nextAvail ? 0.85 : 0.45}
                          />
                        );
                      });
                    })}

                    {/* Acupoint nodes */}
                    {activeBranch.nodes.map((n) => {
                      const { x, y } = nodePos.get(n.id)!;
                      const opened = kungfu.unlockedAcupoints.has(n.id);
                      const unlockable = kungfu.canUnlockNode(n);
                      const sel = selectedNode?.id === n.id;
                      const isBig = Boolean(n.big || n.isBig);
                      const radius = isBig ? 17 : 12;
                      return (
                        <g
                          key={n.id}
                          className={`orig-acu-node ${opened ? 'opened' : unlockable ? 'avail' : 'locked'} ${sel ? 'selected' : ''}`}
                          onClick={() => setSelectedNodeId(n.id)}
                          style={{ cursor: 'pointer' }}
                        >
                          {sel && (
                            <circle cx={x} cy={y} r={radius + 6} fill="none" stroke="#ffe599" strokeWidth={2} />
                          )}
                          {unlockable && !opened && (
                            <circle cx={x} cy={y} r={radius + 4} fill="none" stroke={brColor} strokeWidth={1.5} strokeDasharray="3 3" />
                          )}
                          <circle
                            cx={x}
                            cy={y}
                            r={radius}
                            fill={opened ? brColor : unlockable ? '#2f271a' : '#181410'}
                            stroke={opened ? '#fff4cf' : unlockable ? brColor : '#5c4b37'}
                            strokeWidth={isBig ? 2.5 : 1.8}
                          />
                          <text
                            x={x}
                            y={y + 4}
                            textAnchor="middle"
                            fontSize={isBig ? 11 : 10}
                            fontWeight="700"
                            fill={opened ? '#1c130a' : unlockable ? '#fce7b2' : '#7d6c53'}
                          >
                            {n.num ?? ''}
                          </text>
                          {isBig && (
                            <text
                              x={x}
                              y={y + radius + 14}
                              textAnchor="middle"
                              fontSize="10.5"
                              fill={opened ? '#ffe69f' : '#cbb792'}
                            >
                              {displayNodeName(n).slice(0, 18)}
                            </text>
                          )}
                        </g>
                      );
                    })}
                  </svg>
                </div>

                {selectedNode && (
                  <div className="orig-meridian-detail">
                    <div>
                      <div className="orig-meridian-detail-head">
                        <strong>{displayNodeName(selectedNode)}</strong>
                        <span className="r-tag">{selectedNode.big || selectedNode.isBig ? 'Đại Huyệt' : 'Tiểu Huyệt'}</span>
                        <span className="r-tag">{selectedNode.branch ?? activeBranch.short}</span>
                      </div>
                      <p className="r-muted" style={{ margin: '4px 0' }}>{selectedNode.desc}</p>
                      <small style={{ color: '#9de5a8' }}>
                        Cộng thêm:{' '}
                        {[
                          selectedNode.bonus.maxHp ? `+${selectedNode.bonus.maxHp} Sinh lực` : '',
                          selectedNode.bonus.maxMp ? `+${selectedNode.bonus.maxMp} Nội lực` : '',
                          selectedNode.bonus.atk ? `+${selectedNode.bonus.atk} Công kích` : '',
                          selectedNode.bonus.def ? `+${selectedNode.bonus.def} Phòng ngự` : '',
                          selectedNode.bonus.spd ? `+${selectedNode.bonus.spd} Tốc độ` : '',
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </small>
                    </div>
                    <div className="orig-meridian-detail-act">
                      {isOpened ? (
                        <span className="r-tag">✓ Huyệt vị đã đả thông</span>
                      ) : !canOpen ? (
                        <span className="r-muted" style={{ color: '#e6a080' }}>
                          🔒 Cần đả thông huyệt trước: <strong>{prereqNode ? displayNodeName(prereqNode) : 'Huyệt trước'}</strong>
                        </span>
                      ) : (
                        <>
                          <span className="r-muted">Tiêu hao: <strong>{selectedNode.cost} Điểm Võ Đạo</strong></span>
                          <button
                            className="btn btn-accent"
                            disabled={daoPoints < selectedNode.cost}
                            onClick={() => confirmAction(`Dùng ${selectedNode.cost} điểm Võ đạo để lĩnh ngộ ${displayNodeName(selectedNode)}?`, () => onUnlockNode(selectedNode))}
                          >
                            {daoPoints >= selectedNode.cost
                              ? `Đả thông (-${selectedNode.cost} điểm)`
                              : 'Chưa đủ Điểm Võ Đạo'}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
