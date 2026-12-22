import { useState } from 'react';
import type { StatBonus } from '../core/playerState';
import { getPortraitUrl } from '../core/portraitResolver';

export interface CreatedProfile {
  name: string;
  charId: string;
  traitName: string;
  bonus: StatBonus;
}

export const APPEARANCES = [
  { id: '100', label: 'Vô Danh Thiếu Hiệp', portraitKey: '100', sprite: './assets/sprites/Z100_stand1_01.png' },
  { id: '281', label: 'Lạc Thiên Tuyết', portraitKey: '281', sprite: './assets/sprites/Z281_stand1_01.png' },
  { id: '114', label: 'Hoa Thanh Thanh', portraitKey: '114', sprite: './assets/sprites/Z114_stand1_01.png' },
  { id: '340', label: 'Yến Ca Hành', portraitKey: '340', sprite: './assets/sprites/Z340_stand1_01.png' },
];

const TRAITS = [
  {
    id: 'sword',
    name: 'Kiếm Đạo Kỳ Tài',
    desc: 'Ngộ tính kiếm pháp siêu quần (+8 Công, +2 Tốc độ).',
    bonus: { atk: 8, spd: 2 } as StatBonus,
  },
  {
    id: 'body',
    name: 'Thiết Cốt Cương Thân',
    desc: 'Thân thể cường tráng chịu đòn (+40 HP, +5 Phòng ngự).',
    bonus: { maxHp: 40, def: 5 } as StatBonus,
  },
  {
    id: 'qi',
    name: 'Tiên Thiên Nội Tức',
    desc: 'Kinh mạch thông suốt (+30 Nội lực, +4 Công).',
    bonus: { maxMp: 30, atk: 4 } as StatBonus,
  },
];

interface CharacterCreateProps {
  onConfirm: (profile: CreatedProfile) => void;
  onBack: () => void;
}

export function CharacterCreate({ onConfirm, onBack }: CharacterCreateProps) {
  const [name, setName] = useState('Vô Danh Thiếu Hiệp');
  const [charIdx, setCharIdx] = useState(0);
  const [traitIdx, setTraitIdx] = useState(0);

  const selected = APPEARANCES[charIdx];
  const trait = TRAITS[traitIdx];

  return (
    <div className="r-create-screen">
      <div className="r-create-card">
        <div className="r-create-head">
          <h2>Tạo Nhân Vật</h2>
          <p>Chọn danh hiệu, ngoại hình và thiên phú khởi đầu trước khi bước vào Vô Danh Tiểu Thôn</p>
        </div>

        <div className="r-create-body">
          <div className="r-create-preview">
            <img className="r-preview-portrait" src={getPortraitUrl(selected.portraitKey)} alt={selected.label} />
            <div className="r-preview-sprite-box">
              <img src={selected.sprite} alt={selected.label} />
              <span>{selected.label}</span>
            </div>
          </div>

          <div className="r-create-form">
            <label className="r-field">
              <span>Danh tính hiệp khách</span>
              <input
                type="text"
                maxLength={20}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Nhập tên nhân vật..."
              />
            </label>

            <div className="r-field">
              <span>Ngoại hình</span>
              <div className="r-chip-grid">
                {APPEARANCES.map((a, idx) => (
                  <button
                    key={a.id}
                    className={`r-chip ${idx === charIdx ? 'active' : ''}`}
                    onClick={() => setCharIdx(idx)}
                  >
                    {a.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="r-field">
              <span>Thiên phú bẩm sinh</span>
              <div className="r-trait-list">
                {TRAITS.map((t, idx) => (
                  <button
                    key={t.id}
                    className={`r-trait-item ${idx === traitIdx ? 'active' : ''}`}
                    onClick={() => setTraitIdx(idx)}
                  >
                    <strong>{t.name}</strong>
                    <small>{t.desc}</small>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="r-create-foot">
          <button className="r-btn-ghost" onClick={onBack}>
            ← Quay lại
          </button>
          <button
            className="r-btn-primary"
            onClick={() =>
              onConfirm({
                name: name.trim() || 'Vô Danh Thiếu Hiệp',
                charId: selected.id,
                traitName: trait.name,
                bonus: trait.bonus,
              })
            }
          >
            Nhập Giang Hồ →
          </button>
        </div>
      </div>
    </div>
  );
}
