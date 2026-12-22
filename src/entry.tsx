import { createRoot } from 'react-dom/client';
import { GameShell, type GameShellBridge } from './react/GameShell';

export function mountReactShell(bridge: GameShellBridge): void {
  const rootEl = document.getElementById('react-root');
  if (!rootEl) return;
  const root = createRoot(rootEl);
  root.render(<GameShell bridge={bridge} />);
}
