import { confirmAction } from '../ui/confirmAction';
import { useEffect, useMemo, useState } from 'react';
import { RARITY_NAMES } from '../core/kungfuSystem';
import type { InventoryEntry, ItemDef } from '../core/playerState';
import {
  FactionManager,
  TradingWithFactionManager,
  loadFactionsDataset,
  type FactionDataEntry,
  type FactionGoodEntry,
} from '../systems/factionSystem';
import {
  TradingWithNpcManager,
  UIAuthenticate,
  type AppraisalResult,
  type BarterItemEntry,
} from '../systems/tradingSystem';

export interface FactionTradeModalProps {
  appraisalItemId?: string;
  initialTab?: 'faction' | 'faction_shop' | 'barter' | 'authenticate';
  silver: number;
  stamina: number;
  antiqueLevel: number;
  inventory: InventoryEntry[];
  resolveItem: (id: string) => ItemDef | undefined;
  resolveItemByName?: (rawName: string) => ItemDef | undefined;
  hasItem: (id: string, qty: number) => boolean;
  consumeItem: (id: string, qty: number) => boolean;
  grantItem: (id: string, qty?: number) => void;
  deductSilver: (amt: number) => boolean;
  grantSilver: (amt: number) => void;
  spendStamina: (cost: number) => boolean;
  npcBarterContext?: {
    npcName: string;
    favor: number;
    favTags: string[];
    npcItems: Array<{ item: ItemDef; qty: number }>;
  };
  factionManager?: FactionManager;
  onClose: () => void;
}

