import { useEffect, useRef, useState } from 'react';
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
  const [status, setStatus] = useState<string>('Canh kim chỉ vào vùng Vàng Tâm Điểm rồi bấm Đập Mỏ!');
  const [batchCount, setBatchCount] = useState(3);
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
    const id = window.setInterval(() => {
      setCursor((prev) => {
        let next = prev + dirRef.current * 0.032;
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
  }, [runningBar, tab]);

  const handleStrike = () => {
    const res = mgr.strike(cursor, { skillLevel, staminaAvailable: stamina });
    if (res.staminaSpent > 0) {
      onConsumeStamina(res.staminaSpent);
    }
    for (const y of res.yields) {
      onGrantYield(y.itemId, y.qty, res.xpGained);
    }
    if (res.yields.length === 0 && res.xpGained > 0) {
      onGrantYield('', 0, res.xpGained);
    }
    setStatus(res.message);
  };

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
    for (const y of res.yields) {
      onGrantYield(y.itemId, y.qty, res.lifeSkillXpGained);
    }
    setStatus(res.message);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="r-panel-card orig-menu-shell" style={{ maxWidth: 820 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>⛏ Khai Khoáng &amp; Thu Thập Tài Nguyên</h2>
            <p className="modal-sub">
              Kỹ năng Khai khoáng Lv.{skillLevel} · Thể lực: {stamina} · Độ bền công cụ: {mgr.toolDurability}/{mgr.maxToolDurability}
            </p>
          </div>
          <button type="button" className="btn btn-icon" onClick={onClose} aria-label="Đóng">×</button>
        </div>

        <div className="rel-tools" style={{ marginBottom: 12 }}>
          <button type="button" className={`btn ${tab === 'interactive' ? 'active' : ''}`} onClick={() => setTab('interactive')}>
            ⛏ MiningUI (Canh nhịp điểm ngọt)
          </button>
          <button type="button" className={`btn ${tab === 'batch' ? 'active' : ''}`} onClick={() => setTab('batch')}>
            📦 MiningBatchUI (Khai thác hàng loạt · {batches.length} cụm)
          </button>
        </div>

        {status && (
          <div className="r-box" style={{ marginBottom: 12, borderColor: '#c7a269', color: '#ffe3a8' }}>
            {status}
          </div>
        )}

        {tab === 'interactive' ? (
          <div className="r-box">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <select
                value={selectedNodeId}
                onChange={(e) => {
                  setSelectedNodeId(e.target.value);
                  mgr.startInteractiveNode(e.target.value);
                }}
              >
                {nodes.slice(0, 48).map((n) => (
                  <option key={n.uid} value={n.id}>
                    {n.name} (Cấp {n.level} · Trữ lượng {n.maxNum})
                  </option>
                ))}
              </select>
              <span className="pill">Tiến độ: {mgr.progress}% · Lượt còn: {mgr.remainingCharges}</span>
            </div>

            <div
              style={{
                position: 'relative',
                height: 36,
                background: '#17120d',
                border: '1px solid #8a6d43',
                marginBottom: 14,
                overflow: 'hidden',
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
                  background: 'rgba(242, 208, 107, 0.45)',
                }}
              />
              <div
                style={{
                  position: 'absolute',
                  left: `${cursor * 100}%`,
                  top: 0,
                  bottom: 0,
                  width: 6,
                  transform: 'translateX(-50%)',
                  background: '#ffdf85',
                  boxShadow: '0 0 8px #ffdf85',
                }}
              />
            </div>

            <div style={{ display: 'flex', gap: 10 }}>
              <button type="button" className="btn btn-accent" onClick={handleStrike}>
                ⚒ Giáng Cuốc / Thu Thập
              </button>
              <button type="button" className="btn" onClick={() => setRunningBar((v) => !v)}>
                {runningBar ? '⏸ Tạm dừng thanh nhịp' : '▶ Tiếp tục thanh nhịp'}
              </button>
              <button type="button" className="btn" onClick={() => { mgr.toolDurability = 100; setStatus('Đã mài sắc lại công cụ (100% độ bền).'); }}>
                🔧 Sửa công cụ
              </button>
            </div>
          </div>
        ) : (
          <div className="r-box">
            <h3>Thu Thập Hàng Loạt (MiningBatchData)</h3>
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
