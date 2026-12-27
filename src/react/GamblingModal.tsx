import { useEffect, useState } from 'react';
import {
  UIPaiGow,
  UISicBo,
  loadSicBoConfig,
  type PaiGowRoundResult,
  type SicBoBetKind,
  type SicBoRollResult,
  type SicBoTableConfig,
} from '../systems/gamblingSystem';

export interface GamblingModalProps {
  initialMode?: 'sicbo' | 'paigow';
  silver: number;
  stealLevel: number;
  agility: number;
  addSilver: (delta: number) => void;
  onRoundOutcome?: (won: boolean) => void;
  onCheatCaught?: (bankerName: string) => void;
  onClose: () => void;
}

export function GamblingModal({
  initialMode = 'sicbo',
  silver,
  stealLevel,
  agility,
  addSilver,
  onRoundOutcome,
  onCheatCaught,
  onClose,
}: GamblingModalProps) {
  const [mode, setMode] = useState<'sicbo' | 'paigow'>(initialMode);
  const [sicbo] = useState(() => new UISicBo());
  const [paigow] = useState(() => new UIPaiGow());
  const [tables, setTables] = useState<SicBoTableConfig[]>([]);
  const [activeTableId, setActiveTableId] = useState<string>('');
  const [betKind, setBetKind] = useState<SicBoBetKind>('big');
  const [betValue, setBetValue] = useState<number>(10);
  const [stake, setStake] = useState<number>(50);
  const [enableCheat, setEnableCheat] = useState(false);
  const [cheatDieIndex, setCheatDieIndex] = useState<0 | 1 | 2>(0);
  const [cheatDesiredFace, setCheatDesiredFace] = useState<number>(6);
  const [lastSicBo, setLastSicBo] = useState<SicBoRollResult | null>(null);
  const [lastPaiGow, setLastPaiGow] = useState<PaiGowRoundResult | null>(null);
  const [status, setStatus] = useState<string>('');

  useEffect(() => {
    let alive = true;
    void loadSicBoConfig()
      .then((cfg) => {
        if (!alive) return;
        sicbo.tables = cfg.tables;
        sicbo.activeTable = cfg.tables[0] ?? null;
        setTables(cfg.tables);
        if (cfg.tables[0]) setActiveTableId(cfg.tables[0].id);
      })
      .catch((err) => {
        if (alive) setStatus(String(err));
      });
    return () => {
      alive = false;
    };
  }, [sicbo]);

  const activeTable = tables.find((t) => t.id === activeTableId) ?? sicbo.activeTable;

  const rollSicBo = () => {
    if (stake <= 0 || silver < stake) {
      setStatus(`Không đủ ${stake} Bạc để đặt cược.`);
      return;
    }
    addSilver(-stake);
    const res = sicbo.playRound(
      [{ kind: betKind, value: betValue, stake }],
      enableCheat
        ? {
            cheat: {
              dieIndex: cheatDieIndex,
              desiredFace: cheatDesiredFace,
              stealLevel,
              agility,
            },
          }
        : undefined,
    );
    if (res.totalPayout > 0) {
      addSilver(res.totalPayout);
    }
    onRoundOutcome?.(!res.caughtCheating && res.netProfit > 0);
    setLastSicBo(res);
    setStatus(res.summary);
    if (res.caughtCheating) {
      onCheatCaught?.(activeTable?.banker ?? 'Nhà cái');
    }
  };

  const playPaiGow = (cheatSwap: boolean) => {
    if (stake <= 0 || silver < stake) {
      setStatus(`Không đủ ${stake} Bạc để đặt cược Bài Cửu.`);
      return;
    }
    addSilver(-stake);
    const res = paigow.playRound(stake, cheatSwap);
    if (res.payout > 0) {
      addSilver(res.payout);
    }
    onRoundOutcome?.(res.outcome === 'win');
    setLastPaiGow(res);
    setStatus(res.message);
  };

  return (
    <div data-guide="Gambling" className="modal-backdrop" onClick={onClose}>
      <div className="r-panel-card orig-menu-shell" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>🎲 Sòng Bạc Giang Hồ — Tài Xỉu &amp; Bài Cửu</h2>
            <p className="modal-sub">
              {activeTable ? `Bàn: ${activeTable.name} · Nhà cái: ${activeTable.banker}` : 'Tụ Tài Phường · Trường Nhạc Quỹ Phường'}
            </p>
          </div>
          <div className="r-panel-head-right">
            <span className="pill">💰 {silver} Bạc</span>
            <span className="pill">👁 Nghi ngờ: {sicbo.cheat.suspicion}%</span>
            <button type="button" className="btn btn-icon" onClick={onClose} aria-label="Đóng">×</button>
          </div>
        </div>

        <div className="rel-tools" style={{ marginBottom: 12 }}>
          <button type="button" className={`btn ${mode === 'sicbo' ? 'active' : ''}`} onClick={() => setMode('sicbo')}>
            🎲 Đổ Xúc Xắc (Tài Xỉu · {tables.length} bàn)
          </button>
          <button type="button" className={`btn ${mode === 'paigow' ? 'active' : ''}`} onClick={() => setMode('paigow')}>
            🀄 Bài Cửu (Pai Gow 32 quân)
          </button>
          <select
            value={activeTableId}
            onChange={(e) => {
              setActiveTableId(e.target.value);
              sicbo.selectTable(e.target.value);
            }}
          >
            {tables.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} (Vốn min {t.enterCost})
              </option>
            ))}
          </select>
        </div>

        {status && (
          <div
            className="r-box"
            style={{
              marginBottom: 12,
              borderColor: lastSicBo?.caughtCheating ? '#e05252' : '#c7a269',
              color: lastSicBo?.caughtCheating ? '#ff9d9d' : '#ffe4a8',
            }}
          >
            {status}
          </div>
        )}

        {mode === 'sicbo' ? (
          <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: 14 }}>
            <div className="r-box">
              <h3>Cửa Đặt Cược (UISicBo)</h3>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
                {(
                  [
                    ['big', 'Tài (11-17) 1:1'],
                    ['small', 'Xỉu (4-10) 1:1'],
                    ['odd', 'Lẻ 1:1'],
                    ['even', 'Chẵn 1:1'],
                    ['any_triple', 'Bộ Ba Bất Kỳ 1:24'],
                    ['specific_triple', 'Bộ Ba Cụ Thể 1:150'],
                    ['total', 'Tổng Điểm'],
                    ['single', 'Mặt Đơn'],
                  ] as Array<[SicBoBetKind, string]>
                ).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    className={`btn ${betKind === k ? 'active btn-accent' : ''}`}
                    onClick={() => setBetKind(k)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {(betKind === 'total' || betKind === 'single' || betKind === 'specific_triple') && (
                <div style={{ marginBottom: 10 }}>
                  <label>
                    Giá trị chọn ({betKind === 'total' ? '4..17' : '1..6'}):{' '}
                    <input
                      type="number"
                      min={betKind === 'total' ? 4 : 1}
                      max={betKind === 'total' ? 17 : 6}
                      value={betValue}
                      onChange={(e) => setBetValue(Number(e.target.value))}
                      style={{ width: 80, padding: '4px 8px' }}
                    />
                  </label>
                </div>
              )}

              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
                <span>Tiền cược:</span>
                {[20, 50, 100, 300, 500].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    className={`btn btn-sm ${stake === amt ? 'active btn-accent' : ''}`}
                    onClick={() => setStake(amt)}
                  >
                    {amt}
                  </button>
                ))}
              </div>

              <div className="r-box" style={{ background: '#1c1510', marginBottom: 12 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={enableCheat}
                    onChange={(e) => setEnableCheat(e.target.checked)}
                  />
                  <strong>SicBoCheatComponent — Tráo xúc xắc bằng Ám Thủ</strong> (Ám thủ Lv.{stealLevel}, Thân pháp {agility})
                </label>
                {enableCheat && (
                  <div style={{ display: 'flex', gap: 10, marginTop: 8, flexWrap: 'wrap' }}>
                    <select
                      value={cheatDieIndex}
                      onChange={(e) => setCheatDieIndex(Number(e.target.value) as 0 | 1 | 2)}
                    >
                      <option value={0}>Xúc xắc #1</option>
                      <option value={1}>Xúc xắc #2</option>
                      <option value={2}>Xúc xắc #3</option>
                    </select>
                    <select
                      value={cheatDesiredFace}
                      onChange={(e) => setCheatDesiredFace(Number(e.target.value))}
                    >
                      {[1, 2, 3, 4, 5, 6].map((f) => (
                        <option key={f} value={f}>Ép về {f} điểm</option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <button
                type="button"
                className="btn btn-accent"
                disabled={silver < stake}
                onClick={rollSicBo}
              >
                🎲 Xóc Bát &amp; Mở Thưởng ({stake} Bạc)
              </button>
            </div>

            <div className="r-box">
              <h3>Kết Quả Mở Bát</h3>
              {lastSicBo ? (
                <div>
                  <div style={{ display: 'flex', gap: 12, fontSize: 28, marginBottom: 10 }}>
                    {lastSicBo.dice.map((d, i) => (
                      <span key={i} className="ivory-die" aria-label={String(d)}>
                        {String.fromCodePoint(0x267f + d)}
                      </span>
                    ))}
                  </div>
                  <p>Tổng điểm: <strong>{lastSicBo.sum}</strong> {lastSicBo.isTriple ? '· BỘ BA!' : ''}</p>
                  <p style={{ color: lastSicBo.netProfit >= 0 ? '#7ae5a0' : '#ff8c8c' }}>
                    Lãi/Lỗ: {lastSicBo.netProfit >= 0 ? `+${lastSicBo.netProfit}` : lastSicBo.netProfit} Bạc
                  </p>
                </div>
              ) : (
                <p className="r-muted">Chưa mở bát nào trong phiên này.</p>
              )}
            </div>
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
            <div className="r-box">
              <h3>Chia Bài Cửu</h3>
              <p className="r-muted" style={{ marginBottom: 12 }}>
                Bộ bài 32 quân truyền thống (Thiên, Địa, Nhân, Hòa, Chí Tôn Bảo). Đặt cược rồi so điểm với Nhà cái.
              </p>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
                {[50, 100, 250, 500].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    className={`btn btn-sm ${stake === amt ? 'active btn-accent' : ''}`}
                    onClick={() => setStake(amt)}
                  >
                    Cược {amt} Bạc
                  </button>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="btn btn-accent" disabled={silver < stake} onClick={() => playPaiGow(false)}>
                  🀄 Chia Bài So Điểm ({stake} Bạc)
                </button>
                <button type="button" className="btn" disabled={silver < stake || stealLevel < 1} onClick={() => playPaiGow(true)}>
                  👁 Tráo Bài (Ám thủ Lv.{stealLevel})
                </button>
              </div>
            </div>

            <div className="r-box">
              <h3>Bàn So Bài</h3>
              {lastPaiGow ? (
                <div>
                  <p>
                    <strong>Bạn:</strong> {lastPaiGow.playerTiles.map((t) => t.name).join(' + ')} →{' '}
                    <span className="r-tag">{lastPaiGow.playerScore.label}</span>
                  </p>
                  <p style={{ marginTop: 8 }}>
                    <strong>Nhà cái:</strong> {lastPaiGow.bankerTiles.map((t) => t.name).join(' + ')} →{' '}
                    <span className="r-tag">{lastPaiGow.bankerScore.label}</span>
                  </p>
                </div>
              ) : (
                <p className="r-muted">Chưa chia ván Bài Cửu nào.</p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
