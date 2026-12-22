import { ACUPOINT_LIST, KUNGFU_LIST, type KungfuSystem } from '../core/kungfuSystem';

interface KungfuModalProps {
  kungfu: KungfuSystem;
  silver: number;
  onUpgradeKungfu: (id: string, cost: number) => void;
  onUnlockAcupoint: (id: string, cost: number) => void;
  onClose: () => void;
}

const CAT_LABEL: Record<string, string> = {
  external: 'Ngoại công',
  internal: 'Nội công',
  ultimate: 'Tuyệt chiêu',
  lightness: 'Khinh công',
};

export function KungfuModal({
  kungfu,
  silver,
  onUpgradeKungfu,
  onUnlockAcupoint,
  onClose,
}: KungfuModalProps) {
  const bonus = kungfu.getTotalBonus();

  return (
    <div className="modal-backdrop panel-kungfu" onClick={onClose}>
      <div className="r-panel-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>Võ Công & Kinh Mạch</h2>
            <p className="modal-sub">
              Cộng hưởng hiện tại: +{bonus.maxHp} HP · +{bonus.maxMp} MP · +{bonus.atk} ATK · +{bonus.def} DEF · +{bonus.spd} SPD
            </p>
          </div>
          <div className="r-panel-head-right">
            <span className="pill">💰 {silver} Bạc</span>
            <button className="btn btn-icon" onClick={onClose}>×</button>
          </div>
        </div>

        <div className="r-two-col">
          <section className="r-box">
            <h3>Tâm Pháp & Chiêu Thức</h3>
            <div className="r-stack">
              {KUNGFU_LIST.map((kf) => {
                const lv = kungfu.levels[kf.id] ?? 0;
                const cost = kungfu.getUpgradeCost(kf);
                const maxed = lv >= kf.maxLevel;
                return (
                  <div key={kf.id} className="r-row-card">
                    <div>
                      <div className="r-row-title">
                        <strong>{kf.name}</strong>
                        <span className="r-tag">{CAT_LABEL[kf.category]}</span>
                      </div>
                      <small className="r-muted">{kf.desc}</small>
                      <div className="r-level">Cấp {lv} / {kf.maxLevel}</div>
                    </div>
                    <button
                      className="btn btn-sm btn-accent"
                      disabled={maxed || silver < cost}
                      onClick={() => onUpgradeKungfu(kf.id, cost)}
                    >
                      {maxed ? 'Viên mãn' : `Tu luyện (${cost})`}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="r-box">
            <h3>Đả Thông Kinh Mạch</h3>
            <div className="r-stack">
              {ACUPOINT_LIST.map((ac) => {
                const opened = kungfu.unlockedAcupoints.has(ac.id);
                const bonusStr = Object.entries(ac.bonus)
                  .map(([k, v]) => `+${v} ${k.toUpperCase()}`)
                  .join(' · ');
                return (
                  <div key={ac.id} className={`r-row-card ${opened ? 'done' : ''}`}>
                    <div>
                      <div className="r-row-title">
                        <strong>{ac.name}</strong>
                        <span className="r-tag">{ac.meridian}</span>
                      </div>
                      <small className="bonus-text">{bonusStr}</small>
                    </div>
                    <button
                      className="btn btn-sm btn-accent"
                      disabled={opened || silver < ac.cost}
                      onClick={() => onUnlockAcupoint(ac.id, ac.cost)}
                    >
                      {opened ? 'Đã thông' : `Mở (${ac.cost})`}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
