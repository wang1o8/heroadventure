import { useEffect, useRef } from 'react';

interface TitleScreenProps {
  gameTitle: string;
  hasSave: boolean;
  onNewGame: () => void;
  onContinue: () => void;
}

export function TitleScreen({ gameTitle, hasSave, onNewGame, onContinue }: TitleScreenProps) {
  const bgmRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const audio = new Audio('./assets/audio/title.wav');
    audio.loop = true;
    audio.volume = 0.35;
    bgmRef.current = audio;
    void audio.play().catch(() => {
      // Autoplay may wait for user click
    });
    return () => {
      audio.pause();
      audio.src = '';
    };
  }, []);

  return (
    <div className="r-title-screen">
      <div className="r-title-backdrop" />
      <div className="r-title-vignette" />
      <div className="r-title-content">
        <div className="r-title-seal">俠</div>
        <h1 className="r-title-heading">{gameTitle}</h1>
        <p className="r-title-sub">Giang Hồ Khởi Phong Vân</p>

        <div className="r-title-actions">
          <button
            className="r-btn-primary"
            onClick={() => {
              bgmRef.current?.pause();
              onNewGame();
            }}
          >
            Bắt Đầu Mới
          </button>
          {hasSave && (
            <button
              className="r-btn-secondary"
              onClick={() => {
                bgmRef.current?.pause();
                onContinue();
              }}
            >
              Tiếp Tục Hành Tẩu
            </button>
          )}
        </div>

        <div className="r-title-foot">
          Dữ liệu trích xuất từ bộ tài nguyên gốc · Ưu tiên Tiếng Việt
        </div>
      </div>
    </div>
  );
}
