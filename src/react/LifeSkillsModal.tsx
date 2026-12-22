import { useState } from 'react';
import {
  ATTRIBUTE_LABELS,
  MARTIAL_DAO_PATHS,
  VIRTUE_LABELS,
  type FiveAttributes,
  type HeroProfileSystem,
  type MartialDaoPath,
  type SixVirtues,
} from '../core/heroAttributes';
import { LIFE_ICONS, LIFE_SKILL_CATEGORIES, LIFE_SKILLS, type LifeSkillDef, type LifeSkillSystem } from '../core/lifeSkills';

interface LifeSkillsModalProps {
  profile: HeroProfileSystem;
  lifeSkills: LifeSkillSystem;
  partyNames: string[];
  onTrainSkill: (skill: LifeSkillDef) => void;
  onUpgradeDao: (pathId: MartialDaoPath['id']) => void;
  onRest: () => void;
  onClose: () => void;
}

export function LifeSkillsModal({
  profile,
  lifeSkills,
  partyNames,
  onTrainSkill,
  onUpgradeDao,
  onRest,
  onClose,
}: LifeSkillsModalProps) {
  const [tab, setTab] = useState<'attrs' | 'dao' | 'skills'>('attrs');

  return (
    <div className="modal-backdrop panel-lifeskills" onClick={onClose}>
      <div className="r-panel-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>Thuộc Tính · Võ Đạo · Năng Lực (25 Kỹ Năng)</h2>
            <p className="modal-sub">
              Thể lực: {profile.stamina}/{profile.maxStamina} ({profile.getStaminaLabel()}) · Tâm tình: {profile.mood}/{profile.maxMood} ({profile.getMoodLabel()}) · Nội tính: {profile.innerNature}
            </p>
          </div>
          <div className="r-panel-head-right">
            <button className="btn btn-sm btn-accent" onClick={onRest}>
              Nghỉ ngơi (Hồi Thể lực)
            </button>
            <button className="btn btn-icon" onClick={onClose}>×</button>
          </div>
        </div>

        <div className="char-tabs">
          <button className={`btn char-tab ${tab === 'attrs' ? 'active' : ''}`} onClick={() => setTab('attrs')}>
            Ngũ Duy & Lục Duy
          </button>
          <button className={`btn char-tab ${tab === 'dao' ? 'active' : ''}`} onClick={() => setTab('dao')}>
            Võ Đạo (6 Nhánh) · {profile.daoPoints} điểm
          </button>
          <button className={`btn char-tab ${tab === 'skills' ? 'active' : ''}`} onClick={() => setTab('skills')}>
            Năng Lực (25 Kỹ Năng)
          </button>
        </div>

        {tab === 'attrs' && (
          <div className="r-two-col">
            <section className="r-box">
              <h3>Ngũ Đại Thuộc Tính (五维)</h3>
              <div className="r-stack">
                {(Object.keys(ATTRIBUTE_LABELS) as Array<keyof FiveAttributes>).map((k) => {
                  const meta = ATTRIBUTE_LABELS[k];
                  const val = profile.attrs[k];
                  return (
                    <div key={k} className="r-row-card">
                      <div>
                        <strong>{meta.label}</strong>
                        <div className="r-muted" style={{ fontSize: 11 }}>{meta.tip}</div>
                      </div>
                      <span className="pill">{val}</span>
                    </div>
                  );
                })}
              </div>
              <div className="r-box" style={{ marginTop: 10 }}>
                <h3>Đồng Đội ({partyNames.length}/5)</h3>
                <div className="r-muted" style={{ fontSize: 12.5 }}>
                  {partyNames.length > 0 ? partyNames.join(' · ') : 'Chưa chiêu mộ đồng đội (hãy mời NPC trong hội thoại).'}
                </div>
              </div>
            </section>

            <section className="r-box">
              <h3>Phẩm Cách Lục Duy (-100 → +100)</h3>
              <div className="r-stack">
                {(Object.keys(VIRTUE_LABELS) as Array<keyof SixVirtues>).map((k) => {
                  const meta = VIRTUE_LABELS[k];
                  const val = profile.virtues[k];
                  const pct = Math.round(((val + 100) / 200) * 100);
                  return (
                    <div key={k} className="r-row-card" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 4 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5 }}>
                        <strong>{meta.label}</strong>
                        <span className="r-muted">
                          {val >= 100 ? meta.posTrait : val <= -100 ? meta.negTrait : `${val}`}
                        </span>
                      </div>
                      <div className="favor-bar">
                        <div
                          className="favor-fill"
                          style={{ width: `${pct}%`, background: val >= 0 ? '#6fc799' : '#e05a4f' }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        )}

        {tab === 'dao' && (
          <div className="r-two-col">
            {MARTIAL_DAO_PATHS.map((p) => {
              const lv = profile.daoLevels[p.id];
              return (
                <div key={p.id} className="r-row-card">
                  <div>
                    <div className="r-row-title">
                      <strong>{p.name}</strong>
                      <span className="r-tag">{p.statLabel}</span>
                    </div>
                    <small className="r-muted">{p.desc}</small>
                    <div className="r-level">Tầng {lv} / 5</div>
                  </div>
                  <button
                    className="btn btn-sm btn-accent"
                    disabled={profile.daoPoints <= 0 || lv >= 5}
                    onClick={() => onUpgradeDao(p.id)}
                  >
                    {lv >= 5 ? 'Tối đa' : 'Lĩnh ngộ'}
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {tab === 'skills' && (
          <div className="r-stack">
            {(Object.keys(LIFE_SKILL_CATEGORIES) as Array<LifeSkillDef['category']>).map((cat) => (
              <div key={cat} className="r-box">
                <h3>{LIFE_SKILL_CATEGORIES[cat]}</h3>
                <div className="r-chip-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(175px, 1fr))' }}>
                  {LIFE_SKILLS.filter((s) => s.category === cat).map((s) => {
                    const lv = lifeSkills.getLevel(s.id);
                    const xp = lifeSkills.getXp(s.id);
                    return (
                      <div key={s.id} className="r-row-card" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 5 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5 }}>
                          <strong><img className="ability-icon" alt="" src={`./assets/ui/menu/${LIFE_ICONS[s.id]}.png`}/>{s.name}</strong>
                          <span className="r-tag">Lv.{lv}</span>
                        </div>
                        <small className="r-muted">EXP: {xp} · -{s.staminaCost} Thể lực</small>
                        <button
                          className="btn btn-sm"
                          disabled={profile.stamina < s.staminaCost}
                          onClick={() => onTrainSkill(s)}
                        >
                          Rèn luyện
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
