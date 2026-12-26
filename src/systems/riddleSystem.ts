export interface RiddleEntry {
  id: string;
  uid: number;
  group: string;
  npcId: number;
  question: string;
  options: string[];
  answerIndex: number;
}

export interface RiddleSessionSummary {
  total: number;
  answered: number;
  correct: number;
  streak: number;
  bestStreak: number;
  hintsUsed: number;
  elapsedSec: number;
  silverReward: number;
  repReward: number;
  wisdomXp: number;
}

export interface RiddleAnswerOutcome {
  correct: boolean;
  chosenIndex: number;
  correctIndex: number;
  streak: number;
  silverEarned: number;
  finished: boolean;
  message: string;
}

let cachedRiddles: RiddleEntry[] | null = null;

export async function loadRiddles(): Promise<RiddleEntry[]> {
  if (cachedRiddles) return cachedRiddles;
  const res = await fetch('./data/systems/riddles.json');
  if (!res.ok) throw new Error(`Không tải được riddles.json (${res.status})`);
  cachedRiddles = (await res.json()) as RiddleEntry[];
  return cachedRiddles;
}

export class SolveRiddlesManager {
  private catalog: RiddleEntry[] = [];
  private deck: RiddleEntry[] = [];
  private index = 0;
  private correct = 0;
  private answered = 0;
  private streak = 0;
  private bestStreak = 0;
  private hintsUsed = 0;
  private eliminatedIndices: number[] = [];
  private startedAt = 0;
  private silverReward = 0;
  private repReward = 0;
  private wisdomXp = 0;
  private rng: () => number;

  constructor(catalog: RiddleEntry[] = [], rng: () => number = Math.random) {
    this.catalog = catalog;
    this.rng = rng;
  }

  setCatalog(catalog: RiddleEntry[]): void {
    this.catalog = catalog;
  }

  getCatalog(): RiddleEntry[] {
    return this.catalog;
  }

  getGroups(): string[] {
    return Array.from(new Set(this.catalog.map((r) => r.group)));
  }

  startSession(options?: { group?: string; npcId?: number; count?: number }): RiddleEntry | null {
    let pool = this.catalog;
    if (options?.group && options.group !== 'all') {
      const byGroup = pool.filter((r) => r.group === options.group);
      if (byGroup.length > 0) pool = byGroup;
    } else if (options?.npcId !== undefined) {
      const byNpc = pool.filter((r) => r.npcId === options.npcId);
      if (byNpc.length > 0) pool = byNpc;
    } else {
      // Prefer real literary riddles over debug test bank unless explicitly requested
      const authentic = pool.filter((r) => r.group !== 'test_bank');
      if (authentic.length > 0) pool = authentic;
    }

    const shuffled = [...pool];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }

    const limit = Math.max(1, Math.min(shuffled.length, options?.count ?? 5));
    this.deck = shuffled.slice(0, limit);
    this.index = 0;
    this.correct = 0;
    this.answered = 0;
    this.streak = 0;
    this.bestStreak = 0;
    this.hintsUsed = 0;
    this.eliminatedIndices = [];
    this.startedAt = Date.now();
    this.silverReward = 0;
    this.repReward = 0;
    this.wisdomXp = 0;

    return this.getCurrentRiddle();
  }

  getCurrentRiddle(): RiddleEntry | null {
    return this.deck[this.index] ?? null;
  }

  getEliminatedIndices(): number[] {
    return [...this.eliminatedIndices];
  }

  useHint(): number[] {
    const cur = this.getCurrentRiddle();
    if (!cur || this.eliminatedIndices.length > 0) return this.eliminatedIndices;
    const wrong = cur.options
      .map((_, i) => i)
      .filter((i) => i !== cur.answerIndex);
    const pick = wrong.slice(0, Math.min(2, wrong.length));
    this.eliminatedIndices = pick;
    this.hintsUsed += 1;
    return [...this.eliminatedIndices];
  }

  submitAnswer(choiceIndex: number): RiddleAnswerOutcome {
    const cur = this.getCurrentRiddle();
    if (!cur) {
      return {
        correct: false,
        chosenIndex: choiceIndex,
        correctIndex: -1,
        streak: this.streak,
        silverEarned: 0,
        finished: true,
        message: 'Phiên đố đèn đã kết thúc.',
      };
    }

    this.answered += 1;
    const isCorrect = choiceIndex === cur.answerIndex;
    let silverEarned = 0;

    if (isCorrect) {
      this.correct += 1;
      this.streak += 1;
      if (this.streak > this.bestStreak) this.bestStreak = this.streak;
      silverEarned = 40 + this.streak * 20;
      this.silverReward += silverEarned;
      this.repReward += 1;
      this.wisdomXp += 15 + this.streak * 5;
    } else {
      this.streak = 0;
    }

    this.index += 1;
    this.eliminatedIndices = [];
    const finished = this.index >= this.deck.length;

    return {
      correct: isCorrect,
      chosenIndex: choiceIndex,
      correctIndex: cur.answerIndex,
      streak: this.streak,
      silverEarned,
      finished,
      message: isCorrect
        ? `Chuẩn xác! (Liên tiếp ${this.streak}, +${silverEarned} Bạc)`
        : `Chưa đúng! Đáp án đúng là: "${cur.options[cur.answerIndex] ?? ''}"`,
    };
  }

  getSummary(): RiddleSessionSummary {
    return {
      total: this.deck.length,
      answered: this.answered,
      correct: this.correct,
      streak: this.streak,
      bestStreak: this.bestStreak,
      hintsUsed: this.hintsUsed,
      elapsedSec: Math.max(1, Math.round((Date.now() - this.startedAt) / 1000)),
      silverReward: this.silverReward,
      repReward: this.repReward,
      wisdomXp: this.wisdomXp,
    };
  }
}
