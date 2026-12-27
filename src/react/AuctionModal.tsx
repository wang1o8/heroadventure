import { useEffect, useState } from 'react';
import type { ItemDef } from '../core/playerState';
import { RARITY_NAMES } from '../core/kungfuSystem';
import {
  AuctionManager,
  loadAuctionConfigs,
  type AuctionSessionState,
  type AuctionVenueConfig,
} from '../systems/auctionSystem';

export interface AuctionModalProps {
  venueId?: string | number;
  mapId?: string;
  heroName: string;
  silver: number;
  resolveItem: (id: string) => ItemDef | undefined;
  deductSilver: (amount: number) => boolean;
  grantItem: (itemId: string, qty?: number) => void;
  onNews?: (text: string) => void;
  manager?: AuctionManager;
  onClose: () => void;
}

export function AuctionModal({
  venueId,
  mapId,
  heroName,
  silver,
  resolveItem,
  deductSilver,
  grantItem,
  onNews,
  manager: externalManager,
  onClose,
}: AuctionModalProps) {
  const [mgr] = useState(() => externalManager ?? new AuctionManager());
  const [venues, setVenues] = useState<AuctionVenueConfig[]>(() =>
    mapId ? mgr.getVenuesForMap(mapId) : mgr.getVenues(),
  );
  const [selectedVenueId, setSelectedVenueId] = useState<string>(venueId ? String(venueId) : '');
  const [session, setSession] = useState<AuctionSessionState | null>(() => {
    const cur = mgr.getSession();
    if (cur?.finished) {
      mgr.resetSession();
      return null;
    }
    return cur;
  });
  const [status, setStatus] = useState<string>('');
  const [customBid, setCustomBid] = useState<number>(0);
  const [, setTick] = useState(0);

  useEffect(() => {
    const existing = mgr.getVenues();
    if (existing.length > 0) {
      const scoped = mapId ? mgr.getVenuesForMap(mapId) : existing;
      setVenues(scoped);
      if (venueId) setSelectedVenueId(String(venueId));
      else if (scoped[0]) setSelectedVenueId((prev) => (scoped.some((v) => v.id === prev) ? prev : scoped[0].id));
      return;
    }
    let alive = true;
    void loadAuctionConfigs()
      .then((list) => {
        if (!alive) return;
        mgr.setVenues(list);
        const scoped = mapId ? mgr.getVenuesForMap(mapId) : list;
        setVenues(scoped);
        if (venueId) setSelectedVenueId(String(venueId));
        else if (scoped[0]) setSelectedVenueId(scoped[0].id);
      })
      .catch((err) => {
        if (alive) setStatus(String(err));
      });
    return () => {
      alive = false;
    };
  }, [mgr, mapId, venueId]);

  const currentLot = mgr.getCurrentLot();

  useEffect(() => {
    if (!currentLot) return;
    const minReq =
      currentLot.highestBidder === null
        ? currentLot.reservePrice
        : currentLot.currentBid + currentLot.minIncrement;
    setCustomBid(minReq);
  }, [currentLot?.lotIndex, currentLot?.currentBid, currentLot?.highestBidder]);

  const handleEnter = (id: string) => {
    const res = mgr.enterVenue(id, resolveItem, {
      getSilver: () => silver,
      deductSilver,
    });
    if (!res.ok) {
      setStatus(res.error ?? 'Không thể vào sảnh đấu giá.');
      return;
    }
    setSession({ ...res.session! });
    setStatus(`Đã vào ${res.session!.venue.name}! Mời quý khách chuẩn bị ra giá.`);
    setTick((t) => t + 1);
  };

  const handleBid = (amount: number) => {
    const res = mgr.placePlayerBid(amount, heroName, () => silver);
    if (!res.ok) {
      setStatus(res.error ?? 'Ra giá thất bại.');
      return;
    }
    setStatus(`Bạn đã hô giá ${amount} Bạc! Đang chờ đối thủ phản hồi...`);
    setSession({ ...mgr.getSession()! });
    setTick((t) => t + 1);
  };

  const handleNextRound = () => {
    const res = mgr.advanceRound({
      deductSilver,
      grantItem,
      getSilver: () => silver,
      onNews,
    });
    setStatus(res.message);
    setSession({ ...mgr.getSession()! });
    setTick((t) => t + 1);
  };

  const handlePass = () => {
    const res = mgr.passCurrentLot({
      deductSilver,
      grantItem,
      getSilver: () => silver,
      onNews,
    });
    setStatus(res.message);
    setSession({ ...mgr.getSession()! });
    setTick((t) => t + 1);
  };

  const selectedVenue = venues.find((v) => v.id === selectedVenueId) ?? venues[0];

  return (
    <div data-guide="Auction" className="modal-backdrop" onClick={onClose}>
      <div className="r-panel-card orig-menu-shell" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>⚖ Đấu Giá Giang Hồ — Châu Bảo Lâu &amp; Dạ Ma Phường</h2>
            <p className="modal-sub">
              {session ? `${session.venue.name} · Chủ trì: ${session.venue.compere}` : 'Chọn sảnh đấu giá &amp; mua thiệp vào cửa'}
            </p>
          </div>
          <div className="r-panel-head-right">
            <span className="pill">💰 {silver} Bạc</span>
            <button type="button" className="btn btn-icon" onClick={onClose} aria-label="Đóng">×</button>
          </div>
        </div>

        {status && (
          <div className="r-box" style={{ marginBottom: 10, borderColor: '#c7a269', color: '#ffe3a8' }}>
            {status}
          </div>
        )}

        {!session ? (
          <div className="r-grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
            <div className="r-box">
              <h3>Danh Sách Hội Trường Đấu Giá</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {venues.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    className={`r-row-card btn ${selectedVenue?.id === v.id ? 'active' : ''}`}
                    style={{ textAlign: 'left', padding: '10px 12px', display: 'flex', justifyContent: 'space-between' }}
                    onClick={() => setSelectedVenueId(v.id)}
                  >
                    <span>
                      <strong>{v.name}</strong> (Map {v.mapId})
                      <br />
                      <small className="r-muted">Chủ trì: {v.compere} · {v.items.length} vật phẩm</small>
                    </span>
                    <span className="r-tag">{v.ticketPrice} Bạc</span>
                  </button>
                ))}
              </div>
            </div>

            {selectedVenue && (
              <div className="r-box">
                <h3>{selectedVenue.name}</h3>
                <p className="r-muted" style={{ marginBottom: 10 }}>
                  Phí thiệp mời vào cửa: <strong>{selectedVenue.ticketPrice} Bạc</strong>. Tỉ lệ xuất hiện kỳ trân trấn lâu:{' '}
                  <strong>{Math.round(selectedVenue.treasureProb * 100)}%</strong>.
                </p>
                <div style={{ marginBottom: 12 }}>
                  <small className="r-muted">Khách mời dự kiến: </small>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                    {selectedVenue.participants.slice(0, 8).map((p) => (
                      <span key={p} className="pill">{p}</span>
                    ))}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-accent"
                  disabled={silver < selectedVenue.ticketPrice}
                  onClick={() => handleEnter(selectedVenue.id)}
                >
                  🎟 Mua thiệp &amp; Nhập tịch ({selectedVenue.ticketPrice} Bạc)
                </button>
              </div>
            )}
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: '1.3fr 1fr', gap: 14 }}>
            <div className="r-box">
              <h3>
                {session.finished
                  ? 'Phiên Đấu Giá Đã Bế Mạc'
                  : `Lô #${session.lotIndex + 1}/${session.lots.length} — Đấu Giá Trực Tiếp`}
              </h3>

              {currentLot && !session.finished ? (
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                    <div>
                      <img className="auction-prize" src={resolveItem(currentLot.itemId)?.image || './assets/ui/menu/gudong.png'} alt={currentLot.name}/>
                  <strong style={{ fontSize: 18, color: '#f7dfa3' }}>{currentLot.name}</strong>
                      {currentLot.isTreasure && <span className="r-tag" style={{ marginLeft: 8 }}>✨ Kỳ Trân Trấn Lâu</span>}
                    </div>
                    <span className={`r-tag rar-badge-${currentLot.rarityTier}`}>
                      {RARITY_NAMES[currentLot.rarityTier] ?? 'Phẩm'}
                    </span>
                  </div>

                  <div className="orig-bonus-pills" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
                    <span className="pill">Giá khởi điểm: {currentLot.reservePrice} Bạc</span>
                    <span className="pill" style={{ color: '#ffd970' }}>Giá hiện tại: {currentLot.currentBid} Bạc</span>
                    <span className="pill">
                      Người giữ giá: {currentLot.highestBidder ?? 'Chưa có'}
                    </span>
                    <span className="pill">Nhịp búa: {currentLot.gavelTicks}/3</span>
                  </div>

                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
                    {[1, 2, 5].map((mult) => {
                      const base =
                        currentLot.highestBidder === null
                          ? currentLot.reservePrice
                          : currentLot.currentBid + currentLot.minIncrement * mult;
                      return (
                        <button
                          key={mult}
                          type="button"
                          className="btn btn-accent"
                          disabled={silver < base || currentLot.highestBidderIsPlayer}
                          onClick={() => handleBid(base)}
                        >
                          +{mult === 1 ? 'Tối thiểu' : `${mult}x bước`} ({base} Bạc)
                        </button>
                      );
                    })}
                    <input
                      type="number"
                      value={customBid}
                      min={currentLot.currentBid}
                      onChange={(e) => setCustomBid(Number(e.target.value))}
                      style={{ width: 110, padding: '4px 8px' }}
                    />
                    <button
                      type="button"
                      className="btn"
                      disabled={silver < customBid || currentLot.highestBidderIsPlayer}
                      onClick={() => handleBid(customBid)}
                    >
                      Ra giá tay
                    </button>
                  </div>

                  <div style={{ display: 'flex', gap: 8 }}>
                    <button type="button" className="btn btn-accent" onClick={handleNextRound}>
                      🔨 Chờ nhịp tiếp theo / Gõ búa
                    </button>
                    <button type="button" className="btn" onClick={handlePass}>
                      Bỏ qua lô này
                    </button>
                  </div>
                </div>
              ) : (
                <div>
                  <p style={{ marginBottom: 10 }}>
                    Bạn đã thắng <strong>{session.wonItems.length}</strong> bảo vật trong phiên đấu giá này:
                  </p>
                  {session.wonItems.map((w, i) => (
                    <div key={`${w.itemId}_${i}`} className="r-row-card" style={{ padding: 8, marginBottom: 6 }}>
                      <strong>{w.name}</strong> — {w.price} Bạc
                    </div>
                  ))}
                  <button
                    type="button"
                    className="btn btn-accent"
                    style={{ marginTop: 8 }}
                    onClick={() => setSession(null)}
                  >
                    Quay lại chọn sảnh khác
                  </button>
                </div>
              )}
            </div>

            <div className="r-box" style={{ maxHeight: 360, overflow: 'auto' }}>
              <h3>Biên Bản Sàn Đấu Giá</h3>
              {session.logs
                .slice()
                .reverse()
                .map((log, idx) => (
                  <div
                    key={idx}
                    style={{
                      padding: '6px 8px',
                      borderBottom: '1px solid rgba(186,152,92,0.2)',
                      color: log.isPlayer ? '#8df0a4' : '#e8dcc4',
                      fontSize: 13,
                    }}
                  >
                    <strong>[{log.bidder}]</strong> {log.note}
                  </div>
                ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
