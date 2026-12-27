import type { ItemDef } from '../core/playerState';

export interface AuctionVenueConfig {
  id: string;
  uid: number;
  name: string;
  mapId: string;
  ticketPrice: number;
  compere: string;
  bouncers: string[];
  items: number[];
  treasures: number[];
  participants: string[];
  hiddenParticipant: string;
  treasureProb: number;
  notifyNews: boolean;
}

export interface AuctionLot {
  lotIndex: number;
  itemId: string;
  name: string;
  rarityTier: number;
  isTreasure: boolean;
  reservePrice: number;
  currentBid: number;
  minIncrement: number;
  highestBidder: string | null;
  highestBidderIsPlayer: boolean;
  status: 'pending' | 'bidding' | 'sold' | 'passed';
  gavelTicks: number; // 3 ticks without outbid -> sold
  aiMaxWillingness: number;
}

export interface AuctionBidLog {
  round: number;
  bidder: string;
  isPlayer: boolean;
  amount: number;
  note: string;
}

export interface AuctionSessionState {
  venue: AuctionVenueConfig;
  entered: boolean;
  lotIndex: number;
  lots: AuctionLot[];
  logs: AuctionBidLog[];
  wonItems: Array<{ itemId: string; name: string; price: number }>;
  finished: boolean;
  roundCounter: number;
}

export type AuctionOutcomeCallback = {
  deductSilver: (amount: number) => boolean;
  grantItem: (itemId: string, qty?: number) => void;
  getSilver: () => number;
  onNews?: (text: string) => void;
};

let cachedVenues: AuctionVenueConfig[] | null = null;

export async function loadAuctionConfigs(): Promise<AuctionVenueConfig[]> {
  if (cachedVenues) return cachedVenues;
  const res = await fetch('./data/systems/auctions.json');
  if (!res.ok) throw new Error(`Không tải được auctions.json (${res.status})`);
  cachedVenues = (await res.json()) as AuctionVenueConfig[];
  return cachedVenues;
}

export function clearAuctionConfigCache(): void {
  cachedVenues = null;
}

function defaultReservePrice(rarityTier: number, isTreasure: boolean): number {
  const base = [120, 260, 620, 1450, 3200][Math.max(0, Math.min(4, rarityTier))] ?? 260;
  return isTreasure ? Math.round(base * 1.65) : base;
}

function pickUniqueRandom<T>(pool: T[], count: number, rng: () => number): T[] {
  const copy = [...pool];
  const out: T[] = [];
  while (copy.length > 0 && out.length < count) {
    const idx = Math.floor(rng() * copy.length);
    out.push(copy.splice(idx, 1)[0]);
  }
  return out;
}

export class AuctionManager {
  private venues: AuctionVenueConfig[] = [];
  private session: AuctionSessionState | null = null;
  private rng: () => number;

  constructor(venues: AuctionVenueConfig[] = [], rng: () => number = Math.random) {
    this.venues = venues;
    this.rng = rng;
  }

  setVenues(venues: AuctionVenueConfig[]): void {
    this.venues = venues;
  }

  getVenues(): AuctionVenueConfig[] {
    return this.venues;
  }

  getVenuesForMap(mapId: string): AuctionVenueConfig[] {
    const matches = this.venues.filter((v) => v.mapId === mapId);
    return matches.length > 0 ? matches : this.venues;
  }

  getVenueById(venueId: string | number): AuctionVenueConfig | undefined {
    const key = String(venueId);
    return this.venues.find((v) => v.id === key || String(v.uid) === key);
  }

  getSession(): AuctionSessionState | null {
    return this.session;
  }

  resetSession(): void {
    this.session = null;
  }

