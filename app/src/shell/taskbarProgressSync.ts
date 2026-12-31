import { desktop, getCachedDesktopSettings } from '@/desktop';
import { getPlayhead, usePlayer } from '@/state/player';

/**
 * Keeps the Windows 11 taskbar icon's native playback progress bar in sync
 * (green/accent while playing, amber while paused, indeterminate while buffering,
 * cleared when stopped or disabled in Settings → Desktop).
 */
export function startTaskbarProgressSync(): () => void {
  const send = desktop?.playback?.updateTaskbarProgress;
  if (!send || (desktop?.platform !== 'win32' && desktop?.platform !== 'linux')) return () => {};

  let lastKey = '';
  const push = () => {
    const enabled = getCachedDesktopSettings()?.taskbarProgress ?? true;
    const state = usePlayer.getState();
    if (!enabled || !state.nowPlaying) {
      if (lastKey !== 'none') {
        lastKey = 'none';
        send({ ratio: -1, mode: 'none' });
      }
      return;
    }

    if (state.status === 'loading' || state.status === 'buffering') {
      if (lastKey !== 'indeterminate') {
        lastKey = 'indeterminate';
        send({ ratio: 0.5, mode: 'indeterminate' });
      }
      return;
    }

    const duration = state.nowPlaying.durationSec || 0;
    const playhead = getPlayhead();
    const rawRatio = duration > 0 ? (playhead?.sec ?? 0) / duration : 0;
    const ratio = Math.max(0.01, Math.min(1, Number.isFinite(rawRatio) ? rawRatio : 0));
    const mode = state.status === 'playing' ? 'normal' : 'paused';
    const rounded = Math.round(ratio * 200) / 200;
    const key = `${mode}:${rounded}`;
    if (key === lastKey) return;
    lastKey = key;
    send({ ratio: rounded, mode });
  };

  push();
  const unsub = usePlayer.subscribe((s, prev) => {
    if (s.status !== prev.status || s.nowPlaying?.videoId !== prev.nowPlaying?.videoId || s.nowPlaying?.durationSec !== prev.nowPlaying?.durationSec) {
      push();
    }
  });
  const timer = setInterval(push, 1000);

  return () => {
    clearInterval(timer);
    unsub();
    send({ ratio: -1, mode: 'none' });
  };
}
