import { useState } from 'react';
import type { HeroProfileSystem } from '../core/heroAttributes';
import {
  LIFE_ICONS,
  LIFE_SKILLS,
  type LifeSkillDef,
  type LifeSkillSystem,
} from '../core/lifeSkills';

interface LifeSkillsModalProps {
  profile: HeroProfileSystem;
  lifeSkills: LifeSkillSystem;
  onPerformActivity: (skill: LifeSkillDef) => void;
  onOpenCrafting: () => void;
  onRest: () => void;
  onClose: () => void;
}

const ROWS: Array<{ cat: LifeSkillDef['category']; short: string; title: string; desc: string }> = [
  { cat: 'gathering', short: 'Thu', title: 'Thu thập', desc: 'Khai khoáng, đốn củi, hái thuốc, câu cá, bắt côn trùng ngoài dã ngoại.' },
  { cat: 'crafting',  short: 'Tạo', title: 'Chế tạo',  desc: 'Rèn binh khí, chế phòng cụ, nấu ăn, luyện đan, chế công cụ tại công xưởng.' },
  { cat: 'appraisal', short: 'Giám', title: 'Giám định', desc: 'Nhận biết thư họa, sách cổ, cổ vật, trang sức và dược liệu quý.' },
  { cat: 'survival',  short: 'Sinh', title: 'Sinh tồn', desc: 'Khẩu tài giao tế, kinh thương, khám phá bí cảnh, thức đồ và thuần thú.' },
  { cat: 'street',    short: 'Thị', title: 'Thị tỉnh', desc: 'Ám thủ, điểm huyệt, hạ độc, phá cơ quan và tập kích giang hồ.' },
];

const GRADE_NAMES = ['Sơ học', 'Nhập môn', 'Thuần thục', 'Tinh thông', 'Đăng phong', 'Xuất thần nhập hóa'];
const LEVEL_THRESHOLDS = [0, 120, 350, 700, 1200, 2000];

export function LifeSkillsModal({
  profile,
  lifeSkills,
  onPerformActivity,
  onOpenCrafting,
  onRest,
  onClose,
}: LifeSkillsModalProps) {
  const [selectedId, setSelectedId] = useState<string>(LIFE_SKILLS[0].id);
  const selected = LIFE_SKILLS.find((s) => s.id === selectedId) ?? LIFE_SKILLS[0];
  const lv = lifeSkills.getLevel(selected.id);
  const xp = lifeSkills.getXp(selected.id);
  const cnt = lifeSkills.getCount(selected.id);
  const nextThreshold = LEVEL_THRESHOLDS[Math.min(5, lv + 1)] ?? 2000;
  const prevThreshold = LEVEL_THRESHOLDS[lv] ?? 0;
  const pct = lv >= 5 ? 100 : Math.min(100, Math.round(((xp - prevThreshold) / Math.max(1, nextThreshold - prevThreshold)) * 100));
  const rowMeta = ROWS.find((r) => r.cat === selected.category)!;

  return (
    <div className="modal-backdrop panel-lifeskills" onClick={onClose}>
      <div className="r-panel-card orig-ability-shell" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>Năng Lực Giang Hồ (25 Kỹ Năng)</h2>
            <p className="modal-sub">
              Kỹ năng tự động tăng cấp khi thực hiện lặp lại các hoạt động giang hồ · Thể lực: {profile.stamina}/{profile.maxStamina} · Tâm tình: {profile.mood}/{profile.maxMood}
            </p>
          </div>
          <div className="r-panel-head-right">
            <button className="btn btn-sm btn-accent" onClick={onRest}>Nghỉ ngơi (Hồi Thể lực)</button>
            <button className="btn btn-icon" onClick={onClose} aria-label="Đóng">×</button>
          </div>
        </div>

        {/* Authentic UIAbility/up: 5 horizontal rows (Thu / Tạo / Giám / Sinh / Thị) x 5 square tiles */}
        <div className="orig-ability-up">
          {ROWS.map((row) => (
            <div key={row.cat} className="orig-ability-row">
              <div className="orig-ability-cat-badge" title={row.title}>
                <strong>{row.short}</strong>
                <span>{row.title}</span>
              </div>
              <div className="orig-ability-tiles">
                {LIFE_SKILLS.filter((s) => s.category === row.cat).map((s) => {
                  const sLv = lifeSkills.getLevel(s.id);
                  const sXp = lifeSkills.getXp(s.id);
                  const sNext = LEVEL_THRESHOLDS[Math.min(5, sLv + 1)] ?? 2000;
                  const sPct = sLv >= 5 ? 100 : Math.min(100, Math.round((sXp / sNext) * 100));
                  const active = s.id === selected.id;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      className={`orig-ability-tile ${active ? 'selected' : ''}`}
                      onClick={() => setSelectedId(s.id)}
                    >
                      <div className="orig-ab-cube">
                        <img src={`./assets/ui/menu/${LIFE_ICONS[s.id]}.png`} alt={s.name} />
                        <span className="orig-ab-lv">{sLv}</span>
                        <div className="orig-ab-vbar">
                          <i style={{ height: `${sPct}%` }} />
                        </div>
                      </div>
                      <span className="orig-ab-name">{s.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {/* Authentic UIAbility/down: bottom detail panel with real activity trigger */}
        <div className="orig-ability-down">
          <div className="orig-ab-down-icon">
            <img src={`./assets/ui/menu/${LIFE_ICONS[selected.id]}.png`} alt={selected.name} />
            <span className="orig-ab-grade">Lv.{lv}</span>
          </div>
          <div className="orig-ab-down-info">
            <div className="orig-ab-down-top">
              <div>
                <strong>{selected.name}</strong>
                <span className="r-tag">{rowMeta.title}</span>
                <span className="r-tag">{GRADE_NAMES[Math.min(5, lv)]}</span>
                <span className="r-tag">Đã thực hiện: {cnt} lần</span>
              </div>
              <span className="r-muted">Độ thuần thục: {xp} / {nextThreshold}</span>
            </div>
            <div className="favor-bar" style={{ height: 11, margin: '6px 0' }}>
              <div className="favor-fill" style={{ width: `${pct}%`, background: '#e7be62' }} />
            </div>
            <p className="orig-ab-down-desc">
              {selected.activityDesc} Mỗi lần thực hiện tiêu hao <strong>{selected.staminaCost} Thể lực</strong>
              {selected.silverReward ? `, thu hoạch +${selected.silverReward + lv * 5} Bạc/vật phẩm` : ''} và tự động cộng <strong>+{selected.xpPerAction} độ thuần thục</strong>.
            </p>
          </div>
          <div className="orig-ab-down-actions">
            <button
              className="btn btn-accent"
              disabled={profile.stamina < selected.staminaCost}
              onClick={() => onPerformActivity(selected)}
            >
              {selected.activityLabel} (-{selected.staminaCost} TL)
            </button>
            {selected.category === 'crafting' && (
              <button className="btn" onClick={onOpenCrafting}>Mở Công Xưởng Chế Tạo →</button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
