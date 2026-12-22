import { useState } from 'react';
import { getPortraitUrl } from '../core/portraitResolver';

export interface PrologueResult {
  ally: 'luo' | 'hua';
  manual: 'break_armor' | 'wave_step' | 'rejuvenation';
}

const MANUALS = [
  { id: 'break_armor' as const, name: 'Phá Giáp Kình', desc: 'Nội công cương mãnh (+6 Công kích, +2 Dũng Khí).' },
  { id: 'wave_step' as const, name: 'Lăng Ba Quyết', desc: 'Thân pháp phiêu dật (+2 Mẫn Tiệp, +30 Nội lực).' },
  { id: 'rejuvenation' as const, name: 'Hồi Xuân Thuật', desc: 'Nội công dưỡng sinh (+45 HP tối đa, +5 Nhân Đức).' },
];

export function PrologueModal({ onComplete, lines, player }: {
  onComplete: (res: PrologueResult) => void;
  lines: { key: string; speaker: number; text: string }[];
  player: { name: string; charId: string } | null;
}) {
  const [cursor, setCursor] = useState(0);
  const [step, setStep] = useState<'choice' | 'manual'>('choice');
  const [ally, setAlly] = useState<'luo' | 'hua'>('luo');

  const line = lines[cursor];
  if (line) {
    const speaker = line.speaker === 10084 ? { name: 'Lạc Thiên Tuyết', charId: '281' }
      : line.speaker === 10092 ? { name: 'Hoa Thanh Thanh', charId: '114' }
      : player ?? { name: 'Thiếu Hiệp', charId: '100' };
    return <div className="r-create-screen">
      <section className="r-create-card story-dialog">
        <img className="r-preview-portrait" src={getPortraitUrl(speaker.charId)} alt={speaker.name} />
        <div>
          <small>Gặp gỡ · {cursor+1} / {lines.length}</small>
          <h2>{speaker.name}</h2>
          <p aria-live="polite">{line.text}</p>
          <button className="r-btn-primary" onClick={() => setCursor(cursor+1)}>Tiếp tục →</button>
          <button className="r-btn-ghost story-skip" onClick={() => setCursor(lines.length)}>Bỏ qua đối thoại</button>
        </div>
      </section>
    </div>;
  }
  if (step === 'choice') {
    return (
      <div className="r-create-screen">
        <div className="r-create-card">
          <div className="r-create-head">
            <h2>Mở Màn · Phá Miếu Đêm Mưa</h2>
            <p>
              Hai nữ hiệp đang kịch chiến bị thương ngay trước ngôi miếu đổ nát. Ngươi chỉ kịp cứu một người đưa về Phá Miếu — lựa chọn này sẽ định hình mối nhân duyên & lời hẹn 3 ngày!
            </p>
          </div>
          <div className="r-two-col">
            <div className="r-box" style={{ display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'center', textAlign: 'center' }}>
              <img className="r-preview-portrait" src={getPortraitUrl('281')} alt="Lạc Thiên Tuyết" />
              <h3>Lạc Thiên Tuyết · Thần Bộ Môn</h3>
              <p className="r-muted" style={{ fontSize: 12.5 }}>
                Nữ bổ khoái chính trực, nghiêm khắc nhưng trọng chữ Tín. (+10 Nhân Đức, +10 Nghĩa Khí, mở lối gia nhập Thần Bộ Môn)
              </p>
              <button
                className="r-btn-primary"
                onClick={() => {
                  setAlly('luo');
                  setStep('manual');
                }}
              >
                Cứu Lạc Thiên Tuyết
              </button>
            </div>
            <div className="r-box" style={{ display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'center', textAlign: 'center' }}>
              <img className="r-preview-portrait" src={getPortraitUrl('114')} alt="Hoa Thanh Thanh" />
              <h3>Hoa Thanh Thanh · Yến Tử Oa</h3>
              <p className="r-muted" style={{ fontSize: 12.5 }}>
                Nữ tặc tinh nghịch, khinh công tuyệt đỉnh, trọng tình trọng nghĩa. (+10 Dũng Khí, +10 Mẫn Tiệp, mở lối gia nhập Yến Tử Oa)
              </p>
              <button
                className="r-btn-secondary"
                onClick={() => {
                  setAlly('hua');
                  setStep('manual');
                }}
              >
                Cứu Hoa Thanh Thanh
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="r-create-screen">
      <div className="r-create-card" style={{ maxWidth: 620 }}>
        <div className="r-create-head">
          <h2>Đêm Đầu Giang Hồ · Nhận Tâm Pháp</h2>
          <p>
            {ally === 'luo'
              ? 'Lạc Thiên Tuyết cảm kích ơn cứu mạng, trao tặng ngươi một quyển bí kíp nội công và hẹn 3 ngày sau tái ngộ tại Đại Lương Thành.'
              : 'Hoa Thanh Thanh cười tinh nghịch, để lại một quyển bí kíp nội công và hẹn 3 ngày sau gặp lại.'}
          </p>
        </div>
        <div className="r-stack">
          {MANUALS.map((m) => (
            <button
              key={m.id}
              className="r-row-card"
              style={{ cursor: 'pointer', textAlign: 'left', color: 'inherit' }}
              onClick={() => onComplete({ ally, manual: m.id })}
            >
              <div>
                <strong style={{ color: '#f7dfa3' }}>{m.name}</strong>
                <div className="r-muted" style={{ fontSize: 12 }}>{m.desc}</div>
              </div>
              <span className="r-tag">Chọn</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
