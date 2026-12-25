import { useEffect, useState } from 'react';
import type { HeroProfileSystem } from '../core/heroAttributes';
import type { PlayerState } from '../core/playerState';
import {
  BOUNTY_CITIES,
  BountyHunterManager,
  MAX_BOARD_TASK_NUM,
  type BountyTaskRecord,
  type BountyTurnInResult,
} from '../systems/bountySystem';

export interface BountyBoardModalProps {
  bountyManager: BountyHunterManager;
  player: PlayerState;
  heroProfile: HeroProfileSystem;
  initialCityMapId?: string;
  day: number;
  quarter: number;
  onAccepted?: (task: BountyTaskRecord) => void;
  onTurnedIn?: (task: BountyTaskRecord, result: BountyTurnInResult) => void;
  onTravelToTarget?: (mapId: string) => void;
  onClose: () => void;
}

export function BountyBoardModal({
  bountyManager,
  player,
  heroProfile,
  initialCityMapId = '20100',
  day,
  quarter,
  onAccepted,
  onTurnedIn,
  onTravelToTarget,
  onClose,
}: BountyBoardModalProps) {
  const [cityMapId, setCityMapId] = useState<string>(
    BOUNTY_CITIES.some((c) => c.cityMapId === initialCityMapId) ? initialCityMapId : '20100',
  );
  const [notice, setNotice] = useState<string | null>(null);
  const [, setTick] = useState(0);

  useEffect(() => {
    let alive = true;
    void bountyManager.loadCatalog().then(() => {
      if (!alive) return;
      bountyManager.syncDeliverProgress(player.inventory, (id) => player.getItem(id));
      setTick((t) => t + 1);
    });
    return () => {
      alive = false;
    };
  }, [bountyManager, player]);

  bountyManager.syncDeliverProgress(player.inventory, (id) => player.getItem(id));
  const activeTasks = bountyManager.getActiveTasks();
  const refreshSeed = day * 4 + Math.floor(quarter / 24);
  const boardTasks = bountyManager.getBoardTasks(cityMapId, refreshSeed, 9);
  const activeCity = BOUNTY_CITIES.find((c) => c.cityMapId === cityMapId) ?? BOUNTY_CITIES[0];

  const handleAccept = (task: BountyTaskRecord) => {
    const res = bountyManager.acceptTask(task.id, cityMapId, day);
    if (res.ok) {
      setNotice(`Đã tiếp nhận ủy thác: ${task.title}`);
      onAccepted?.(task);
    } else {
      setNotice(res.reason ?? 'Không thể nhận thêm ủy thác.');
    }
    setTick((t) => t + 1);
  };

  const handleTurnIn = (taskId: string) => {
    const def = bountyManager.getTaskDef(taskId);
    const res = bountyManager.turnInTask(taskId, cityMapId, player, heroProfile);
    if (res.ok && def) {
      setNotice(`Hoàn thành 【${def.title}】! +${res.rewardSilver} Bạc · +${res.rewardExp} EXP · +${res.rewardFame} Danh vọng`);
      onTurnedIn?.(def, res);
    } else {
      setNotice(res.reason ?? 'Chưa đủ điều kiện giao nộp.');
    }
    setTick((t) => t + 1);
  };

  return (
    <div className="modal-backdrop orig-dlc-modal" onClick={onClose}>
      <div className="r-panel-card orig-menu-shell" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>Bảng Treo Thưởng Nha Môn · {activeCity.cityName}</h2>
            <p className="modal-sub">
              Nhận ủy thác tại Nha Môn → Tiêu diệt mục tiêu / Thu thập vật phẩm → Quay lại Nha Môn giao nộp (Tối đa {MAX_BOARD_TASK_NUM} nhiệm vụ)
            </p>
          </div>
          <div className="r-panel-head-right">
            <span className="pill">📜 Đang nhận: {activeTasks.length}/{MAX_BOARD_TASK_NUM}</span>
            <button className="btn btn-icon" onClick={onClose} aria-label="Đóng">×</button>
          </div>
        </div>

        <div className="rel-tools">
          {BOUNTY_CITIES.map((c) => (
            <button
              key={c.cityMapId}
              className={`btn ${cityMapId === c.cityMapId ? 'active' : ''}`}
              onClick={() => { setCityMapId(c.cityMapId); setNotice(null); }}
            >
              🏛 {c.yamenName} ({bountyManager.getCityTasks(c.cityMapId).length})
            </button>
          ))}
        </div>

        {notice && (
          <div className="r-box" style={{ marginBottom: 10, padding: '8px 12px', borderColor: '#d9b466' }}>
            <small>{notice}</small>
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 340px', gap: 12 }}>
          <section className="r-box">
            <h3>Yết Thị Treo Thưởng ({activeCity.yamenName})</h3>
            {boardTasks.length === 0 ? (
              <p className="r-muted">Đang tải danh sách treo thưởng từ Nha Môn...</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 400, overflowY: 'auto' }}>
                {boardTasks.map((t) => {
                  const alreadyActive = bountyManager.isActive(t.id);
                  return (
                    <div key={t.id} className="r-row-card" style={{ padding: '8px 10px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <strong>{t.title}</strong>
                        <span className="r-tag">{t.rank}</span>
                      </div>
                      <p style={{ fontSize: 12.5, margin: '4px 0' }}>{t.desc}</p>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <small className="r-muted">
                          Thưởng: +{t.rewardSilver} Bạc · +{t.rewardExp} EXP · +{t.rewardFame} Danh vọng
                        </small>
                        <button
                          className="btn btn-sm btn-accent"
                          disabled={alreadyActive || activeTasks.length >= MAX_BOARD_TASK_NUM}
                          onClick={() => handleAccept(t)}
                        >
                          {alreadyActive ? '✓ Đã nhận' : 'Nhận ủy thác'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="r-box">
            <h3>Ủy Thác Đang Thực Hiện ({activeTasks.length}/{MAX_BOARD_TASK_NUM})</h3>
            {activeTasks.length === 0 ? (
              <p className="r-muted">Chưa nhận ủy thác nào. Chọn nhiệm vụ trên bảng Nha Môn để bắt đầu!</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {activeTasks.map((act) => {
                  const def = bountyManager.getTaskDef(act.taskId);
                  if (!def) return null;
                  const ready = act.status === 'ready_turnin';
                  const sameCity = act.cityId === cityMapId;
                  const cityLabel = BOUNTY_CITIES.find((c) => c.cityMapId === act.cityId)?.yamenName ?? act.cityId;
                  return (
                    <div key={act.taskId} className={`r-row-card ${ready ? 'done' : ''}`} style={{ padding: '8px 10px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <strong>{def.title}</strong>
                        <span className="r-tag">{act.progress}/{act.target}</span>
                      </div>
                      <small className="r-muted" style={{ display: 'block', margin: '4px 0' }}>
                        Nơi giao nộp: {cityLabel}
                        {act.targetMapId && def.taskType !== 'deliver' ? ` · Khu vực mục tiêu: Map ${act.targetMapId}` : ''}
                      </small>
                      <div className="favor-bar" style={{ marginBottom: 6 }}>
                        <div className="favor-fill" style={{ width: `${Math.min(100, (act.progress / act.target) * 100)}%`, background: ready ? '#72cf8d' : '#e0b861' }} />
                      </div>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        {ready ? (
                          <button
                            className="btn btn-sm btn-accent"
                            disabled={!sameCity}
                            onClick={() => handleTurnIn(act.taskId)}
                          >
                            {sameCity ? '✓ Giao Nộp Nhận Thưởng' : `Về ${cityLabel} nộp`}
                          </button>
                        ) : (
                          act.targetMapId &&
                          def.taskType !== 'deliver' &&
                          onTravelToTarget && (
                            <button
                              className="btn btn-sm"
                              onClick={() => { onClose(); onTravelToTarget(act.targetMapId!); }}
                            >
                              → Tới Map {act.targetMapId}
                            </button>
                          )
                        )}
                        <button
                          className="btn btn-sm"
                          onClick={() => {
                            bountyManager.abandonTask(act.taskId);
                            setNotice(`Đã hủy ủy thác ${def.title}.`);
                            setTick((t) => t + 1);
                          }}
                        >
                          Hủy bỏ
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
