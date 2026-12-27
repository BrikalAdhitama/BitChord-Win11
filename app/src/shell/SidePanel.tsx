import { lazy, Suspense } from 'react';
import { desktop } from '@/desktop';
import { useUi } from '@/state/ui';
import { UpNext } from './UpNext';

// am-lyrics is large; it loads the first time the panel opens (prompt §3).
const LyricsPanel = lazy(() => import('./LyricsPanel').then((m) => ({ default: m.LyricsPanel })));

const isWinChrome = desktop?.platform === 'win32';

/** Up Next / Lyrics glass panel (report §7). */
export function SidePanel({ suppressed = false }: { suppressed?: boolean }) {
  const panel = useUi((s) => s.sidePanel);
  // Hidden under the full-screen player, which has its own lyrics: one am-lyrics at a time.
  const fullScreen = useUi((s) => s.fullScreen);
  if (!panel || fullScreen || suppressed) return null;

  return (
    <aside
      className={
        isWinChrome
          ? 'absolute top-(--win-topbar-height,52px) right-0 bottom-0 z-(--z-web-chrome) flex w-(--side-panel-width) animate-slide-in flex-col border-t border-l border-[var(--win-stroke,var(--labelDivider))] bg-[var(--win-panel-bg,var(--glassMaterialBackground))] shadow-glass will-change-transform [contain:layout_style] max-sm:w-full'
          : 'absolute inset-y-0 right-0 z-(--z-web-chrome) flex w-(--side-panel-width) animate-slide-in flex-col glass-material shadow-glass will-change-transform [contain:layout_style] max-sm:w-full'
      }
      aria-label={panel === 'up-next' ? 'Up Next' : 'Lyrics'}
    >
      {panel === 'up-next' ? (
        <UpNext sidePanel />
      ) : (
        <Suspense fallback={null}>
          <LyricsPanel />
        </Suspense>
      )}
    </aside>
  );
}
