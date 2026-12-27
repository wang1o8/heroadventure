import { useEffect, useMemo, useState } from 'react';
import type { EndingDef } from '../core/gameCatalogs';
import type { ScenarioVM } from '../story/scenarioVM';
import { loadUnlockedAchievements, UNLOCKED_ACH_STORAGE_KEY } from './CharacterCreate';

export const ENDINGS_STORAGE_KEY = 'hero_wuxia_endings_v1';

const ENDING_ACHIEVEMENT_UIDS: Record<string, string> = {
  end001: '29',
  end009: '30',
  end005: '31',
  end004: '32',
  end030: '101',
  end050: '2001',
};

const FATAL_ENDING_IDS = new Set([
  'end001',
  'end003',
  'end008',
  'end009',
  'end010',
  'end011',
  'end012',
  'end016',
  'end017',
  'end019',
  'end020',
  'end023',
  'end024',
  'end025',
  'end032',
  'end034',
]);

export interface EndingRunStats {
  day?: number;
  level?: number;
  fame?: number;
  kungfuCount?: number;
  companionCount?: number;
  silver?: number;
}

export interface GameEndingModalProps {
  endingId: string;
  endings?: EndingDef[];
  playerName: string;
  stats?: EndingRunStats;
  scenario?: ScenarioVM;
  isFatal?: boolean;
  onContinuePlaying?: () => void;
  onReturnTitle: () => void;
  onClose?: () => void;
}