  /**
   * UIAuctionEntrance: validates ticket fee & builds 5-7 auction lots (including treasure roll).
   */
  enterVenue(
    venueId: string | number,
    resolveItem: (id: string) => ItemDef | undefined,
    callbacks: Pick<AuctionOutcomeCallback, 'getSilver' | 'deductSilver'>,
    lotCount = 6,
  ): { ok: boolean; error?: string; session?: AuctionSessionState } {
    const venue = this.getVenueById(venueId);
    if (!venue) return { ok: false, error: 'Không tìm thấy sảnh đấu giá phù hợp.' };

    if (venue.ticketPrice > 0) {
      if (callbacks.getSilver() < venue.ticketPrice) {
        return {
          ok: false,
          error: `Cần ${venue.ticketPrice} Bạc để mua thiệp vào cửa ${venue.name}.`,
        };
      }
      if (!callbacks.deductSilver(venue.ticketPrice)) {
        return { ok: false, error: 'Không thể trừ phí vào cửa đấu giá.' };
      }
    }

    const uniquePool = Array.from(new Set(venue.items));
    const chosenIds = pickUniqueRandom(uniquePool, Math.max(1, lotCount - 1), this.rng);
    const hasTreasure =
      venue.treasures.length > 0 && this.rng() <= Math.max(0.05, venue.treasureProb);
    if (hasTreasure) {
      const tIdx = Math.floor(this.rng() * venue.treasures.length);
      chosenIds.push(venue.treasures[tIdx]);
    } else if (uniquePool.length > chosenIds.length) {
      const remaining = uniquePool.filter((id) => !chosenIds.includes(id));
      if (remaining.length > 0) chosenIds.push(remaining[Math.floor(this.rng() * remaining.length)]);
    }

    const lots: AuctionLot[] = chosenIds.map((rawId, idx) => {
      const itemId = String(rawId);
      const item = resolveItem(itemId);
      const isTreasure = venue.treasures.includes(rawId);
      const tier = item?.rarityTier ?? (isTreasure ? 4 : 2);
      const reserve = item
        ? Math.max(defaultReservePrice(tier, isTreasure), Math.round(item.price * (isTreasure ? 1.4 : 0.9)))
        : defaultReservePrice(tier, isTreasure);
      const minInc = Math.max(20, Math.round(reserve * 0.1));
      const aiCap = Math.round(reserve * (1.25 + this.rng() * 1.15));
      return {
        lotIndex: idx,
        itemId,
        name: item?.name ?? `Kỳ Trân #${itemId}`,
        rarityTier: tier,
        isTreasure,
        reservePrice: reserve,
        currentBid: reserve,
        minIncrement: minInc,
        highestBidder: null,
        highestBidderIsPlayer: false,
        status: idx === 0 ? 'bidding' : 'pending',
        gavelTicks: 0,
        aiMaxWillingness: aiCap,
      };
    });

    this.session = {
      venue,
      entered: true,
      lotIndex: 0,
      lots,
      logs: [
        {
          round: 0,
          bidder: venue.compere,
          isPlayer: false,
          amount: lots[0]?.reservePrice ?? 0,
          note: `Khai mạc ${venue.name}! Phiên đấu giá gồm ${lots.length} bảo vật.`,
        },
      ],
      wonItems: [],
      finished: lots.length === 0,
      roundCounter: 0,
    };

    return { ok: true, session: this.session };
  }

  getCurrentLot(): AuctionLot | null {
    if (!this.session || this.session.finished) return null;
    return this.session.lots[this.session.lotIndex] ?? null;
  }

  /**
   * Player places a bid on the active lot (UIAuctionProcessing).
   */
  placePlayerBid(
    amount: number,
    playerName: string,
    getSilver: () => number,
  ): { ok: boolean; error?: string; lot?: AuctionLot } {
    if (!this.session || this.session.finished) {
      return { ok: false, error: 'Phiên đấu giá đã kết thúc.' };
    }
    const lot = this.getCurrentLot();
    if (!lot || lot.status !== 'bidding') {
      return { ok: false, error: 'Vật phẩm hiện tại không mở đấu giá.' };
    }
    const minRequired = lot.highestBidder === null ? lot.reservePrice : lot.currentBid + lot.minIncrement;
    const bidAmount = Math.round(amount);
    if (bidAmount < minRequired) {
      return { ok: false, error: `Giá đặt tối thiểu là ${minRequired} Bạc.` };
    }
    if (getSilver() < bidAmount) {
      return { ok: false, error: `Không đủ ${bidAmount} Bạc để trả giá.` };
    }

    lot.currentBid = bidAmount;
    lot.highestBidder = playerName;
    lot.highestBidderIsPlayer = true;
    lot.gavelTicks = 0;
    this.session.roundCounter += 1;
    this.session.logs.push({
      round: this.session.roundCounter,
      bidder: playerName,
      isPlayer: true,
      amount: bidAmount,
      note: `${playerName} ra giá ${bidAmount} Bạc!`,
    });

    return { ok: true, lot };
  }

