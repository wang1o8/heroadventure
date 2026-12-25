import { useEffect, useState } from 'react';
import type { KungfuDef } from '../core/kungfuSystem';
import {
  DynamicKungfuManager,
  UITailorPanel,
  loadTailorAndForge,
  type TailorRecipeEntry,
} from '../systems/craftAdvancedSystem';

export interface CustomKungfuTailorModalProps {
  initialTab?: 'kungfu' | 'tailor';
  learnedKungfus: Array<{ def: KungfuDef; level: number }>;
  armorSkillLevel: number;
  silver: number;
  hasItem: (itemId: string, qty: number) => boolean;
  consumeItem: (itemId: string, qty: number) => boolean;
  grantItem: (itemId: string, qty?: number) => void;
  deductSilver: (amt: number) => boolean;
  onRegisterCustomKungfu: (def: KungfuDef) => void;
  dynamicKungfuManager?: DynamicKungfuManager;
  onClose: () => void;
}

export function CustomKungfuTailorModal({
  initialTab = 'kungfu',
  learnedKungfus,
  armorSkillLevel,
  silver,
  hasItem,
  consumeItem,
  grantItem,
  deductSilver,
  onRegisterCustomKungfu,
  dynamicKungfuManager: extDynMgr,
  onClose,
}: CustomKungfuTailorModalProps) {
  const [dynMgr] = useState(() => extDynMgr ?? new DynamicKungfuManager());
  const [tailorMgr] = useState(() => new UITailorPanel());

  const [tab, setTab] = useState<'kungfu' | 'tailor'>(initialTab);
  const [customName, setCustomName] = useState('');
  const [pickA, setPickA] = useState<string>(learnedKungfus[0]?.def.id ?? '');
  const [pickB, setPickB] = useState<string>(learnedKungfus[1]?.def.id ?? '');
  const [recipes, setRecipes] = useState<TailorRecipeEntry[]>([]);
  const [status, setStatus] = useState<string>('');
  const [, setTick] = useState(0);

  useEffect(() => {
    let alive = true;
    void loadTailorAndForge()
      .then((ds) => {
        if (!alive) return;
        tailorMgr.setDataset(ds);
        const armor = tailorMgr.getArmorRecipes();
        setRecipes(armor.length > 0 ? armor : tailorMgr.getAllCraftRecipes().slice(0, 40));
      })
      .catch((err) => {
        if (alive) setStatus(String(err));
      });
    return () => {
      alive = false;
    };
  }, [tailorMgr]);

  const handleFuse = () => {
    const a = learnedKungfus.find((x) => x.def.id === pickA);
    const b = learnedKungfus.find((x) => x.def.id === pickB);
    if (!a || !b) {
      setStatus('Cần chọn đủ 2 bộ võ học đã lĩnh hội.');
      return;
    }
    const res = dynMgr.createCustomKungfu({
      name: customName,
      sourceA: a.def,
      sourceB: b.def,
      levelA: a.level,
      levelB: b.level,
      silverCost: 300,
      getSilver: () => silver,
      deductSilver,
    });
    setStatus(res.message);
    if (res.ok && res.kungfuDef) {
      onRegisterCustomKungfu(res.kungfuDef);
      setCustomName('');
      setTick((t) => t + 1);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="r-panel-card orig-menu-shell" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>📜 Sáng Chế Võ Học &amp; Nghề May Mặc</h2>
            <p className="modal-sub">UIPageCreateKungfu · UITailorPanel (421 Tinh Luyện Từ Điều)</p>
          </div>
          <div className="r-panel-head-right">
            <span className="pill">💰 {silver} Bạc</span>
            <button type="button" className="btn btn-icon" onClick={onClose} aria-label="Đóng">×</button>
          </div>
        </div>

        <div className="rel-tools" style={{ marginBottom: 12 }}>
          <button type="button" className={`btn ${tab === 'kungfu' ? 'active' : ''}`} onClick={() => setTab('kungfu')}>
            ⚔ Tự Sáng Chế Võ Công ({dynMgr.customKungfus.length})
          </button>
          <button type="button" className={`btn ${tab === 'tailor' ? 'active' : ''}`} onClick={() => setTab('tailor')}>
            🧵 Bàn May Mặc &amp; Chế Phòng Cụ ({recipes.length})
          </button>
        </div>

        {status && (
          <div className="r-box" style={{ marginBottom: 12, borderColor: '#c7a269', color: '#ffe3a8' }}>
            {status}
          </div>
        )}

        {tab === 'kungfu' ? (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
            <div className="r-box">
              <h3>Dung Hợp 2 Bộ Võ Học (Đạt Tầng 5+, Phí 300 Bạc)</h3>
              <label style={{ display: 'block', marginBottom: 8 }}>
                Tên tuyệt học mới:
                <input
                  type="text"
                  placeholder="VD: Vô Danh Phá Vân Kiếm"
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  style={{ width: '100%', padding: '6px 8px', marginTop: 4 }}
                />
              </label>

              <label style={{ display: 'block', marginBottom: 8 }}>
                Võ công nền tảng 1:
                <select value={pickA} onChange={(e) => setPickA(e.target.value)} style={{ width: '100%', marginTop: 4 }}>
                  {learnedKungfus.map((k) => (
                    <option key={k.def.id} value={k.def.id}>
                      {k.def.name} (Tầng {k.level} · {k.def.category})
                    </option>
                  ))}
                </select>
              </label>

              <label style={{ display: 'block', marginBottom: 12 }}>
                Võ công dung hợp 2:
                <select value={pickB} onChange={(e) => setPickB(e.target.value)} style={{ width: '100%', marginTop: 4 }}>
                  {learnedKungfus.map((k) => (
                    <option key={k.def.id} value={k.def.id}>
                      {k.def.name} (Tầng {k.level} · {k.def.category})
                    </option>
                  ))}
                </select>
              </label>

              <button type="button" className="btn btn-accent" onClick={handleFuse}>
                ✨ Sáng Chế Tuyệt Học (300 Bạc)
              </button>
            </div>

            <div className="r-box">
              <h3>Võ Học Đã Sáng Chế</h3>
              {dynMgr.customKungfus.length === 0 ? (
                <p className="r-muted">Chưa có tuyệt học tự sáng chế nào.</p>
              ) : (
                dynMgr.customKungfus.map((c) => (
                  <div key={c.id} className="r-row-card" style={{ padding: 8, marginBottom: 8 }}>
                    <strong>{c.name}</strong> <span className="r-tag">{c.category}</span>
                    <div className="r-muted" style={{ fontSize: 12, marginTop: 4 }}>{c.desc}</div>
                  </div>
                ))
              )}
            </div>
          </div>
        ) : (
          <div className="r-box">
            <h3>UITailorPanel — May Y Phục &amp; Giáp Trụ (Kỹ năng Chế phòng cụ Lv.{armorSkillLevel})</h3>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, maxHeight: 380, overflow: 'auto' }}>
              {recipes.map((r) => (
                <div key={r.uid} className="r-row-card" style={{ padding: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <strong>{r.name}</strong>
                    <div className="r-muted" style={{ fontSize: 12 }}>
                      Yêu cầu Lv.{r.abilityLv} · Nguyên liệu:{' '}
                      {r.materials.map((m) => `#${m.k} x${m.v[0] ?? 1}`).join(', ')}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm btn-accent"
                    onClick={() => {
                      const res = tailorMgr.tailorCraft({
                        recipe: r,
                        armorSkillLevel,
                        hasItem,
                        consumeItem,
                        grantItem,
                      });
                      setStatus(res.message);
                      setTick((t) => t + 1);
                    }}
                  >
                    🧵 May Chế
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