export function FactionTradeModal({
  appraisalItemId,
  initialTab = 'faction',
  silver,
  stamina,
  antiqueLevel,
  inventory,
  resolveItem,
  resolveItemByName,
  hasItem,
  consumeItem,
  grantItem,
  deductSilver,
  grantSilver,
  spendStamina,
  npcBarterContext,
  factionManager: extFactionMgr,
  onClose,
}: FactionTradeModalProps) {
  const [facMgr] = useState(() => extFactionMgr ?? new FactionManager());
  const [facShop] = useState(() => new TradingWithFactionManager());
  const [npcTrade] = useState(() => new TradingWithNpcManager());
  const [authMgr] = useState(() => new UIAuthenticate());

  const [tab, setTab] = useState(initialTab);
  const [query, setQuery] = useState('');
  const [selectedFactionId, setSelectedFactionId] = useState<string>('');
  const [offerPickIds, setOfferPickIds] = useState<string[]>([]);
  const [requestPickIds, setRequestPickIds] = useState<string[]>([]);
  const [lastAppraisal, setLastAppraisal] = useState<AppraisalResult | null>(null);
  const [status, setStatus] = useState<string>('');
  const [, setTick] = useState(0);

  useEffect(() => {
    let alive = true;
    void loadFactionsDataset()
      .then((ds) => {
        if (!alive) return;
        facMgr.setDataset(ds);
        const first = facMgr.getJoinedFaction() ?? facMgr.getJoinableFactions()[0];
        if (first && !selectedFactionId) setSelectedFactionId(first.id);
        setTick((t) => t + 1);
      })
      .catch((err) => {
        if (alive) setStatus(String(err));
      });
    return () => {
      alive = false;
    };
  }, [facMgr, selectedFactionId]);

  const joinableFactions = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = facMgr.getJoinableFactions();
    return q ? list.filter((f) => f.name.toLowerCase().includes(q) || f.id.toLowerCase().includes(q)) : list.slice(0, 60);
  }, [facMgr, query, status]);

  const joined = facMgr.getJoinedFaction();
  const activeFaction: FactionDataEntry | undefined =
    facMgr.getFaction(selectedFactionId) ?? joined ?? joinableFactions[0];

  const shopGoods: FactionGoodEntry[] = useMemo(() => {
    const target = joined?.id ?? activeFaction?.id ?? '';
    return facShop.getGoodsForFaction(target, facMgr.getDataset().goods, facMgr);
  }, [facMgr, facShop, joined, activeFaction, status]);

  const bagItems = useMemo(
    () =>
      inventory
        .map((e) => ({ item: resolveItem(e.itemId), qty: e.qty }))
        .filter((x): x is { item: ItemDef; qty: number } => Boolean(x.item)),
    [inventory, resolveItem],
  );

  const playerOffer: BarterItemEntry[] = bagItems
    .filter((b) => offerPickIds.includes(b.item.id))
    .map((b) => ({ item: b.item, qty: 1 }));

  const npcRequest: BarterItemEntry[] = (npcBarterContext?.npcItems ?? [])
    .filter((n) => requestPickIds.includes(n.item.id))
    .map((n) => ({ item: n.item, qty: 1 }));

  const barterEval = npcTrade.evaluateBarter(
    playerOffer,
    npcRequest,
    npcBarterContext?.favTags ?? [],
    npcBarterContext?.favor ?? 0,
  );

  const lookupByName = (rawName: string): ItemDef | undefined => {
    if (resolveItemByName) return resolveItemByName(rawName);
    return resolveItem(rawName);
  };

  return (
    <div data-guide="FactionTrade" className="modal-backdrop" onClick={onClose}>
      <div className="r-panel-card orig-menu-shell" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>🏯 Môn Phái · Trao Đổi &amp; Giám Định Cổ Vật</h2>
            <p className="modal-sub">
              {joined
                ? `Môn phái: ${joined.name} (${facMgr.getRankTitle()}) · Cống hiến: ${facMgr.tribute}`
                : 'Tán tu giang hồ · Chưa bái nhập môn phái'}
            </p>
          </div>
          <div className="r-panel-head-right">
            <span className="pill">💰 {silver} Bạc</span>
            <span className="pill">🏅 {facMgr.tribute} Cống hiến</span>
            <button type="button" className="btn btn-icon" onClick={onClose} aria-label="Đóng">×</button>
          </div>
        </div>

        <div className="rel-tools" style={{ marginBottom: 12 }}>
          <button type="button" className={`btn ${tab === 'faction' ? 'active' : ''}`} onClick={() => setTab('faction')}>
            🏯 Môn Phái &amp; Nhiệm Vụ
          </button>
          <button type="button" className={`btn ${tab === 'faction_shop' ? 'active' : ''}`} onClick={() => setTab('faction_shop')}>
            🏛 Bảo Khố Môn Phái ({shopGoods.length})
          </button>
          <button type="button" className={`btn ${tab === 'barter' ? 'active' : ''}`} onClick={() => setTab('barter')}>
            🤝 Đổi Đồ NPC
          </button>
          <button type="button" className={`btn ${tab === 'authenticate' ? 'active' : ''}`} onClick={() => setTab('authenticate')}>
            🔍 Giám Định Cổ Vật (Lv.{antiqueLevel})
          </button>
        </div>

        {status && (
          <div className="r-box" style={{ marginBottom: 12, borderColor: '#c7a269', color: '#ffe3a8' }}>
            {status}
          </div>
        )}

        {tab === 'faction' && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.2fr', gap: 14 }}>
            <div className="r-box">
              <h3>Danh Sách Môn Phái ({facMgr.getDataset().factions.length})</h3>
              <input
                type="search"
                placeholder="Tìm môn phái..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                style={{ width: '100%', marginBottom: 8, padding: '4px 8px' }}
              />
              <div style={{ maxHeight: 340, overflow: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
                {joinableFactions.map((f) => {
                  const eliminated = facMgr.eliminatedIds.has(f.id);
                  return (
                    <button
                      key={f.uid}
                      type="button"
                      className={`r-row-card btn ${activeFaction?.id === f.id ? 'active' : ''}`}
                      style={{ textAlign: 'left', padding: '7px 10px', display: 'flex', justifyContent: 'space-between' }}
                      onClick={() => setSelectedFactionId(f.id)}
                    >
                      <span>{f.name} {eliminated ? '💀' : ''}</span>
                      <span className="r-tag">{facMgr.getFameRankLabel(f.id).name}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="r-box">
              {joined ? (
                <div>
                  <h3>Sự Vụ Sư Môn: {joined.name}</h3>
                  <p style={{ marginBottom: 8 }}>
                    Chức vị: <strong>{facMgr.getRankTitle()}</strong> · Điểm cống hiến: <strong>{facMgr.tribute}</strong>
                  </p>
                  <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-accent"
                      onClick={() => setStatus(facMgr.promoteRank().message)}
                    >
                      ⬆ Thăng chức ({facMgr.getPromotionCost()} Cống hiến)
                    </button>
                    <button
                      type="button"
                      className="btn"
                      onClick={() => setStatus(facMgr.graduateFaction().message)}
                    >
                      🎓 Xuất Sư
                    </button>
                  </div>

                  <h4>Nhiệm Vụ Môn Phái</h4>
                  {facMgr.getMissionsForJoinedFaction().map((m) => (
                    <div
                      key={m.id}
                      className="r-row-card"
                      style={{ padding: 8, marginTop: 6, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
                    >
                      <div>
                        <strong>{m.title}</strong>
                        <div className="r-muted" style={{ fontSize: 12 }}>
                          +{m.rewardTribute} Cống hiến · +{m.rewardSilver} Bạc · -{m.staminaCost} Thể lực
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-sm btn-accent"
                        disabled={stamina < m.staminaCost}
                        onClick={() => setStatus(facMgr.completeMission(m.id, spendStamina, grantSilver).message)}
                      >
                        Thực hiện
                      </button>
                    </div>
                  ))}
                </div>
              ) : activeFaction ? (
                <div>
                  <h3>{activeFaction.name}</h3>
                  <p className="r-muted" style={{ marginBottom: 12 }}>
                    Quan hệ: {facMgr.getFameRankLabel(activeFaction.id).name} ({facMgr.getFame(activeFaction.id)})
                  </p>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      className="btn btn-accent"
                      onClick={() => setStatus(facMgr.joinFaction(activeFaction.id).message)}
                    >
                      🙇 Bái Nhập Sư Môn
                    </button>
                    <button
                      type="button"
                      className="btn"
                      onClick={() => setStatus(facMgr.destroyFaction(activeFaction.id).message)}
                    >
                      ⚔ Khiêu Chiến Diệt Môn
                    </button>
                  </div>
                </div>
              ) : (
                <p className="r-muted">Chọn một môn phái để xem chi tiết.</p>
              )}
            </div>
          </div>
        )}

        {tab === 'faction_shop' && (
          <div className="r-box">
            <h3>Bảo Khố Môn Phái — {joined?.name ?? activeFaction?.name ?? 'Chưa chọn'}</h3>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, maxHeight: 380, overflow: 'auto' }}>
              {shopGoods.slice(0, 60).map((g) => {
                const resolved = lookupByName(g.good);
                const cost = facShop.getCost(g, resolved);
                const stock = facShop.getStock(g);
                return (
                  <div key={g.id} className="r-row-card" style={{ padding: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <strong>{resolved?.name ?? g.good}</strong>
                      <div className="r-muted" style={{ fontSize: 12 }}>
                        Tồn: {stock} · Yêu cầu: {g.reqRelation}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm btn-accent"
                      disabled={stock <= 0}
                      onClick={() => {
                        const res = facShop.purchaseGood(g, facMgr, {
                          resolveItemByName: lookupByName,
                          getSilver: () => silver,
                          deductSilver,
                          hasItem,
                          consumeItem,
                          grantItem,
                        });
                        setStatus(res.message);
                        setTick((t) => t + 1);
                      }}
                    >
                      Đổi ({cost}{' '}
                      {g.currencyType === 1
                        ? 'Cống hiến'
                        : g.currencyType === 2 && g.itemAsCurrency > 0
                          ? `Vật phẩm #${g.itemAsCurrency}`
                          : 'Bạc'})
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {tab === 'barter' && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
            <div className="r-box">
              <h3>Đồ Của Bạn ({offerPickIds.length} món đưa ra)</h3>
              <div style={{ maxHeight: 300, overflow: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
                {bagItems.slice(0, 40).map((b) => {
                  const picked = offerPickIds.includes(b.item.id);
                  return (
                    <button
                      key={b.item.id}
                      type="button"
                      className={`btn ${picked ? 'active btn-accent' : ''}`}
                      style={{ textAlign: 'left', display: 'flex', justifyContent: 'space-between' }}
                      onClick={() =>
                        setOfferPickIds((prev) =>
                          prev.includes(b.item.id) ? prev.filter((x) => x !== b.item.id) : [...prev, b.item.id],
                        )
                      }
                    >
                      <span>{picked ? '✓ ' : ''}{b.item.name} (x{b.qty})</span>
                      <span>{b.item.price} Lượng</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="r-box">
              <h3>Hành Trang {npcBarterContext?.npcName ?? 'NPC'}</h3>
              {npcBarterContext ? (
                <>
                  <div style={{ maxHeight: 240, overflow: 'auto', display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 10 }}>
                    {npcBarterContext.npcItems.map((n) => {
                      const picked = requestPickIds.includes(n.item.id);
                      return (
                        <button
                          key={n.item.id}
                          type="button"
                          className={`btn ${picked ? 'active btn-accent' : ''}`}
                          style={{ textAlign: 'left', display: 'flex', justifyContent: 'space-between' }}
                          onClick={() =>
                            setRequestPickIds((prev) =>
                              prev.includes(n.item.id) ? prev.filter((x) => x !== n.item.id) : [...prev, n.item.id],
                            )
                          }
                        >
                          <span>{picked ? '✓ ' : ''}{n.item.name} (x{n.qty})</span>
                          <span>{n.item.price} Lượng</span>
                        </button>
                      );
                    })}
                  </div>
                  <p className="r-muted" style={{ fontSize: 12, marginBottom: 8 }}>
                    Đưa ra: {barterEval.offerValue} · Đổi lấy: {barterEval.requestValue} — {barterEval.verdict}
                  </p>
                  <button
                    type="button"
                    className="btn btn-accent"
                    disabled={!barterEval.balanced}
                    onClick={() => {
                      const res = npcTrade.executeBarter({
                        playerOffer,
                        npcRequest,
                        npcFavTags: npcBarterContext.favTags,
                        favor: npcBarterContext.favor,
                        hasItem,
                        consumeItem,
                        grantItem,
                      });
                      setStatus(res.message);
                      if (res.ok) {
                        setOfferPickIds([]);
                        setRequestPickIds([]);
                      }
                    }}
                  >
                    🤝 Xác Nhận Trao Đổi Ngang Giá
                  </button>
                </>
              ) : (
                <p className="r-muted">Mở giao diện này khi đối thoại với NPC có hành trang trao đổi.</p>
              )}
            </div>
          </div>
        )}

        {tab === 'authenticate' && (
          <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: 14 }}>
            <div className="r-box">
              <h3>Giám Định Bảo Vật (Phí 30 Bạc)</h3>
              <div style={{ maxHeight: 330, overflow: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
                {[...bagItems].sort((a,b) => Number(b.item.id === appraisalItemId) - Number(a.item.id === appraisalItemId)).map((b) => (
                  <div key={b.item.id} className="r-row-card" style={{ padding: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      {b.item.image && <img src={b.item.image} className="guide-item" alt=""/>}<strong>{b.item.name}</strong>{' '}
                      <span className={`r-tag rar-badge-${b.item.rarityTier ?? 0}`}>
                        {RARITY_NAMES[b.item.rarityTier ?? 0]}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm btn-accent"
                      disabled={silver < 30 || authMgr.isAppraised(b.item.id)}
                      onClick={() => confirmAction(`Dùng 30 bạc để giám định ${b.item.name}?`, () => {
                        const res = authMgr.appraiseItem(b.item, antiqueLevel, {
                          costSilver: 30,
                          getSilver: () => silver,
                          deductSilver,
                        });
                        setStatus(res.message);
                        if (res.result) setLastAppraisal(res.result);
                      })}
                    >
                      {authMgr.isAppraised(b.item.id) ? 'Đã giám định' : 'Giám định (30 Bạc)'}
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="r-box">
              <h3>Kết Quả Giám Định</h3>
              {lastAppraisal ? (
                <div>
                  <strong style={{ fontSize: 16, color: '#f7dfa3' }}>{lastAppraisal.originalName}</strong>
                  <p style={{ marginTop: 6 }}>
                    Trạng thái: {lastAppraisal.isAuthentic ? '✨ Chân Phẩm' : 'Phỏng Chế'}
                  </p>
                  <p>Đặc tính: <strong>{lastAppraisal.forgeAffix}</strong></p>
                  <p>Hệ số giá trị: <strong>x{lastAppraisal.valueMultiplier}</strong></p>
                </div>
              ) : (
                <p className="r-muted">Chọn một vật phẩm trong hành trang để giám định chân giả.</p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