  /**
   * Advances one auction gavel/AI round: NPC participants may outbid or gavel counts down 1 -> 2 -> 3 (sold).
   */
  advanceRound(callbacks: AuctionOutcomeCallback): {
    action: 'ai_bid' | 'gavel_tick' | 'sold' | 'passed' | 'finished';
    lot: AuctionLot | null;
    message: string;
  } {
    if (!this.session || this.session.finished) {
      return { action: 'finished', lot: null, message: 'Phiên đấu giá đã bế mạc.' };
    }
    const lot = this.getCurrentLot();
    if (!lot) {
      this.session.finished = true;
      return { action: 'finished', lot: null, message: 'Tất cả vật phẩm đã được đấu giá xong.' };
    }

    const pool = [...this.session.venue.participants];
    if (this.session.venue.hiddenParticipant && this.rng() < 0.25) {
      pool.push(this.session.venue.hiddenParticipant);
    }

    const nextMin = lot.highestBidder === null ? lot.reservePrice : lot.currentBid + lot.minIncrement;
    const aiWillBid =
      pool.length > 0 &&
      (lot.highestBidder === null || lot.highestBidderIsPlayer) &&
      nextMin <= lot.aiMaxWillingness &&
      this.rng() < (lot.highestBidder === null ? 0.65 : 0.55);

    if (aiWillBid && (!lot.highestBidderIsPlayer || nextMin <= lot.aiMaxWillingness)) {
      const bidder = pool[Math.floor(this.rng() * pool.length)] ?? 'Hào Khách Giang Hồ';
      const bump = lot.minIncrement * (this.rng() < 0.25 ? 2 : 1);
      const newBid = lot.highestBidder === null ? lot.reservePrice : lot.currentBid + bump;
      lot.currentBid = newBid;
      lot.highestBidder = bidder;
      lot.highestBidderIsPlayer = false;
      lot.gavelTicks = 0;
      this.session.roundCounter += 1;
      const msg = `${bidder} hô giá ${newBid} Bạc cho [${lot.name}]!`;
      this.session.logs.push({
        round: this.session.roundCounter,
        bidder,
        isPlayer: false,
        amount: newBid,
        note: msg,
      });
      return { action: 'ai_bid', lot, message: msg };
    }

    lot.gavelTicks += 1;
    this.session.roundCounter += 1;

    if (lot.gavelTicks < 3) {
      const ordinal = lot.gavelTicks === 1 ? 'lần thứ nhất' : 'lần thứ hai';
      const msg = `${this.session.venue.compere}: "${lot.currentBid} Bạc ${ordinal}!"`;
      this.session.logs.push({
        round: this.session.roundCounter,
        bidder: this.session.venue.compere,
        isPlayer: false,
        amount: lot.currentBid,
        note: msg,
      });
      return { action: 'gavel_tick', lot, message: msg };
    }

    // Hammer falls on tick 3
    return this.settleCurrentLot(callbacks);
  }

  /**
   * Player passes on the current lot so AI/gavel resolves immediately.
   */
  passCurrentLot(callbacks: AuctionOutcomeCallback): {
    action: 'sold' | 'passed' | 'finished';
    lot: AuctionLot | null;
    message: string;
  } {
    if (!this.session || this.session.finished) {
      return { action: 'finished', lot: null, message: 'Phiên đấu giá đã bế mạc.' };
    }
    const lot = this.getCurrentLot();
    if (!lot) {
      this.session.finished = true;
      return { action: 'finished', lot: null, message: 'Phiên đấu giá đã bế mạc.' };
    }
    if (lot.highestBidder === null && this.session.venue.participants.length > 0 && this.rng() < 0.72) {
      const bidder =
        this.session.venue.participants[
          Math.floor(this.rng() * this.session.venue.participants.length)
        ];
      lot.highestBidder = bidder;
      lot.highestBidderIsPlayer = false;
      lot.currentBid = lot.reservePrice;
    }
    const res = this.settleCurrentLot(callbacks);
    return { action: res.action === 'sold' ? 'sold' : res.action === 'passed' ? 'passed' : 'finished', lot: res.lot, message: res.message };
  }

  private settleCurrentLot(callbacks: AuctionOutcomeCallback): {
    action: 'sold' | 'passed' | 'finished';
    lot: AuctionLot | null;
    message: string;
  } {
    if (!this.session) return { action: 'finished', lot: null, message: 'Không có phiên.' };
    const lot = this.getCurrentLot();
    if (!lot) {
      this.session.finished = true;
      return { action: 'finished', lot: null, message: 'Kết thúc đấu giá.' };
    }

    let message = '';
    let action: 'sold' | 'passed' = 'passed';

    if (lot.highestBidder) {
      if (lot.highestBidderIsPlayer) {
        if (callbacks.deductSilver(lot.currentBid)) {
          callbacks.grantItem(lot.itemId, 1);
          this.session.wonItems.push({
            itemId: lot.itemId,
            name: lot.name,
            price: lot.currentBid,
          });
          lot.status = 'sold';
          action = 'sold';
          message = `Chúc mừng! Bạn đấu giá thành công [${lot.name}] với giá ${lot.currentBid} Bạc.`;
          if (this.session.venue.notifyNews) {
            callbacks.onNews?.(
              `Tại ${this.session.venue.name}, thiếu hiệp vung ${lot.currentBid} Bạc đoạt được [${lot.name}].`,
            );
          }
        } else {
          lot.status = 'passed';
          action = 'passed';
          message = `Không đủ Bạc thanh toán [${lot.name}] (${lot.currentBid} Bạc) — vật phẩm bị lưu phách.`;
        }
      } else {
        lot.status = 'sold';
        action = 'sold';
        message = `[${lot.name}] thuộc về ${lot.highestBidder} với giá ${lot.currentBid} Bạc.`;
      }
    } else {
      lot.status = 'passed';
      action = 'passed';
      message = `[${lot.name}] không có ai trả giá, tạm thu hồi.`;
    }

    this.session.logs.push({
      round: ++this.session.roundCounter,
      bidder: this.session.venue.compere,
      isPlayer: false,
      amount: lot.currentBid,
      note: message,
    });

    // Advance to next lot
    const nextIdx = this.session.lotIndex + 1;
    if (nextIdx < this.session.lots.length) {
      this.session.lotIndex = nextIdx;
      this.session.lots[nextIdx].status = 'bidding';
    } else {
      this.session.finished = true;
    }

    return { action, lot, message };
  }
}
