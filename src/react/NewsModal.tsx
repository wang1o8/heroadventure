import { useEffect, useMemo, useState } from 'react';

export interface GazetteNewsEntry {
  uid: number;
  id: string;
  section: number;
  sectionTitle: string;
  contentKey?: string;
  text: string;
  day?: number;
  isDynamic?: boolean;
}

export interface NewsModalProps {
  dynamicEntries?: Array<{ id: string; day: number; text: string }>;
  onClose: () => void;
}

let cachedNews: GazetteNewsEntry[] | null = null;

export async function loadNewsCatalog(): Promise<GazetteNewsEntry[]> {
  if (cachedNews) return cachedNews;
  const res = await fetch('./data/systems/news.json');
  if (!res.ok) throw new Error(`Không tải được news.json (${res.status})`);
  cachedNews = (await res.json()) as GazetteNewsEntry[];
  return cachedNews;
}

export function NewsModal({ dynamicEntries = [], onClose }: NewsModalProps) {
  const [staticNews, setStaticNews] = useState<GazetteNewsEntry[]>([]);
  const [sectionFilter, setSectionFilter] = useState<string>('all');
  const [query, setQuery] = useState<string>('');
  const [error, setError] = useState<string>('');

  useEffect(() => {
    let alive = true;
    void loadNewsCatalog()
      .then((list) => {
        if (alive) setStaticNews(list);
      })
      .catch((err) => {
        if (alive) setError(String(err));
      });
    return () => {
      alive = false;
    };
  }, []);

  const merged = useMemo(() => {
    const dyn: GazetteNewsEntry[] = dynamicEntries.map((d, idx) => ({
      uid: 90000 + idx,
      id: d.id,
      section: 0,
      sectionTitle: 'Tin Nóng Giang Hồ',
      text: d.text,
      day: d.day,
      isDynamic: true,
    }));
    return [...dyn.reverse(), ...staticNews];
  }, [dynamicEntries, staticNews]);

  const sections = useMemo(
    () => Array.from(new Set(merged.map((m) => m.sectionTitle))),
    [merged],
  );

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return merged.filter((n) => {
      if (sectionFilter !== 'all' && n.sectionTitle !== sectionFilter) return false;
      if (!q) return true;
      return `${n.sectionTitle} ${n.text}`.toLowerCase().includes(q);
    });
  }, [merged, sectionFilter, query]);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="r-panel-card orig-menu-shell" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>📰 Giang Hồ Thời Báo (Hành Tẩu Dật Văn)</h2>
            <p className="modal-sub">
              {visible.length} bản tin · Tin đồn võ lâm, kỳ trân dị bảo &amp; sự kiện nóng hổi
            </p>
          </div>
          <button type="button" className="btn btn-icon" onClick={onClose} aria-label="Đóng">×</button>
        </div>

        <div className="rel-tools" style={{ marginBottom: 12 }}>
          <select value={sectionFilter} onChange={(e) => setSectionFilter(e.target.value)}>
            <option value="all">Tất cả chuyên mục ({merged.length})</option>
            {sections.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <input
            type="search"
            placeholder="Tìm tin tức giang hồ..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        {error && <div className="r-box" style={{ color: '#ff9b9b', marginBottom: 10 }}>{error}</div>}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: '68vh', overflow: 'auto' }}>
          {visible.map((item) => (
            <article key={`${item.uid}_${item.id}`} className="r-box" style={{ padding: '10px 14px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                <span className="r-tag">{item.sectionTitle}</span>
                <small className="r-muted">
                  {item.day !== undefined ? `Ngày ${item.day}` : `Số #${item.uid}`}
                </small>
              </div>
              <p style={{ lineHeight: 1.55, color: '#f3e5c9' }}>{item.text}</p>
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}
