import { useEffect, useState } from 'react';
import {
  PagodaManager,
  loadPagodaConfig,
  type PagodaBuffCard,
  type PagodaDifficulty,
} from '../systems/pagodaSystem';

export interface PagodaModalProps {
  manager?: PagodaManager;
  onStartFloorBattle: (payload: {
    battleId: string;
    floor: number;
    difficulty: PagodaDifficulty;
    bossBuffIds: number[];
    playerBuffs: PagodaBuffCard[];
    onBattleComplete: (won: boolean) => void;
  }) => void;
  onGrantItem: (itemId: string, qty?: number) => void;
  onClose: () => void;
}

const DIFF_LABELS: Array<{ diff: PagodaDifficulty; name: string; desc: string }> = [
  { diff: 0, name: 'Thường (Cơ Bản)', desc: 'Thích hợp hiệp khách mới bước vào Thông Thiên Tháp.' },
  { diff: 1, name: 'Khó (Cao Thủ)', desc: 'Địch tăng thuộc tính & thêm 1 tầng Buff Boss, thưởng Thông Thiên Tệ x1.5.' },
  { diff: 2, name: 'Địa Ngục (Tuyệt Đỉnh)', desc: 'Địch tinh anh hung hãn +2 Buff Boss, thưởng Thông Thiên Tệ x2.0.' },
];

