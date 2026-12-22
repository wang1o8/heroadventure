import { useEffect, useState } from 'react';

export interface IntroCue {
  id: number;
  startMs: number;
  endMs: number;
  text: string;
}

interface IntroCutsceneProps {
  cues: IntroCue[];
  onFinish: () => void;
}

export function IntroCutscene({ cues, onFinish }: IntroCutsceneProps) {
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    const start = performance.now();
    const timer = window.setInterval(() => {
      const ms = performance.now() - start;
      setElapsed(ms);
      const lastEnd = cues.length > 0 ? cues[cues.length - 1].endMs + 1200 : 12000;
      if (ms >= lastEnd) {
        window.clearInterval(timer);
        onFinish();
      }
    }, 80);
    return () => window.clearInterval(timer);
  }, [cues, onFinish]);

  const activeCue = cues.find((c) => elapsed >= c.startMs && elapsed <= c.endMs + 450);

  return (
    <div className="r-intro-screen" onClick={onFinish}>
      <div className="r-intro-bg" />
      <div className="r-intro-overlay" />
      <div className="r-intro-caption">
        {activeCue ? (
          <p key={activeCue.id} className="r-intro-text">
            {activeCue.text}
          </p>
        ) : (
          <p className="r-intro-text dim">Đại Hiệp Lập Chí Truyện</p>
        )}
      </div>
      <button
        className="r-intro-skip"
        onClick={(e) => {
          e.stopPropagation();
          onFinish();
        }}
      >
        Bỏ qua mở màn →
      </button>
    </div>
  );
}