export function loadSavedUnlockedEndings(): string[] {
  try {
    const raw = localStorage.getItem(ENDINGS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export function persistUnlockedEnding(endingId: string): string[] {
  const existing = new Set(loadSavedUnlockedEndings());
  if (endingId) existing.add(endingId);
  const arr = [...existing];
  try {
    localStorage.setItem(ENDINGS_STORAGE_KEY, JSON.stringify(arr));
    const achUid = ENDING_ACHIEVEMENT_UIDS[endingId.toLowerCase()];
    if (achUid) {
      const achSet = loadUnlockedAchievements();
      if (!achSet.has(achUid)) {
        achSet.add(achUid);
        localStorage.setItem(UNLOCKED_ACH_STORAGE_KEY, JSON.stringify([...achSet]));
      }
    }
  } catch {
    // ignore storage quota errors
  }
  return arr;
}

function interpolatePlayerTokens(text: string, playerName: string): string {
  const safeName = playerName?.trim() || 'Tiểu Hà Mễ';
  const surname = safeName.split(/\s+/)[0] || safeName;
  return text
    .replace(/\{PlayerName\}/g, safeName)
    .replace(/\{PlayerSurName\}/g, surname);
}

export function resolveEndingRecord(endingId: string, catalog: EndingDef[]): EndingDef {
  const raw = (endingId || '').trim();
  const lower = raw.toLowerCase();

  const exact = catalog.find(
    (e) => e.id.toLowerCase() === lower || String(e.uid) === lower,
  );
  if (exact) return exact;

  const explicitMatch = lower.match(/^(?:end|ending)0*(\d{1,3})(?:\.[a-z]+)?$|^0*(\d{1,3})$/);
  const matchedDigits = explicitMatch?.[1] ?? explicitMatch?.[2];
  if (matchedDigits) {
    const uid = Number(matchedDigits);
    const padded = `end${String(uid).padStart(3, '0')}`;
    const byUid = catalog.find((e) => e.uid === uid || e.id.toLowerCase() === padded);
    if (byUid) return byUid;
  }

  if (/dead|die|fail/i.test(lower)) {
    return (
      catalog.find((e) => e.id === 'end020' || e.id === 'end003') ?? {
        id: 'end020',
        uid: 20,
        title: 'Di Thân Hoang Dã',
        desc: 'Trong loạn thế giang hồ, anh hùng ngã xuống, lưu lại một đoạn truyền kỳ dang dở.',
        image: './assets/endings/Ending020.jpg',
      }
    );
  }

  return (
    catalog.find((e) => e.id === 'end040') ??
    catalog[0] ?? {
      id: raw || 'end040',
      uid: 40,
      title: 'Trò Chơi Giang Hồ',
      desc: 'Một chặng đường giang hồ của {PlayerName} đã khép lại, mở ra trang sử mới giữa võ lâm.',
      image: './assets/endings/Ending013.jpg',
    }
  );
}

export function GameEndingModal({
  endingId,
  endings,
  playerName,
  stats,
  scenario,
  isFatal,
  onContinuePlaying,
  onReturnTitle,
  onClose,
}: GameEndingModalProps) {
  const [fetchedEndings, setFetchedEndings] = useState<EndingDef[]>(endings ?? []);
  const [savedIds, setSavedIds] = useState<string[]>(() => loadSavedUnlockedEndings());
  const [memorySaved, setMemorySaved] = useState(false);

  useEffect(() => {
    if (endings && endings.length > 0) {
      setFetchedEndings(endings);
      return;
    }
    let cancelled = false;
    void fetch('./data/endings_full.json')
      .then((r) => (r.ok ? r.json() : []))
      .then((list: EndingDef[]) => {
        if (!cancelled && Array.isArray(list)) setFetchedEndings(list);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [endings]);

  const resolved = useMemo(
    () => resolveEndingRecord(endingId, fetchedEndings),
    [endingId, fetchedEndings],
  );

  useEffect(() => {
    scenario?.unlockEnding(resolved.id);
    const updated = persistUnlockedEnding(resolved.id);
    setSavedIds(updated);
    setMemorySaved(true);
  }, [resolved.id, scenario]);

  const fatal = isFatal ?? FATAL_ENDING_IDS.has(resolved.id.toLowerCase());
  const titleText = interpolatePlayerTokens(resolved.title, playerName);
  const descText = interpolatePlayerTokens(
    resolved.desc || 'Hành trình giang hồ của {PlayerName} đã đi đến hồi kết.',
    playerName,
  );
  const cgSrc = resolved.image || './assets/endings/Ending001.jpg';

  const totalCatalogCount = Math.max(48, fetchedEndings.length);

  return (
    <div
      className="modal-backdrop"
      style={{
        zIndex: 995,
        background: 'radial-gradient(circle at center, rgba(24, 16, 10, 0.94), rgba(5, 3, 2, 0.99))',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px',
      }}
    >
      <div
        className="r-panel-card"
        style={{
          width: 'min(1060px, 95vw)',
          maxHeight: '92vh',
          overflowY: 'auto',
          display: 'grid',
          gridTemplateColumns: 'minmax(280px, 1.15fr) 1fr',
          gap: 20,
          padding: 22,
          background: 'linear-gradient(180deg, #1b140e, #0e0a07)',
          border: '2px solid #cfa358',
          boxShadow: '0 24px 70px rgba(0,0,0,0.92)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            position: 'relative',
            borderRadius: 6,
            overflow: 'hidden',
            border: '2px solid #8c6a37',
            background: '#080604',
            minHeight: 340,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <img
            src={cgSrc}
            alt={titleText}
            onError={(e) => {
              const img = e.currentTarget;
              if (!img.src.endsWith('Ending001.jpg')) {
                img.src = './assets/endings/Ending001.jpg';
              }
            }}
            style={{ width: '100%', height: '100%', maxHeight: 540, objectFit: 'cover', display: 'block' }}
          />
          <div
            style={{
              position: 'absolute',
              left: 12,
              bottom: 12,
              background: 'rgba(14, 10, 6, 0.84)',
              border: '1px solid #d4a652',
              borderRadius: 14,
              padding: '4px 12px',
              color: '#ffe8ad',
              fontSize: 12,
              fontWeight: 700,
            }}
          >
            Kết Cục #{String(resolved.uid).padStart(2, '0')} · {savedIds.length}/{totalCatalogCount} Đã Mở
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ borderBottom: '1px solid #6e5635', paddingBottom: 10 }}>
            <div style={{ fontSize: 12, letterSpacing: 1.5, color: '#cfa358', textTransform: 'uppercase' }}>
              {fatal ? '✦ Giang Hồ Hồi Kết · Vẫn Mệnh ✦' : '✦ Đại Hiệp Truyền Kỳ · Chung Chương ✦'}
            </div>
            <h2
              style={{
                margin: '6px 0 0',
                fontFamily: '"Times New Roman", Georgia, serif',
                fontSize: 30,
                color: '#ffe6ad',
                textShadow: '0 2px 10px rgba(0,0,0,0.8)',
              }}
            >
              {titleText}
            </h2>
          </div>

          <div
            className="r-box"
            style={{
              flex: 1,
              maxHeight: 240,
              overflowY: 'auto',
              padding: 14,
              lineHeight: 1.72,
              fontSize: 15,
              color: '#f5e7cb',
            }}
          >
            {descText}
          </div>

          {stats && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, 1fr)',
                gap: 8,
              }}
            >
              <div className="r-row-card" style={{ padding: '7px 10px', textAlign: 'center' }}>
                <small className="r-muted" style={{ display: 'block', fontSize: 11 }}>Ngày hành tẩu</small>
                <strong>Ngày {stats.day ?? 1}</strong>
              </div>
              <div className="r-row-card" style={{ padding: '7px 10px', textAlign: 'center' }}>
                <small className="r-muted" style={{ display: 'block', fontSize: 11 }}>Cảnh giới</small>
                <strong>Cấp {stats.level ?? 1}</strong>
              </div>
              <div className="r-row-card" style={{ padding: '7px 10px', textAlign: 'center' }}>
                <small className="r-muted" style={{ display: 'block', fontSize: 11 }}>Danh vọng</small>
                <strong>{stats.fame ?? 0}</strong>
              </div>
              <div className="r-row-card" style={{ padding: '7px 10px', textAlign: 'center' }}>
                <small className="r-muted" style={{ display: 'block', fontSize: 11 }}>Võ học lĩnh ngộ</small>
                <strong>{stats.kungfuCount ?? 0} bộ</strong>
              </div>
              <div className="r-row-card" style={{ padding: '7px 10px', textAlign: 'center' }}>
                <small className="r-muted" style={{ display: 'block', fontSize: 11 }}>Đồng đội kết giao</small>
                <strong>{stats.companionCount ?? 0} vị</strong>
              </div>
              <div className="r-row-card" style={{ padding: '7px 10px', textAlign: 'center' }}>
                <small className="r-muted" style={{ display: 'block', fontSize: 11 }}>Ngân lượng</small>
                <strong>{stats.silver ?? 0} Bạc</strong>
              </div>
            </div>
          )}

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginTop: 'auto' }}>
            <span className="r-tag" style={{ fontSize: 12 }}>
              {memorySaved ? '✓ Đã lưu Ký Ức Kết Cục' : 'Đang lưu...'}
            </span>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              {!fatal && onContinuePlaying && (
                <button
                  type="button"
                  className="btn btn-accent"
                  onClick={() => {
                    onContinuePlaying();
                    onClose?.();
                  }}
                >
                  Tiếp tục hành tẩu
                </button>
              )}
              <button
                type="button"
                className="btn"
                onClick={() => {
                  onReturnTitle();
                  onClose?.();
                }}
              >
                Trở về Sảnh Chính
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export const GameEndingUI = GameEndingModal;
