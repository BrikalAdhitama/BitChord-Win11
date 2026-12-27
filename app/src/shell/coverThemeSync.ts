import { cachedCoverPalette, extractCoverPalette } from '@/lib/coverPalette';
import { usePlayer } from '@/state/player';
import { useUi } from '@/state/ui';

/**
 * Watches the currently playing artwork and keeps the matte Adaptive Cover Art
 * palette & Windows taskbar/tray icon smoothly synchronized whenever Cover Art
 * theme mode is selected (or switched into mid-song).
 */
export function startCoverThemeSync(): () => void {
  let token = 0;
  let lastUrl: string | null = null;

  const sync = (artworkUrl: string | null, active: boolean) => {
    if (!active) return;
    if (!artworkUrl) {
      lastUrl = null;
      token++;
      useUi.getState().setCoverPalette(null);
      return;
    }
    if (artworkUrl === lastUrl && useUi.getState().coverPalette) return;
    lastUrl = artworkUrl;

    const cached = cachedCoverPalette(artworkUrl);
    if (cached) {
      useUi.getState().setCoverPalette(cached);
      return;
    }

    const req = ++token;
    void extractCoverPalette(artworkUrl)
      .then((palette) => {
        if (req !== token) return;
        if (useUi.getState().theme !== 'cover') return;
        useUi.getState().setCoverPalette(palette);
      })
      .catch(() => {
        if (req !== token) return;
        // Keep current palette or fallback gracefully if an image cannot be read.
      });
  };

  sync(usePlayer.getState().nowPlaying?.artworkUrl ?? null, useUi.getState().theme === 'cover');

  const unsubPlayer = usePlayer.subscribe((state, prev) => {
    const nextUrl = state.nowPlaying?.artworkUrl ?? null;
    const prevUrl = prev.nowPlaying?.artworkUrl ?? null;
    if (nextUrl === prevUrl) return;
    sync(nextUrl, useUi.getState().theme === 'cover');
  });

  const unsubUi = useUi.subscribe((state, prev) => {
    if (state.theme === prev.theme) return;
    if (state.theme === 'cover') {
      sync(usePlayer.getState().nowPlaying?.artworkUrl ?? null, true);
    }
  });

  return () => {
    token++;
    unsubPlayer();
    unsubUi();
  };
}
