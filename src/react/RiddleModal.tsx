import { useEffect, useState } from 'react';
import {
  SolveRiddlesManager,
  loadRiddles,
  type RiddleEntry,
  type RiddleSessionSummary,
} from '../systems/riddleSystem';

export interface RiddleModalProps {
  storyMode?: boolean;
  group?: string;
  npcId?: number;
  count?: number;
  onComplete?: (summary: RiddleSessionSummary) => void;
  onGrantRewards?: (silver: number, rep: number) => void;
  onClose: () => void;
}

export function RiddleModal({
  group,
  npcId,
  count = 5,
  storyMode = false,
  onComplete,
  onGrantRewards,
  onClose,
}: RiddleModalProps) {
  const [mgr] = useState(() => new SolveRiddlesManager());
  const [groups, setGroups] = useState<string[]>([]);
  const [selectedGroup, setSelectedGroup] = useState<string>(group ?? 'all');
  const [current, setCurrent] = useState<RiddleEntry | null>(null);
  const [eliminated, setEliminated] = useState<number[]>([]);
  const [feedback, setFeedback] = useState<string>('');
  const [finished, setFinished] = useState(false);
  const [summary, setSummary] = useState<RiddleSessionSummary | null>(null);

  useEffect(() => {
    let alive = true;
    void loadRiddles()
      .then((list) => {
        if (!alive) return;
        mgr.setCatalog(list);
        setGroups(mgr.getGroups().filter((g) => g !== 'test_bank'));
        const first = mgr.startSession({ group, npcId, count });
        setCurrent(first);
      })
      .catch((err) => {
        if (alive) setFeedback(String(err));
      });
    return () => {
      alive = false;
    };
  }, [mgr, group, npcId, count]);

  const startNew = (grp: string) => {
    setSelectedGroup(grp);
    const first = mgr.startSession({ group: grp, count });
    setCurrent(first);
    setEliminated([]);
    setFeedback('');
    setFinished(false);
    setSummary(null);
  };

  const handleAnswer = (idx: number) => {
    const res = mgr.submitAnswer(idx);
    setFeedback(res.message);
    setEliminated([]);
    if (res.finished) {
      const s = mgr.getSummary();
      setFinished(true);
      setSummary(s);
      setCurrent(null);
      if (s.silverReward > 0 || s.repReward > 0) {
        onGrantRewards?.(s.silverReward, s.repReward);
      }
      onComplete?.(s);
    } else {
      setCurrent(mgr.getCurrentRiddle());
    }
  };

  const handleHint = () => {
    const elim = mgr.useHint();
    setEliminated(elim);
  };

  const curSummary = summary ?? mgr.getSummary();

  return (
    <div data-guide="Riddle" className="modal-backdrop" onClick={onClose}>
      <div className="r-panel-card orig-menu-shell" style={{ maxWidth: 780 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>🏮 Đoán Đố Đèn &amp; Đối Câu Văn Nhân</h2>
            <p className="modal-sub">
              Kho tàng {mgr.getCatalog().length} câu đố · Liên thắng: {curSummary.streak} · Thưởng tích lũy: {curSummary.silverReward} Bạc
            </p>
          </div>
          <button type="button" className="btn btn-icon" onClick={onClose} aria-label="Đóng">×</button>
        </div>

        <div className="rel-tools" style={{ marginBottom: 12 }}>
          {!storyMode && <>
          <select value={selectedGroup} onChange={(e) => startNew(e.target.value)}>
            <option value="all">Ngẫu nhiên toàn bộ Đố Đèn</option>
            {groups.map((g) => (
              <option key={g} value={g}>{g}</option>
            ))}
          </select>
          <button type="button" className="btn" onClick={() => startNew(selectedGroup)}>
            🔄 Lượt đố mới
          </button>
          </>}
          {current && (
            <button type="button" className="btn" disabled={eliminated.length > 0} onClick={handleHint}>
              💡 Gợi ý (Loại 2 đáp án sai)
            </button>
          )}
        </div>

        {feedback && (
          <div className="r-box" style={{ marginBottom: 12, borderColor: '#c7a269', color: '#ffe6ae' }}>
            {feedback}
          </div>
        )}

        {current && !finished ? (
          <div className="r-box">
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
              <span className="r-tag">{current.group}</span>
              <span className="pill">Câu {curSummary.answered + 1}/{curSummary.total}</span>
            </div>
            <p style={{ fontSize: 17, lineHeight: 1.6, marginBottom: 14, color: '#fff3d6' }}>
              {current.question}
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              {current.options.map((opt, idx) => {
                const isEliminated = eliminated.includes(idx);
                return (
                  <button
                    key={idx}
                    type="button"
                    className="btn"
                    disabled={isEliminated}
                    style={{
                      textAlign: 'left',
                      padding: '10px 12px',
                      opacity: isEliminated ? 0.35 : 1,
                    }}
                    onClick={() => handleAnswer(idx)}
                  >
                    <strong>{String.fromCharCode(65 + idx)}.</strong> {opt}
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="r-box">
            <h3>Tổng Kết Kỳ Thi Đố Đèn</h3>
            <p>Đáp đúng: <strong>{curSummary.correct}/{curSummary.total}</strong></p>
            <p>Chuỗi đúng dài nhất: <strong>{curSummary.bestStreak}</strong></p>
            <p>Thời gian: <strong>{curSummary.elapsedSec}s</strong> · Gợi ý đã dùng: {curSummary.hintsUsed}</p>
            <p style={{ color: '#8df0a4', marginTop: 8 }}>
              Phần thưởng: +{curSummary.silverReward} Bạc · +{curSummary.repReward} Danh vọng · +{curSummary.wisdomXp} Ngộ tính
            </p>
            <div style={{ marginTop: 12 }}>
              {storyMode ? <button type="button" className="btn btn-accent" onClick={onClose}>Tiếp tục</button> :
              <button type="button" className="btn btn-accent" onClick={() => startNew(selectedGroup)}>
                Chơi lượt mới
              </button>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
