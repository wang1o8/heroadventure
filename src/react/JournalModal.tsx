import type { ScenarioVM } from '../story/scenarioVM';

interface JournalModalProps {
  scenario: ScenarioVM;
  locate:(id:string)=>string|undefined;
  onTravel: (mapId: string) => void;
  onStartBattle: (encounterId: string) => void;
  onClose: () => void;
}

export function JournalModal({ scenario, locate, onTravel, onStartBattle, onClose }: JournalModalProps) {
  const pct = scenario.getProgressPercent();

  return (
    <div className="modal-backdrop panel-journal" onClick={onClose}>
      <div className="r-panel-card r-narrow" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>Nhật Ký Cốt Truyện</h2>
            <p className="modal-sub">Tiến độ chính tuyến: {pct}% {scenario.endings.size > 0 ? `· Đã mở ${scenario.endings.size} kết cục` : ''}</p>
          </div>
          <button className="btn btn-icon" onClick={onClose}>×</button>
        </div>

        <div className="favor-bar" style={{ marginBottom: 14 }}>
          <div className="favor-fill" style={{ width: `${pct}%`, background: '#f4cf76' }} />
        </div>

        <div className="r-stack">
          {scenario.chapters.map((ch) => (
            <div key={ch.id} className="r-box">
              <h3>{ch.title}</h3>
              <p className="r-muted" style={{ fontSize: 12.5, marginBottom: 10 }}>{ch.summary}</p>
              <div className="r-stack">
                {ch.steps.map((st) => {
                  const destination = st.doneFlag.startsWith('talked_') ? locate(st.doneFlag.slice(7)) ?? st.actionTarget : st.actionTarget;
                  const done = scenario.hasFlag(st.doneFlag);
                  return (
                    <div key={st.id} className={`r-row-card ${done ? 'done' : ''}`}>
                      <div>
                        <strong>{done ? '✓ ' : '○ '}{st.label}</strong>
                        <div className="r-muted" style={{ fontSize: 11.5 }}>{st.hint}</div>
                      </div>
                      {!done && st.actionType === 'travel' && st.actionTarget && (
                        <button
                          className="btn btn-sm"
                          disabled={Number(destination)<=0}
                          onClick={() => {
                            onClose();
                            onTravel(destination!);
                          }}
                        >
                          {Number(destination)<=0 ? "Vắng mặt" : "Đi tới"}
                        </button>
                      )}
                      {!done && st.actionType === 'battle' && st.actionTarget && (
                        <button
                          className="btn btn-sm btn-crimson"
                          onClick={() => {
                            onClose();
                            onStartBattle(st.actionTarget!);
                          }}
                        >
                          Khiêu chiến
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
