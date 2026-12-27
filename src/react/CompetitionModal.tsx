import { useEffect, useState } from 'react';
import {
  CompetitionManager,
  loadCompetitions,
  type CompetitionConfigEntry,
} from '../systems/tradingSystem';

const sharedCompetitionManager = new CompetitionManager();

export function resetSharedCompetitionManager(): void {
  sharedCompetitionManager.session = null;
  sharedCompetitionManager.wonIds.clear();
}

export interface CompetitionModalProps {
  initialCompetitionId?: string;
  manager?: CompetitionManager;
  onStartRoundBattle: (payload: {
    competitionId: string;
    round: number;
    opponentName: string;
    isHiddenBoss: boolean;
    onBattleComplete: (won: boolean) => void;
  }) => void;
  onGrantItem: (itemId: string, qty: number) => void;
  onGrantSilver: (amount: number) => void;
  onGrantRep: (rep: number) => void;
  onNews?: (text: string) => void;
  onClose: () => void;
}

export function CompetitionModal({
  initialCompetitionId,
  manager: externalManager,
  onStartRoundBattle,
  onGrantItem,
  onGrantSilver,
  onGrantRep,
  onNews,
  onClose,
}: CompetitionModalProps) {
  const [mgr] = useState(() => externalManager ?? sharedCompetitionManager);
  const [configs, setConfigs] = useState<CompetitionConfigEntry[]>([]);
  const [status, setStatus] = useState<string>('');
  const [, setTick] = useState(0);

  useEffect(() => {
    let alive = true;
    void loadCompetitions()
      .then((list) => {
        if (!alive) return;
        mgr.setConfigs(list);
        setConfigs(list);
        if (
          initialCompetitionId &&
          (!mgr.session || mgr.session.config.id !== initialCompetitionId)
        ) {
          mgr.startTournament(initialCompetitionId);
        }
        setTick((t) => t + 1);
      })
      .catch((err) => {
        if (alive) setStatus(String(err));
      });
    return () => {
      alive = false;
    };
  }, [mgr, initialCompetitionId]);

  const session = mgr.session;

  const launchCurrentRound = () => {
    if (!session || session.finished || !session.currentOpponent) return;
    onStartRoundBattle({
      competitionId: session.config.id,
      round: session.currentRound,
      opponentName: session.currentOpponent,
      isHiddenBoss: session.isHiddenBossRound,
      onBattleComplete: (won) => {
        const res = mgr.resolveRoundResult(won, {
          grantItem: onGrantItem,
          grantSilver: onGrantSilver,
          grantRep: onGrantRep,
          onNews,
        });
        setStatus(res.message);
        setTick((t) => t + 1);
      },
    });
  };

  return (
    <div data-guide="Competition" className="modal-backdrop" onClick={onClose}>
      <div className="r-panel-card orig-menu-shell" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>🏆 Tỷ Võ Đại Hội &amp; Lôi Đài Võ Lâm (17 Giải Đấu)</h2>
            <p className="modal-sub">
              {session ? `${session.config.name} · Chủ trì: ${session.config.compere}` : 'Chọn giải đấu lôi đài để ghi danh tranh tài'}
            </p>
          </div>
          <button type="button" className="btn btn-icon" onClick={onClose} aria-label="Đóng">×</button>
        </div>

        {status && (
          <div className="r-box" style={{ marginBottom: 12, borderColor: '#c7a269', color: '#ffe3a8' }}>
            {status}
          </div>
        )}

        {!session ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 10, maxHeight: 420, overflow: 'auto' }}>
            {configs.map((c) => (
              <div key={c.uid} className="r-row-card" style={{ padding: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <strong>{c.name}</strong> {mgr.wonIds.has(c.id) ? '🏆' : ''}
                  <div className="r-muted" style={{ fontSize: 12 }}>
                    Map {c.mapId} · {c.maxRound} vòng · +{c.championRepExp} Danh vọng
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-sm btn-accent"
                  onClick={() => {
                    mgr.startTournament(c.id);
                    setStatus(`Đã đăng ký tham gia [${c.name}]!`);
                    setTick((t) => t + 1);
                  }}
                >
                  Đăng Đài
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className="r-box">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h3>{session.config.name}</h3>
              <button type="button" className="btn btn-sm" onClick={() => { mgr.session = null; setTick((t) => t + 1); }}>
                ← Chọn giải khác
              </button>
            </div>

            {!session.finished ? (
              <div>
                <p>
                  Vòng đấu: <strong>{session.currentRound}/{session.totalRounds}</strong>{' '}
                  {session.isHiddenBossRound && <span className="r-tag">⚡ Khiêu Chiến Ẩn Danh</span>}
                </p>
                <p style={{ fontSize: 18, color: '#f7dfa3', margin: '10px 0' }}>
                  Đối thủ trước mắt: <strong>{session.currentOpponent}</strong>
                </p>
                <button type="button" className="btn btn-accent" onClick={launchCurrentRound}>
                  ⚔ Thượng Đài Giao Đấu
                </button>
              </div>
            ) : (
              <div>
                <p style={{ fontSize: 16 }}>
                  Thành tích chung cuộc:{' '}
                  <strong>
                    {session.rankAchieved === 1
                      ? '🥇 Quán Quân'
                      : session.rankAchieved === 2
                        ? '🥈 Á Quân'
                        : session.rankAchieved === 3
                          ? '🥉 Hạng Ba'
                          : 'Bị loại sớm'}
                  </strong>
                </p>
                <button
                  type="button"
                  className="btn btn-accent"
                  style={{ marginTop: 10 }}
                  onClick={() => mgr.startTournament(session.config.id) && setTick((t) => t + 1)}
                >
                  Đấu lại giải này
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