export function PagodaModal({
  manager: externalMgr,
  onStartFloorBattle,
  onGrantItem,
  onClose,
}: PagodaModalProps) {
  const [mgr] = useState(() => externalMgr ?? new PagodaManager());
  const [tab, setTab] = useState<'climb' | 'shop'>('climb');
  const [difficulty, setDifficulty] = useState<PagodaDifficulty>(0);
  const [status, setStatus] = useState<string>('');
  const [, setVersion] = useState(0);

  useEffect(() => {
    let alive = true;
    void loadPagodaConfig()
      .then((cfg) => {
        if (!alive) return;
        mgr.setConfig(cfg);
        setVersion((v) => v + 1);
      })
      .catch((err) => {
        if (alive) setStatus(String(err));
      });
    return () => {
      alive = false;
    };
  }, [mgr]);

  const startNewClimb = () => {
    const run = mgr.startRun(difficulty);
    setStatus(`Bắt đầu khiêu chiến Thông Thiên Tháp — Tầng ${run.currentFloor}!`);
    setVersion((v) => v + 1);
  };

  const launchBattle = () => {
    const run = mgr.run;
    if (!run.active || !run.currentBattleId) return;
    onStartFloorBattle({
      battleId: run.currentBattleId,
      floor: run.currentFloor,
      difficulty: run.difficulty,
      bossBuffIds: run.currentBossBuffIds,
      playerBuffs: run.chosenBuffs,
      onBattleComplete: (won) => {
        if (won) {
          const res = mgr.completeFloorVictory();
          setStatus(
            `Vượt Tầng ${run.currentFloor}! +${res.coinsEarned} Thông Thiên Tệ, +${res.scoreEarned} Điểm. Hãy chọn 1 tâm pháp gia trì!`,
          );
        } else {
          mgr.abandonRun();
          setStatus('Thất bại tại Thông Thiên Tháp! Hãy chỉnh đốn rồi leo lại.');
        }
        setVersion((v) => v + 1);
      },
    });
  };

  const pickBuff = (buffId: number) => {
    const res = mgr.selectDraftBuff(buffId);
    setStatus(
      res.selected
        ? `Đã chọn [${res.selected.title}]! Tiến lên Tầng ${res.nextFloor}.`
        : `Tiến lên Tầng ${res.nextFloor}.`,
    );
    setVersion((v) => v + 1);
  };

  const buyShop = (goodId: string) => {
    const res = mgr.buyShopGood(goodId, onGrantItem);
    setStatus(res.message);
    setVersion((v) => v + 1);
  };

  return (
    <div data-guide="Pagoda" className="modal-backdrop" onClick={onClose}>
      <div className="r-panel-card orig-menu-shell" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>🏯 Thông Thiên Tháp (Map 600) — Thí Luyện Vô Tận</h2>
            <p className="modal-sub">
              Kỷ lục cao nhất: Tầng {mgr.bestStage} ({mgr.bestScore} điểm) · Thông Thiên Tệ: {mgr.coins}
            </p>
          </div>
          <div className="r-panel-head-right">
            <span className="pill">🪙 {mgr.coins} PagodaCoin</span>
            <button type="button" className="btn btn-icon" onClick={onClose} aria-label="Đóng">×</button>
          </div>
        </div>

        <div className="rel-tools" style={{ marginBottom: 12 }}>
          <button type="button" className={`btn ${tab === 'climb' ? 'active' : ''}`} onClick={() => setTab('climb')}>
            ⚔ Leo Tháp Thí Luyện
          </button>
          <button type="button" className={`btn ${tab === 'shop' ? 'active' : ''}`} onClick={() => setTab('shop')}>
            🛒 Tiệm Đổi Thưởng (NPC #{mgr.getConfig().shopNpcId})
          </button>
        </div>

        {status && (
          <div className="r-box" style={{ marginBottom: 12, borderColor: '#c7a269', color: '#ffe3a8' }}>
            {status}
          </div>
        )}

        {tab === 'climb' ? (
          !mgr.run.active ? (
            <div className="r-box">
              <h3>Chọn Độ Khó Khiêu Chiến</h3>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, marginBottom: 14 }}>
                {DIFF_LABELS.map((d) => (
                  <button
                    key={d.diff}
                    type="button"
                    className={`r-row-card btn ${difficulty === d.diff ? 'active btn-accent' : ''}`}
                    style={{ textAlign: 'left', padding: 12, display: 'block' }}
                    onClick={() => setDifficulty(d.diff)}
                  >
                    <strong>{d.name}</strong>
                    <p className="r-muted" style={{ marginTop: 6, fontSize: 12 }}>{d.desc}</p>
                  </button>
                ))}
              </div>
              <button type="button" className="btn btn-accent" onClick={startNewClimb}>
                🏯 Khởi Hành Leo Thông Thiên Tháp
              </button>
            </div>
          ) : mgr.run.pendingDraft.length > 0 ? (
            <div className="r-box">
              <h3>Chọn 1 Tâm Pháp Gia Trì (Sau Tầng {mgr.run.currentFloor})</h3>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
                {mgr.run.pendingDraft.map((card) => (
                  <button
                    key={card.buffId}
                    type="button"
                    className="r-row-card btn"
                    style={{ textAlign: 'left', padding: 12, display: 'block' }}
                    onClick={() => pickBuff(card.buffId)}
                  >
                    <span className="r-tag">{card.target === 'self' ? 'Bản Thân' : 'Áp Chế Địch'}</span>
                    <div style={{ fontWeight: 700, marginTop: 6 }}>{card.title}</div>
                    <p className="r-muted" style={{ fontSize: 12, marginTop: 4 }}>{card.desc}</p>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: 14 }}>
              <div className="r-box">
                <h3>Tầng {mgr.run.currentFloor} {mgr.run.isBossFloor ? '👑 (Tầng Thủ Lĩnh)' : ''}</h3>
                <p>Trận chiến: <strong>{mgr.run.currentBattleId}</strong></p>
                <p className="r-muted" style={{ margin: '6px 0 12px' }}>
                  Điểm hiện tại: {mgr.run.score} · Buff địch: {mgr.run.currentBossBuffIds.length} hiệu ứng
                </p>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" className="btn btn-accent" onClick={launchBattle}>
                    ⚔ Khai Chiến Tầng {mgr.run.currentFloor}
                  </button>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => {
                      mgr.abandonRun();
                      setVersion((v) => v + 1);
                    }}
                  >
                    Rút lui khỏi tháp
                  </button>
                </div>
              </div>

              <div className="r-box">
                <h3>Tâm Pháp Đã Tích Lũy ({mgr.run.chosenBuffs.length})</h3>
                {mgr.run.chosenBuffs.length === 0 ? (
                  <p className="r-muted">Chưa có gia trì nào.</p>
                ) : (
                  mgr.run.chosenBuffs.map((b, i) => (
                    <div key={`${b.buffId}_${i}`} className="r-row-card" style={{ padding: 6, marginBottom: 6, fontSize: 12 }}>
                      <strong>{b.title}</strong>: {b.desc}
                    </div>
                  ))
                )}
              </div>
            </div>
          )
        ) : (
          <div className="r-box">
            <h3>Thương Điếm Thông Thiên Tệ</h3>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              {mgr.shopGoods.map((g) => (
                <div key={g.id} className="r-row-card" style={{ padding: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <strong>{g.name}</strong> <small className="r-muted">(Còn {g.stock})</small>
                    <p className="r-muted" style={{ fontSize: 12 }}>{g.desc}</p>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm btn-accent"
                    disabled={g.stock <= 0 || mgr.coins < g.costCoins}
                    onClick={() => buyShop(g.id)}
                  >
                    Đổi ({g.costCoins} 🪙)
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
