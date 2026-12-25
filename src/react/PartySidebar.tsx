import { getPortraitUrl } from '../core/portraitResolver';

export interface PartyMemberSummary {
  id: string;
  name: string;
  portraitId: string;
  level: number;
  hp: number;
  mp: number;
  isHero?: boolean;
  subtitle?: string;
}

interface PartySidebarProps {
  members: PartyMemberSummary[];
  selectedId?: string;
  onSelect?: (id: string) => void;
  petName?: string;
  petPortraitId?: string;
}

export function PartySidebar({ members, selectedId, onSelect, petName, petPortraitId }: PartySidebarProps) {
  const activeId = selectedId ?? members[0]?.id;
  const emptyCount = Math.max(0, 5 - Math.max(0, members.length - 1));

  return (
    <aside className="orig-role-sidebar" aria-label="Đội ngũ hiệp khách">
      <div className="orig-role-title">Hiệp khách của ta</div>
      <div className="orig-role-list">
        {members.map((m) => {
          const active = m.id === activeId;
          return (
            <button
              key={m.id}
              type="button"
              className={`orig-role-card ${active ? 'active' : ''}`}
              onClick={() => onSelect?.(m.id)}
            >
              <div className="orig-role-avatar">
                <img src={getPortraitUrl(m.portraitId)} alt={m.name} />
              </div>
              <div className="orig-role-meta">
                <div className="orig-role-head">
                  <strong>{m.name}</strong>
                  <small>Lv.{m.level}</small>
                </div>
                <div className="orig-role-bar hp"><span>HP {m.hp}</span></div>
                <div className="orig-role-bar mp"><span>MP {m.mp}</span></div>
                {m.subtitle && <em className="orig-role-sub">{m.subtitle}</em>}
              </div>
            </button>
          );
        })}

        {petName && (
          <div className="orig-role-pet">
            <img src={getPortraitUrl(petPortraitId ?? '100')} alt={petName} />
            <div>
              <small>Thú cưng xuất chiến</small>
              <strong>{petName}</strong>
            </div>
          </div>
        )}

        {emptyCount > 0 && (
          <div className="orig-role-empty-slots">
            {Array.from({ length: Math.min(2, emptyCount) }).map((_, i) => (
              <div key={i} className="orig-role-empty">
                <img src="./assets/ui/menu/Tip3.png" alt="" />
                <span>Ô đồng đội trống ({members.length - 1}/5)</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}
