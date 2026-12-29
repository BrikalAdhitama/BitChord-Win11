import { describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({
  app: { on: () => {}, whenReady: () => Promise.resolve(), getPath: () => '' },
  powerMonitor: { on: () => {} },
  BrowserWindow: class {},
  ipcMain: { handle: () => {}, on: () => {}, removeHandler: () => {}, removeListener: () => {} },
  Menu: {},
  nativeImage: { createFromPath: () => ({}) },
  screen: {},
  Tray: class {},
}));

const {
  applyMiniTopMost,
  clampMiniPlayerBounds,
  DEFAULT_MINI_STATE,
  MINI_WINDOW_HEIGHT,
  MINI_WINDOW_WIDTH,
  normalizeMiniPlayerAction,
  normalizeMiniPlayerState,
} = await import('./miniPlayer');

const PRIMARY = { workArea: { x: 0, y: 0, width: 1920, height: 1040 } };
const SECONDARY = { workArea: { x: 1920, y: 0, width: 1920, height: 1040 } };

describe('clampMiniPlayerBounds', () => {
  it('defaults to top-right corner of the primary display when no position is saved', () => {
    const pos = clampMiniPlayerBounds(
      null,
      { width: MINI_WINDOW_WIDTH, height: MINI_WINDOW_HEIGHT },
      [PRIMARY],
      PRIMARY,
    );
    expect(pos).toEqual({
      x: 1920 - MINI_WINDOW_WIDTH - 14,
      y: 14,
    });
  });

  it('preserves a valid saved position on a secondary monitor', () => {
    const pos = clampMiniPlayerBounds(
      { x: 2400, y: 200 },
      { width: MINI_WINDOW_WIDTH, height: MINI_WINDOW_HEIGHT },
      [PRIMARY, SECONDARY],
      PRIMARY,
    );
    expect(pos).toEqual({ x: 2400, y: 200 });
  });

  it('clamps an off-screen saved position back inside the primary work area', () => {
    const pos = clampMiniPlayerBounds(
      { x: 4000, y: -200 },
      { width: MINI_WINDOW_WIDTH, height: MINI_WINDOW_HEIGHT },
      [PRIMARY],
      PRIMARY,
    );
    expect(pos).toEqual({
      x: 1920 - MINI_WINDOW_WIDTH,
      y: 0,
    });
  });
});

describe('normalizeMiniPlayerState', () => {
  it('clamps numeric values and sanitizes strings cleanly', () => {
    const next = normalizeMiniPlayerState({
      hasTrack: true,
      playing: true,
      loading: false,
      hasNext: true,
      title: '  MONTAGEM VAMPIRA  ',
      artist: 'vareyne',
      artworkUrl: 'https://example.com/art.jpg',
      explicit: true,
      canLike: true,
      liked: true,
      positionSec: 43,
      durationSec: 159,
      volume: 1.5,
      muted: false,
      theme: {
        bg: '#1c1824',
        accent: '#a295e0',
        lightMode: false,
        glassy: true,
      },
    });
    expect(next.title).toBe('MONTAGEM VAMPIRA');
    expect(next.artist).toBe('vareyne');
    expect(next.volume).toBe(1);
    expect(next.positionSec).toBe(43);
    expect(next.durationSec).toBe(159);
    expect(next.theme.bg).toBe('#1c1824');
    expect(next.theme.accent).toBe('#a295e0');
    expect(next.theme.stroke).toBe(DEFAULT_MINI_STATE.theme.stroke);
    expect(next.theme.glassy).toBe(true);
    expect(DEFAULT_MINI_STATE.theme.glassy).toBe(false);
    expect(next.explicit).toBe(true);
    expect(next.canLike).toBe(true);
    expect(next.liked).toBe(true);
    expect(DEFAULT_MINI_STATE.explicit).toBe(false);
    expect(DEFAULT_MINI_STATE.canLike).toBe(false);
    expect(DEFAULT_MINI_STATE.liked).toBe(false);
  });

  it('rejects malformed payloads gracefully', () => {
    expect(normalizeMiniPlayerState(null, DEFAULT_MINI_STATE)).toBe(DEFAULT_MINI_STATE);
    const next = normalizeMiniPlayerState({ volume: -2, positionSec: Number.NaN, durationSec: -5 });
    expect(next.volume).toBe(0);
    expect(next.positionSec).toBe(0);
    expect(next.durationSec).toBe(0);
  });
});

describe('normalizeMiniPlayerAction', () => {
  it('accepts valid playback, seek, and volume actions and rejects invalid ones', () => {
    expect(normalizeMiniPlayerAction({ type: 'togglePlay' })).toEqual({ type: 'togglePlay' });
    expect(normalizeMiniPlayerAction({ type: 'toggleLike' })).toEqual({ type: 'toggleLike' });
    expect(normalizeMiniPlayerAction({ type: 'seek', sec: 42.5 })).toEqual({ type: 'seek', sec: 42.5 });
    expect(normalizeMiniPlayerAction({ type: 'seek', sec: -1 })).toBeNull();
    expect(normalizeMiniPlayerAction({ type: 'setVolume', volume: 2 })).toEqual({ type: 'setVolume', volume: 1 });
    expect(normalizeMiniPlayerAction({ type: 'setVolume', volume: -0.5 })).toEqual({ type: 'setVolume', volume: 0 });
    expect(normalizeMiniPlayerAction({ type: 'unknown' })).toBeNull();
  });
});

describe('applyMiniTopMost', () => {
  it('uses screen-saver relativeLevel 1 + moveTop on Windows when pinned', () => {
    const setAlwaysOnTop = vi.fn();
    const moveTop = vi.fn();
    applyMiniTopMost({ isDestroyed: () => false, setAlwaysOnTop, moveTop }, true, 'win32');
    expect(setAlwaysOnTop).toHaveBeenCalledWith(true, 'screen-saver', 1);
    expect(moveTop).toHaveBeenCalledTimes(1);
  });

  it('uses floating + moveTop on non-Windows platforms when pinned', () => {
    const setAlwaysOnTop = vi.fn();
    const moveTop = vi.fn();
    applyMiniTopMost({ isDestroyed: () => false, setAlwaysOnTop, moveTop }, true, 'darwin');
    expect(setAlwaysOnTop).toHaveBeenCalledWith(true, 'floating');
    expect(moveTop).toHaveBeenCalledTimes(1);
  });

  it('clears always-on-top cleanly when unpinned without calling moveTop', () => {
    const setAlwaysOnTop = vi.fn();
    const moveTop = vi.fn();
    applyMiniTopMost({ isDestroyed: () => false, setAlwaysOnTop, moveTop }, false, 'win32');
    expect(setAlwaysOnTop).toHaveBeenCalledWith(false, 'normal');
    expect(moveTop).not.toHaveBeenCalled();
  });

  it('safely ignores destroyed or null windows', () => {
    const setAlwaysOnTop = vi.fn();
    const moveTop = vi.fn();
    applyMiniTopMost({ isDestroyed: () => true, setAlwaysOnTop, moveTop }, true, 'win32');
    applyMiniTopMost(null, true, 'win32');
    expect(setAlwaysOnTop).not.toHaveBeenCalled();
    expect(moveTop).not.toHaveBeenCalled();
  });
});
