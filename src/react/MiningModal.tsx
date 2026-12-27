import { useCallback, useEffect, useRef, useState } from 'react';
import {
  MiningManager,
  loadMiningDataset,
  type MiningBatchData,
  type MiningNodeData,
} from '../systems/miningSystem';

export interface MiningModalProps {
  initialNodeId?: string;
  skillLevel: number;
  stamina: number;
  onConsumeStamina: (amount: number) => boolean;
  onGrantYield: (itemId: string, qty: number, xp: number) => void;
  onClose: () => void;
}

export function MiningModal({
  initialNodeId,
  skillLevel,
  stamina,
  onConsumeStamina,
  onGrantYield,
  onClose,
}: MiningModalProps) {
  const [mgr] = useState(() => new MiningManager());
  const [tab, setTab] = useState<'interactive' | 'batch'>('interactive');
  const [nodes, setNodes] = useState<MiningNodeData[]>([]);
  const [batches, setBatches] = useState<MiningBatchData[]>([]);
  const [selectedNodeId, setSelectedNodeId] = useState<string>(initialNodeId ?? '');
  const [selectedBatchId, setSelectedBatchId] = useState<string>('');
  const [cursor, setCursor] = useState(0.5);
  const [runningBar, setRunningBar] = useState(true);
  const [swinging, setSwinging] = useState(false);
  const [lastQuality, setLastQuality] = useState<'perfect' | 'good' | 'miss' | null>(null);
  const [status, setStatus] = useState<string>('Canh kim chỉ vào tâm mạch Vàng rồi bấm Giáng Cuốc [Space]!');
  const [batchCount, setBatchCount] = useState(3);
  const [, setTick] = useState(0);
  const dirRef = useRef(1);

  useEffect(() => {
    let alive = true;
    void loadMiningDataset()
      .then((ds) => {
        if (!alive) return;
        mgr.setDataset(ds);
        setNodes(ds.nodes);
        setBatches(ds.batches);
        const startNode = mgr.startInteractiveNode(initialNodeId ?? ds.nodes[0]?.id);
        if (startNode) setSelectedNodeId(startNode.id);
        if (ds.batches[0]) setSelectedBatchId(ds.batches[0].id);
        setTick((t) => t + 1);
      })
      .catch((err) => {
        if (alive) setStatus(String(err));
      });
    return () => {
      alive = false;
    };
  }, [mgr, initialNodeId]);

  useEffect(() => {
    if (!runningBar || tab !== 'interactive') return;
    const speed = 0.032 - Math.min(0.01, skillLevel * 0.0015);
    const id = window.setInterval(() => {
      setCursor((prev) => {
        let next = prev + dirRef.current * speed;
        if (next >= 1) {
          next = 1;
          dirRef.current = -1;
        } else if (next <= 0) {
          next = 0;
          dirRef.current = 1;
        }
        return next;
      });
    }, 30);
    return () => window.clearInterval(id);
  }, [runningBar, tab, skillLevel]);

  const handleStrike = useCallback(() => {
    setSwinging(true);
    window.setTimeout(() => setSwinging(false), 180);

    const res = mgr.strike(cursor, { skillLevel, staminaAvailable: stamina });
    if (res.staminaSpent > 0) {
      onConsumeStamina(res.staminaSpent);
    }
    res.yields.forEach((y, idx) => {
      onGrantYield(y.itemId, y.qty, idx === 0 ? res.xpGained : 0);
    });
    if (res.yields.length === 0 && res.xpGained > 0) {
      onGrantYield('', 0, res.xpGained);
    }
    setLastQuality(res.quality);
    setStatus(res.message);
    setTick((t) => t + 1);
  }, [mgr, cursor, skillLevel, stamina, onConsumeStamina, onGrantYield]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (e.code === 'Space' && tab === 'interactive') {
        e.preventDefault();
        handleStrike();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleStrike, onClose, tab]);

  const handleBatch = () => {
    const batch = batches.find((b) => b.id === selectedBatchId) ?? batches[0];
    if (!batch) return;
    const needStamina = Math.max(1, batchCount * 4);
    if (stamina < needStamina) {
      setStatus(`Không đủ Thể lực (cần ${needStamina}).`);
      return;
    }
    onConsumeStamina(needStamina);
    const res = mgr.batchHarvest(batch, batchCount, skillLevel);
    res.yields.forEach((y, idx) => {
      onGrantYield(y.itemId, y.qty, idx === 0 ? res.lifeSkillXpGained : 0);
    });
    if (res.yields.length === 0 && res.lifeSkillXpGained > 0) {
      onGrantYield('', 0, res.lifeSkillXpGained);
    }
    setStatus(res.message);
    setTick((t) => t + 1);
  };

  return (
    <div data-guide="Mining" className="modal-backdrop" onClick={onClose}>
      <div className="r-panel-card orig-menu-shell" style={{ maxWidth: 820 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>⛏ Khai Khoáng &amp; Thu Thập Tài Nguyên</h2>
            <p className="modal-sub">
              Kỹ năng Khai khoáng Lv.{skillLevel} · Thể lực: {stamina} · Độ bền cuốc: {mgr.toolDurability}/{mgr.maxToolDurability}
            </p>
          </div>
          <button type="button" className="btn btn-icon" onClick={onClose} aria-label="Đóng">×</button>
        </div>

        <div className="rel-tools" style={{ marginBottom: 12 }}>
          <button type="button" className={`btn ${tab === 'interactive' ? 'active' : ''}`} onClick={() => setTab('interactive')}>
            ⛏ Khai Khoáng Canh Nhịp
          </button>
          <button type="button" className={`btn ${tab === 'batch' ? 'active' : ''}`} onClick={() => setTab('batch')}>
            📦 Khai Thác Hàng Loạt ({batches.length} cụm)
          </button>
        </div>

        {status && (
          <div className="r-box" style={{ marginBottom: 12, borderColor: '#c7a269', color: '#ffe3a8' }}>
            {status}
          </div>
        )}

        {tab === 'interactive' ? (
          <div className="r-box">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, gap: 10, flexWrap: 'wrap' }}>
              <select
                value={selectedNodeId}
                onChange={(e) => {
                  setSelectedNodeId(e.target.value);
                  mgr.startInteractiveNode(e.target.value);
                  setTick((t) => t + 1);
                }}
              >
                {nodes.map((n) => (
                  <option key={n.uid} value={n.id}>
                    {n.name} (Cấp {n.level} · Trữ lượng {n.maxNum})
                  </option>
                ))}
              </select>
              <span className="pill">Tiến độ mạch quặng: {mgr.progress}% · Lượt còn: {mgr.remainingCharges}</span>
            </div>

            {/* Visual Rock Vein Arena with miningbg.png & miningToolBg.png */}
            <div
              onClick={handleStrike}
              role="button"
              tabIndex={0}
              aria-label="Mạch khoáng thạch — nhấn để giáng cuốc"
              style={{
                position: 'relative',
                height: 180,
                borderRadius: 8,
                overflow: 'hidden',
                border: '1px solid #9c7a49',
                marginBottom: 12,
                cursor: 'pointer',
                backgroundImage: 'url(./assets/ui/minigames/miningbg.png)',
                backgroundSize: 'cover',
                backgroundPosition: 'center',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  background: 'radial-gradient(circle, rgba(25,18,12,0.18), rgba(14,10,7,0.62))',
                }}
              />
              <img
                src="./assets/ui/minigames/miningToolBg.png"
                alt="Cuốc khai khoáng"
                style={{
                  position: 'relative',
                  zIndex: 1,
                  height: 82,
                  objectFit: 'contain',
                  transform: swinging ? 'rotate(-36deg) scale(1.12)' : 'rotate(8deg) scale(1)',
                  transition: 'transform 0.14s ease',
                  filter: lastQuality === 'perfect' ? 'drop-shadow(0 0 12px #ffd86b)' : 'drop-shadow(0 3px 6px rgba(0,0,0,0.75))',
                }}
              />
              <span
                style={{
                  position: 'relative',
                  zIndex: 1,
                  marginTop: 8,
                  padding: '3px 10px',
                  borderRadius: 12,
                  background: 'rgba(20, 14, 9, 0.72)',
                  color: '#ffe8b5',
                  fontSize: 12.5,
                }}
              >
                {mgr.activeNode?.name ?? 'Mỏ khoáng'} · Nhấn vào mỏ đá hoặc bấm [Space] để giáng cuốc
              </span>
            </div>

            {/* Authentic miningprogressbg + miningprogress bar */}
            <div style={{ marginBottom: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
                <span>Tiến độ tách quặng</span>
                <span>{mgr.progress}%</span>
              </div>
              <div
                style={{
                  position: 'relative',
                  height: 22,
                  borderRadius: 4,
                  overflow: 'hidden',
                  backgroundImage: 'url(./assets/ui/minigames/miningprogressbg.png)',
                  backgroundSize: '100% 100%',
                  border: '1px solid #7d623b',
                }}
              >
                <div
                  style={{
                    width: `${mgr.progress}%`,
                    height: '100%',
                    backgroundImage: 'url(./assets/ui/minigames/miningprogress.png)',
                    backgroundSize: 'cover',
                    transition: 'width 0.16s ease',
                  }}
                />
              </div>
            </div>

            {/* Sweet-Spot Gauge */}
            <div
              onClick={handleStrike}
              role="button"
              tabIndex={0}
              aria-label="Thanh canh nhịp khai khoáng"
              style={{
                position: 'relative',
                height: 38,
                background: '#17120d',
                border: '1px solid #8a6d43',
                borderRadius: 6,
                marginBottom: 14,
                overflow: 'hidden',
                cursor: 'pointer',
              }}
            >
              <div
                style={{
                  position: 'absolute',
                  left: '25%',
                  width: '50%',
                  top: 0,
                  bottom: 0,
                  background: 'rgba(92, 168, 79, 0.25)',
                }}
              />
              <div
                style={{
                  position: 'absolute',
                  left: '40%',
                  width: '20%',
                  top: 0,
                  bottom: 0,
                  background: 'rgba(242, 208, 107, 0.48)',
                }}
              />
              <div
                style={{
                  position: 'absolute',
                  left: `${cursor * 100}%`,
                  top: 0,
                  bottom: 0,
                  width: 7,
                  transform: 'translateX(-50%)',
                  background: '#ffdf85',
                  boxShadow: '0 0 8px #ffdf85',
                }}
              />
            </div>

            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-accent" onClick={handleStrike}>
                ⚒ Giáng Cuốc [Space]
              </button>
              <button type="button" className="btn" onClick={() => setRunningBar((v) => !v)}>
                {runningBar ? '⏸ Tạm dừng thanh nhịp' : '▶ Tiếp tục thanh nhịp'}
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  mgr.toolDurability = 100;
                  setStatus('Đã mài sắc lại công cụ (100% độ bền).');
                  setTick((t) => t + 1);
                }}
              >
                🔧 Sửa công cụ
              </button>
            </div>
          </div>
        ) : (
          <div className="r-box">
            <h3>Thu Thập Hàng Loạt</h3>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 12, flexWrap: 'wrap' }}>
              <select value={selectedBatchId} onChange={(e) => setSelectedBatchId(e.target.value)}>
                {batches.map((b) => (
                  <option key={b.uid} value={b.id}>
                    {b.id} (Lv.{b.level} · Max {b.maxNum})
                  </option>
                ))}
              </select>
              <label>
                Số lượt đào:{' '}
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={batchCount}
                  onChange={(e) => setBatchCount(Math.max(1, Math.min(10, Number(e.target.value))))}
                  style={{ width: 64, padding: '4px 8px' }}
                />
              </label>
              <button type="button" className="btn btn-accent" onClick={handleBatch}>
                📦 Khai Thác Hàng Loạt (-{batchCount * 4} Thể lực)
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
