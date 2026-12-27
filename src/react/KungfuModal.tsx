import { confirmAction } from '../ui/confirmAction';
import { useState } from 'react';
import {
  KUNGFU_TIER_LABELS,
  RARITY_NAMES,
  type KungfuDef,
  type KungfuSystem,
} from '../core/kungfuSystem';
import { PartySidebar, type PartyMemberSummary } from './PartySidebar';

interface KungfuModalProps {
  kungfu: KungfuSystem;
  isAdmin: boolean;
  partyMembers: PartyMemberSummary[];
  petName?: string;
  petPortraitId?: string;
  onCultivateKungfu: (id: string) => void;
  onAdminLearnKungfu: (id: string) => void;
  manuals: import('../core/manualLearning').ManualActions;
  onAdminUnlockAllKungfu: () => void;
  onSetActiveCultivate: (id: string) => void;
  onSetMainInternal: (id: string) => void;
  onToggleEquipExternal: (id: string) => void;
  onOpenMeridian: () => void;
  onClose: () => void;
}

type CatFilter = 'books' | 'learned' | 'internal' | 'external' | 'ultimate' | 'bond';

const CAT_TABS: Array<{ id: CatFilter; label: string }> = [
  { id: 'books', label: 'Bí tịch' },
  { id: 'learned', label: 'Đã học' },
  { id: 'internal', label: 'Nội công' },
  { id: 'external', label: 'Ngoại công' },
  { id: 'ultimate', label: 'Tuyệt chiêu' },
  { id: 'bond', label: 'Hợp kích' },
];

const CAT_LABEL: Record<string, string> = {
  internal: 'Nội công',
  external: 'Ngoại công',
  ultimate: 'Tuyệt chiêu',
  bond: 'Hợp kích',
  lightness: 'Khinh công',
};

function fold(s: string) {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/đ/g, 'd');
}

