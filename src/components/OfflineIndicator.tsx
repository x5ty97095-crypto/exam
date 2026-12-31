import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed top-14 md:top-16 lg:top-3 right-3 z-40 rounded-xl border border-[var(--status-warn)]/45 bg-[var(--bg-card)] px-3 py-2 text-xs font-medium text-[var(--status-warn)] shadow-sm flex items-center gap-2 pointer-events-none"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>離線模式 · 使用本機快取繼續刷題</span>
    </div>
  );
}