export function KungfuModal({
  kungfu,
  isAdmin,
  partyMembers,
  petName,
  petPortraitId,
  onCultivateKungfu,
  manuals, onAdminLearnKungfu,
  onAdminUnlockAllKungfu,
  onSetActiveCultivate,
  onSetMainInternal,
  onToggleEquipExternal,
  onOpenMeridian,
  onClose,
}: KungfuModalProps) {
  const [tab, setTab] = useState<CatFilter>('learned');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const learnedList = kungfu.getLearnedList();
  const [selectedId, setSelectedId] = useState<string>(
    kungfu.activeCultivateId || kungfu.equippedInternal || learnedList[0]?.id || kungfu.catalog[0]?.id || '',
  );

  const bonus = kungfu.getTotalBonus();
  const needle = fold(query.trim());

  const owned = manuals.owned();
  const filtered = (() => {
    const base = tab === 'books' ? owned.map(m => m.skill) : tab === 'learned'
      ? kungfu.getLearnedList()
      : kungfu.catalog.filter((k) => k.category === tab);
    if (!needle) return base;
    return base.filter((k) => fold(`${k.name} ${k.outerType ?? ''} ${k.desc}`).includes(needle));
  })();

  const pageSize = 30;
  const maxPage = Math.max(0, Math.ceil(filtered.length / pageSize) - 1);
  const safePage = Math.min(page, maxPage);
  const visible = filtered.slice(safePage * pageSize, safePage * pageSize + pageSize);

  const selected: KungfuDef | undefined = visible.find(k => k.id === selectedId) ?? visible[0];
  const manual = owned.find(m => m.skill.id === selected?.id);
  const selLv = selected ? (kungfu.levels[selected.id] ?? 0) : 0;
  const selCurExp = selected ? (kungfu.kfExp[selected.id] ?? 0) : 0;
  const selNeedExp = selected ? kungfu.getExpToNextTier(selected) : 100;
  const selRemainExp = Math.max(0, selNeedExp - selCurExp);
  const selMaxed = selected ? selLv >= selected.maxLevel : false;
  const isMainInt = selected ? kungfu.equippedInternal === selected.id : false;
  const isEqExt = selected ? kungfu.equippedExternals.includes(selected.id) : false;
  const isCultivating = selected ? kungfu.activeCultivateId === selected.id : false;

  return (
    <div className="modal-backdrop panel-kungfu" onClick={onClose}>
      <div className="r-panel-card orig-menu-shell" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>Võ Học Tâm Pháp</h2>
            <p className="modal-sub">
              Đã lĩnh ngộ {learnedList.length}/{kungfu.catalog.length} môn · Cộng hưởng: +{bonus.maxHp} HP · +{bonus.maxMp} MP · +{bonus.atk} ATK · +{bonus.def} DEF · +{bonus.spd} SPD
            </p>
          </div>
          <div className="r-panel-head-right">
            <span className="pill" title="Nhận từ chiến đấu, tỷ thí với NPC và sự kiện cốt truyện">
              ⚔ Thực chiến EXP: {kungfu.martialExp.toLocaleString('vi')}
            </span>
            {isAdmin && (
              <button className="btn btn-sm btn-accent" onClick={onAdminUnlockAllKungfu}>
                👑 [Admin] Học toàn bộ 614 võ học
              </button>
            )}
            <button className="btn btn-sm" onClick={onOpenMeridian}>Kinh mạch →</button>
            <button className="btn btn-icon" onClick={onClose} aria-label="Đóng">×</button>
          </div>
        </div>

        <div className="orig-tri-layout kungfu-layout">
          <PartySidebar members={partyMembers} petName={petName} petPortraitId={petPortraitId} />

          <section className="r-box orig-kungfu-center">
            <div className="orig-subtabs">
              {CAT_TABS.map((t) => (
                <button
                  key={t.id}
                  className={`btn btn-sm ${tab === t.id ? 'active' : ''}`}
                  onClick={() => { setTab(t.id); setPage(0); }}
                >
                  {t.label}
                  {t.id === 'learned' ? ` (${learnedList.length})` : ''}
                </button>
              ))}
              <input
                type="search"
                className="orig-search"
                placeholder="Tìm võ học..."
                value={query}
                onChange={(e) => { setQuery(e.target.value); setPage(0); }}
              />
            </div>

            {visible.length === 0 ? (
              <div className="orig-empty-state">
                <img src="./assets/ui/menu/Tip2.png" alt="" />
                <p>Không tìm thấy võ học phù hợp.</p>
              </div>
            ) : (
              <div className="orig-kf-grid">
                {visible.map((kf) => {
                  const lv = kungfu.levels[kf.id] ?? 0;
                  const active = selected?.id === kf.id;
                  const main = kungfu.equippedInternal === kf.id;
                  const eq = kungfu.equippedExternals.includes(kf.id);
                  const cult = kungfu.activeCultivateId === kf.id;
                  const rarIdx = Math.max(0, Math.min(4, kf.rarity));
                  return (
                    <button
                      key={kf.id}
                      type="button"
                      className={`orig-kf-slot rar-tier-${rarIdx} ${active ? 'selected' : ''} ${lv === 0 ? 'unlearned' : ''}`}
                      onClick={() => setSelectedId(kf.id)}
                      title={`${kf.name} (${RARITY_NAMES[rarIdx]})`}
                    >
                      <div className="orig-kf-frame">
                        <img
                          className="orig-kf-icon"
                          src={kf.icon || './assets/ui/menu/kungfu_sb.png'}
                          alt=""
                          loading="lazy"
                        />
                        <span className="orig-kf-type-badge">
                          {kf.category === 'internal' ? 'Nội' : kf.category === 'ultimate' ? 'Tuyệt' : kf.category === 'bond' ? 'Hợp' : 'Ngoại'}
                        </span>
                        {main && <span className="orig-kf-main-ribbon">Chủ</span>}
                        {!main && eq && <span className="orig-kf-eq-dot" title="Đang trang bị" />}
                        {cult && lv > 0 && <span className="orig-kf-cult-dot" title="Đang tu luyện">✦</span>}
                        <span className="orig-kf-lv">
                          {lv > 0 ? KUNGFU_TIER_LABELS[Math.min(10, lv)] : 'Chưa'}
                        </span>
                      </div>
                      <span className="orig-kf-name">{kf.name}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {maxPage > 0 && (
              <div className="orig-pager">
                <button className="btn btn-sm" disabled={safePage <= 0} onClick={() => setPage((p) => p - 1)}>‹ Trước</button>
                <span>Trang {safePage + 1} / {maxPage + 1} ({filtered.length} môn)</span>
                <button className="btn btn-sm" disabled={safePage >= maxPage} onClick={() => setPage((p) => p + 1)}>Sau ›</button>
              </div>
            )}
          </section>

          <aside className="orig-setup-panel">
            {selected ? (
              <>
                <div className="orig-setup-head">
                  <div className={`orig-kf-frame large rar-tier-${Math.max(0, Math.min(4, selected.rarity))}`}>
                    <img
                      className="orig-kf-icon"
                      src={selected.icon || './assets/ui/menu/kungfu_sb.png'}
                      alt=""
                    />
                  </div>
                  <div>
                    <div className="orig-kf-badges">
                      <span className={`r-tag rar-badge-${Math.min(4, selected.rarity)}`}>
                        {RARITY_NAMES[Math.min(4, selected.rarity)]} cấp
                      </span>
                      <span className="r-tag">{selected.outerType || CAT_LABEL[selected.category] || 'Võ học'}</span>
                    </div>
                    <h3>{selected.name}</h3>
                    <small className="r-muted">
                      Cảnh giới: {selLv > 0 ? `Tầng ${selLv} / ${selected.maxLevel} (${KUNGFU_TIER_LABELS[Math.min(10, selLv)]} trọng)` : 'Chưa lĩnh ngộ'}
                    </small>
                  </div>
                </div>

                <p className="orig-kf-desc">{selected.desc}</p>

                {selLv > 0 && (
                  <div className="orig-kf-progress">
                    <div className="orig-kf-prog-head">
                      <span>Tiến độ tu luyện tầng {Math.min(selected.maxLevel, selLv + 1)}</span>
                      <strong>{selMaxed ? 'Đại thành (Tầng 10)' : `${selCurExp} / ${selNeedExp} EXP`}</strong>
                    </div>
                    <div className="favor-bar" style={{ height: 9 }}>
                      <div
                        className="favor-fill"
                        style={{ width: `${selMaxed ? 100 : Math.min(100, Math.round((selCurExp / Math.max(1, selNeedExp)) * 100))}%` }}
                      />
                    </div>
                    <small className="r-muted">Đạt Tầng 10 (Đại thành) tự động thưởng +1 Điểm Võ Đạo.</small>
                  </div>
                )}

                <div className="orig-kf-bonuses">
                  <h4>Thuộc tính cộng mỗi tầng {isMainInt ? '(Chủ Nội ×1.5!)' : ''}</h4>
                  <div className="orig-kf-bonus-pills">
                    {Object.entries(selected.bonusPerLevel).map(([k, v]) => {
                      if (!v) return null;
                      const mult = isMainInt ? 1.5 : 1;
                      const total = Math.round(v * Math.max(1, selLv) * mult);
                      return (
                        <span key={k} className="pill">
                          +{v} {k.toUpperCase()} {selLv > 0 ? `(Tổng +${total})` : ''}
                        </span>
                      );
                    })}
                  </div>
                </div>

                <div className="orig-kf-actions">
                  {selLv === 0 ? (
                    manual ? (<button className="btn btn-accent" disabled={!manual.ready} onClick={() => confirmAction(`Dùng một bí tịch để học ${manual.skill.name}?`, () => manuals.learn(manual.itemId))}>{manual.label}</button>) : isAdmin ? (
                      <button className="btn btn-accent" onClick={() => onAdminLearnKungfu(selected.id)}>
                        👑 [Admin] Lĩnh ngộ ngay môn này
                      </button>
                    ) : (
                      <div className="r-box" style={{ fontSize: 12.5, padding: '8px 10px' }}>
                        🔒 <strong>Chưa lĩnh ngộ.</strong> Học môn võ này đúng tiến độ qua <em>sự kiện cốt truyện, Bí tịch nhặt được, gia nhập môn phái</em> hoặc <em>Thỉnh giáo NPC</em> (Thân mật ≥ 60).
                      </div>
                    )
                  ) : selMaxed ? (
                    <span className="r-tag">★ Đã đạt Đại thành (Tầng 10)</span>
                  ) : (
                    <>
                      <button
                        className="btn btn-accent"
                        disabled={kungfu.martialExp < selRemainExp}
                        onClick={() => onCultivateKungfu(selected.id)}
                      >
                        {kungfu.martialExp >= selRemainExp
                          ? `Đột phá Tầng ${selLv + 1} (-${selRemainExp} Thực chiến EXP)`
                          : `Cần ${selRemainExp} Thực chiến EXP (đang có ${kungfu.martialExp})`}
                      </button>
                      <button
                        className="btn"
                        disabled={isCultivating}
                        onClick={() => onSetActiveCultivate(selected.id)}
                      >
                        {isCultivating ? '✦ Đang chọn tu luyện khi chiến đấu' : 'Đặt làm võ công tu luyện chính'}
                      </button>
                    </>
                  )}

                  {selLv > 0 && selected.category === 'internal' && (
                    <button
                      className="btn"
                      disabled={isMainInt}
                      onClick={() => onSetMainInternal(selected.id)}
                    >
                      {isMainInt ? '★ Đang vận hành Chủ Nội Công' : 'Đặt làm Chủ Nội Công (×1.5)'}
                    </button>
                  )}

                  {selLv > 0 && selected.category !== 'internal' && (
                    <button className="btn" onClick={() => onToggleEquipExternal(selected.id)}>
                      {isEqExt ? '✓ Đang trang bị (Nhấn để tháo)' : 'Trang bị vào ô chiến đấu'}
                    </button>
                  )}
                </div>
              </>
            ) : (
              <p className="r-muted">Chọn một môn võ để xem chi tiết.</p>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}
