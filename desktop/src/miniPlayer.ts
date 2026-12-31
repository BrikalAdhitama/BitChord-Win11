import { app, BrowserWindow, ipcMain, screen, type Rectangle, type Session } from 'electron';
import { join } from 'node:path';
import { FileStorage } from './storage';
import { isQuitting, isTrayPopupVisible, settingsNow } from './tray';

export const MINI_WINDOW_WIDTH = 424;
export const MINI_WINDOW_HEIGHT = 172;
const EDGE_MARGIN = 14;
const TOPMOST_KEEPALIVE_MS = 1500;
const TOPMOST_FOLLOWUP_MS = 60;

export interface TopMostWindowLike {
  isDestroyed(): boolean;
  setAlwaysOnTop(
    flag: boolean,
    level?: 'normal' | 'floating' | 'screen-saver',
    relativeLevel?: number,
  ): void;
  moveTop(): void;
}

/**
 * Applies the strongest non-intrusive always-on-top Z-order level so the
 * floating Mini Player stays above both BitChord itself (including full-screen)
 * and other Windows desktop apps without stealing keyboard focus.
 */
export function applyMiniTopMost(
  target: TopMostWindowLike | null | undefined,
  alwaysOnTop: boolean,
  platform: NodeJS.Platform = process.platform,
): void {
  if (!target || target.isDestroyed()) return;
  if (alwaysOnTop) {
    if (platform === 'win32') {
      target.setAlwaysOnTop(true, 'screen-saver', 1);
    } else {
      target.setAlwaysOnTop(true, 'floating');
    }
    target.moveTop();
  } else {
    target.setAlwaysOnTop(false, 'normal');
  }
}

export interface MiniPlayerTheme {
  bg: string;
  cardBg: string;
  stroke: string;
  accent: string;
  accentRgb: string;
  accentOnFill: string;
  textPrimary: string;
  textSecondary: string;
  lightMode: boolean;
  glassy: boolean;
}

export interface MiniPlayerState {
  hasTrack: boolean;
  playing: boolean;
  loading: boolean;
  hasNext: boolean;
  title: string | null;
  artist: string | null;
  artworkUrl: string | null;
  explicit: boolean;
  canLike: boolean;
  liked: boolean;
  positionSec: number;
  durationSec: number;
  volume: number;
  muted: boolean;
  alwaysOnTop: boolean;
  theme: MiniPlayerTheme;
}

export type MiniPlayerAction =
  | { type: 'togglePlay' }
  | { type: 'previous' }
  | { type: 'next' }
  | { type: 'seek'; sec: number }
  | { type: 'setVolume'; volume: number }
  | { type: 'toggleMute' }
  | { type: 'toggleLike' };

export interface DisplayWorkArea {
  workArea: Rectangle;
}

export const DEFAULT_MINI_THEME: MiniPlayerTheme = {
  bg: '#1c1a24',
  cardBg: '#252230',
  stroke: 'rgba(255, 255, 255, 0.12)',
  accent: '#9a8fd4',
  accentRgb: '154, 143, 212',
  accentOnFill: '#141416',
  textPrimary: 'rgba(255, 255, 255, 0.94)',
  textSecondary: 'rgba(255, 255, 255, 0.62)',
  lightMode: false,
  glassy: false,
};

export const DEFAULT_MINI_STATE: MiniPlayerState = {
  hasTrack: false,
  playing: false,
  loading: false,
  hasNext: false,
  title: null,
  artist: null,
  artworkUrl: null,
  explicit: false,
  canLike: false,
  liked: false,
  positionSec: 0,
  durationSec: 0,
  volume: 1,
  muted: false,
  alwaysOnTop: true,
  theme: DEFAULT_MINI_THEME,
};

function cleanString(raw: unknown, fallback: string | null = null): string | null {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : fallback;
}

function clampNumber(raw: unknown, min: number, max: number, fallback: number): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return fallback;
  return Math.max(min, Math.min(max, raw));
}

export function normalizeMiniPlayerTheme(raw: unknown, fallback: MiniPlayerTheme = DEFAULT_MINI_THEME): MiniPlayerTheme {
  if (!raw || typeof raw !== 'object') return fallback;
  const t = raw as Partial<MiniPlayerTheme>;
  return {
    bg: cleanString(t.bg, fallback.bg) ?? fallback.bg,
    cardBg: cleanString(t.cardBg, fallback.cardBg) ?? fallback.cardBg,
    stroke: cleanString(t.stroke, fallback.stroke) ?? fallback.stroke,
    accent: cleanString(t.accent, fallback.accent) ?? fallback.accent,
    accentRgb: cleanString(t.accentRgb, fallback.accentRgb) ?? fallback.accentRgb,
    accentOnFill: cleanString(t.accentOnFill, fallback.accentOnFill) ?? fallback.accentOnFill,
    textPrimary: cleanString(t.textPrimary, fallback.textPrimary) ?? fallback.textPrimary,
    textSecondary: cleanString(t.textSecondary, fallback.textSecondary) ?? fallback.textSecondary,
    lightMode: typeof t.lightMode === 'boolean' ? t.lightMode : fallback.lightMode,
    glassy: typeof t.glassy === 'boolean' ? t.glassy : fallback.glassy,
  };
}

export function normalizeMiniPlayerState(raw: unknown, prev: MiniPlayerState = DEFAULT_MINI_STATE): MiniPlayerState {
  if (!raw || typeof raw !== 'object') return prev;
  const s = raw as Partial<MiniPlayerState>;
  const durationSec = clampNumber(s.durationSec, 0, 86400, prev.durationSec);
  const positionSec = clampNumber(s.positionSec, 0, Math.max(durationSec, 86400), prev.positionSec);
  return {
    hasTrack: typeof s.hasTrack === 'boolean' ? s.hasTrack : prev.hasTrack,
    playing: typeof s.playing === 'boolean' ? s.playing : prev.playing,
    loading: typeof s.loading === 'boolean' ? s.loading : prev.loading,
    hasNext: typeof s.hasNext === 'boolean' ? s.hasNext : prev.hasNext,
    title: 'title' in s ? cleanString(s.title, null) : prev.title,
    artist: 'artist' in s ? cleanString(s.artist, null) : prev.artist,
    artworkUrl: 'artworkUrl' in s ? cleanString(s.artworkUrl, null) : prev.artworkUrl,
    explicit: typeof s.explicit === 'boolean' ? s.explicit : prev.explicit,
    canLike: typeof s.canLike === 'boolean' ? s.canLike : prev.canLike,
    liked: typeof s.liked === 'boolean' ? s.liked : prev.liked,
    positionSec,
    durationSec,
    volume: clampNumber(s.volume, 0, 1, prev.volume),
    muted: typeof s.muted === 'boolean' ? s.muted : prev.muted,
    alwaysOnTop: prev.alwaysOnTop,
    theme: s.theme ? normalizeMiniPlayerTheme(s.theme, prev.theme) : prev.theme,
  };
}

export function normalizeMiniPlayerAction(raw: unknown): MiniPlayerAction | null {
  if (!raw || typeof raw !== 'object') return null;
  const a = raw as Record<string, unknown>;
  switch (a.type) {
    case 'togglePlay':
    case 'previous':
    case 'next':
    case 'toggleMute':
    case 'toggleLike':
      return { type: a.type };
    case 'seek':
      if (typeof a.sec !== 'number' || !Number.isFinite(a.sec) || a.sec < 0) return null;
      return { type: 'seek', sec: a.sec };
    case 'setVolume':
      if (typeof a.volume !== 'number' || !Number.isFinite(a.volume)) return null;
      return { type: 'setVolume', volume: Math.max(0, Math.min(1, a.volume)) };
    default:
      return null;
  }
}

/**
 * Ensures the floating Mini Player spawns on a visible monitor (defaulting to
 * the top-right corner of the primary display) and never gets stranded off-screen.
 */
export function clampMiniPlayerBounds(
  saved: { x: number; y: number } | null | undefined,
  size: { width: number; height: number },
  displays: readonly DisplayWorkArea[],
  primary: DisplayWorkArea,
): { x: number; y: number } {
  const defaultPos = {
    x: Math.round(primary.workArea.x + primary.workArea.width - size.width - EDGE_MARGIN),
    y: Math.round(primary.workArea.y + EDGE_MARGIN),
  };
  if (!saved || !Number.isFinite(saved.x) || !Number.isFinite(saved.y)) {
    return defaultPos;
  }
  const list = displays.length > 0 ? displays : [primary];
  const cx = saved.x + size.width / 2;
  const cy = saved.y + size.height / 2;
  const host =
    list.find(
      ({ workArea: wa }) => cx >= wa.x && cx <= wa.x + wa.width && cy >= wa.y && cy <= wa.y + wa.height,
    ) ?? primary;

  const wa = host.workArea;
  const maxX = Math.max(wa.x, wa.x + wa.width - size.width);
  const maxY = Math.max(wa.y, wa.y + wa.height - size.height);
  return {
    x: Math.round(Math.max(wa.x, Math.min(maxX, saved.x))),
    y: Math.round(Math.max(wa.y, Math.min(maxY, saved.y))),
  };
}

export interface MiniPlayerController {
  isOpen(): boolean;
  open(): void;
  close(): void;
  toggle(): boolean;
  updateState(raw: unknown): void;
  setAlwaysOnTop(on: boolean): void;
  raiseIfPinned(): void;
  handleMainMinimized(): void;
  handleMainRestored(): void;
  dispose(): void;
}

export function createMiniPlayerController(options: {
  getMainWindow: () => BrowserWindow | null;
  showMainWindow: () => void;
  session?: Session;
  onAlwaysOnTopChange?: (on: boolean) => void;
}): MiniPlayerController {
  let win: BrowserWindow | null = null;
  let ready = false;
  let openedByMinimize = false;
  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  let delayedRaiseTimer: ReturnType<typeof setTimeout> | null = null;
  let keepOnTopTimer: ReturnType<typeof setInterval> | null = null;
  let savedPos: { x: number; y: number } | null = null;
  let posStore: FileStorage | null = null;
  let state: MiniPlayerState = {
    ...DEFAULT_MINI_STATE,
    alwaysOnTop: settingsNow().miniPlayerAlwaysOnTop ?? true,
  };

  const getPosStore = () => {
    posStore ??= new FileStorage(join(app.getPath('userData'), 'bitchord-mini-player.json'));
    return posStore;
  };

  void getPosStore()
    .get('position')
    .then((data) => {
      const pos = data.position as { x?: unknown; y?: unknown } | undefined;
      if (pos && typeof pos.x === 'number' && typeof pos.y === 'number') {
        savedPos = { x: pos.x, y: pos.y };
      }
    })
    .catch(() => {});

  const isOpen = () => Boolean(win && !win.isDestroyed() && win.isVisible());

  const clearRaiseTimers = () => {
    if (delayedRaiseTimer) {
      clearTimeout(delayedRaiseTimer);
      delayedRaiseTimer = null;
    }
    if (keepOnTopTimer) {
      clearInterval(keepOnTopTimer);
      keepOnTopTimer = null;
    }
  };

  const scheduleDelayedRaise = () => {
    if (delayedRaiseTimer) clearTimeout(delayedRaiseTimer);
    delayedRaiseTimer = setTimeout(() => {
      delayedRaiseTimer = null;
      if (!isOpen() || !state.alwaysOnTop || isTrayPopupVisible()) return;
      applyMiniTopMost(win, true);
    }, TOPMOST_FOLLOWUP_MS);
  };

  const syncKeepOnTopWatchdog = () => {
    if (process.platform !== 'win32' || !isOpen() || !state.alwaysOnTop) {
      clearRaiseTimers();
      return;
    }
    if (!keepOnTopTimer) {
      keepOnTopTimer = setInterval(() => {
        if (!isOpen() || !state.alwaysOnTop) {
          clearRaiseTimers();
          return;
        }
        if (win?.isFocused() || isTrayPopupVisible()) return;
        applyMiniTopMost(win, true);
      }, TOPMOST_KEEPALIVE_MS);
    }
  };

  const raiseIfPinned = () => {
    if (!isOpen() || !state.alwaysOnTop || isTrayPopupVisible()) return;
    applyMiniTopMost(win, true);
    scheduleDelayedRaise();
  };

  const broadcastVisibility = () => {
    const main = options.getMainWindow();
    if (main && !main.isDestroyed()) {
      main.webContents.send('bitchord-mini:visibility', {
        open: isOpen(),
        alwaysOnTop: state.alwaysOnTop,
      });
    }
  };

  const pushState = () => {
    if (!win || win.isDestroyed() || !ready) return;
    win.webContents.send('bitchord-mini:state', state);
  };

  const persistPosition = () => {
    if (!win || win.isDestroyed()) return;
    const { x, y } = win.getBounds();
    savedPos = { x, y };
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = null;
      void getPosStore().set({ position: savedPos });
    }, 300);
  };

  const ensureWindow = (): BrowserWindow => {
    if (win && !win.isDestroyed()) return win;
    const primary = screen.getPrimaryDisplay();
    const pos = clampMiniPlayerBounds(
      savedPos,
      { width: MINI_WINDOW_WIDTH, height: MINI_WINDOW_HEIGHT },
      screen.getAllDisplays(),
      primary,
    );
    state = { ...state, alwaysOnTop: settingsNow().miniPlayerAlwaysOnTop ?? state.alwaysOnTop };

    const mini = new BrowserWindow({
      width: MINI_WINDOW_WIDTH,
      height: MINI_WINDOW_HEIGHT,
      x: pos.x,
      y: pos.y,
      show: false,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      resizable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      alwaysOnTop: state.alwaysOnTop,
      hasShadow: false,
      title: 'BitChord Mini Player',
      webPreferences: {
        ...(options.session && { session: options.session }),
        preload: join(__dirname, 'miniPlayerPreload.cjs'),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    if (process.platform !== 'win32') {
      mini.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    }
    applyMiniTopMost(mini, state.alwaysOnTop);

    ready = false;
    mini.webContents.on('did-finish-load', () => {
      ready = true;
      pushState();
    });
    mini.on('moved', persistPosition);
    mini.on('show', () => {
      if (state.alwaysOnTop) {
        applyMiniTopMost(mini, true);
        scheduleDelayedRaise();
      }
      syncKeepOnTopWatchdog();
      broadcastVisibility();
    });
    mini.on('hide', () => {
      syncKeepOnTopWatchdog();
      broadcastVisibility();
    });
    mini.on('blur', () => {
      raiseIfPinned();
    });
    mini.on('close', (event) => {
      if (isQuitting()) return;
      event.preventDefault();
      openedByMinimize = false;
      mini.hide();
    });
    mini.on('closed', () => {
      clearRaiseTimers();
      win = null;
      ready = false;
      openedByMinimize = false;
      broadcastVisibility();
    });

    void mini.loadFile(join(__dirname, 'miniPlayer.html'));
    win = mini;
    return mini;
  };

  const fromMini = (event: { sender: Electron.WebContents }) =>
    Boolean(win && !win.isDestroyed() && event.sender === win.webContents);

  const onGetState = (event: Electron.IpcMainInvokeEvent) => (fromMini(event) ? state : null);
  const onAction = (event: Electron.IpcMainEvent, raw: unknown) => {
    if (!fromMini(event)) return;
    const action = normalizeMiniPlayerAction(raw);
    if (!action) return;
    const main = options.getMainWindow();
    if (main && !main.isDestroyed()) {
      main.webContents.send('bitchord-mini:action', action);
    }
  };
  const onFocusMain = (event: Electron.IpcMainEvent) => {
    if (!fromMini(event)) return;
    options.showMainWindow();
  };
  const onClose = (event: Electron.IpcMainEvent) => {
    if (!fromMini(event)) return;
    openedByMinimize = false;
    win?.hide();
  };
  const onTogglePin = (event: Electron.IpcMainEvent) => {
    if (!fromMini(event)) return;
    setAlwaysOnTop(!state.alwaysOnTop);
    options.onAlwaysOnTopChange?.(state.alwaysOnTop);
  };

  ipcMain.handle('bitchord-mini-win:get-state', onGetState);
  ipcMain.on('bitchord-mini-win:action', onAction);
  ipcMain.on('bitchord-mini-win:focus-main', onFocusMain);
  ipcMain.on('bitchord-mini-win:close', onClose);
  ipcMain.on('bitchord-mini-win:toggle-pin', onTogglePin);

  const open = () => {
    const mini = ensureWindow();
    state = { ...state, alwaysOnTop: settingsNow().miniPlayerAlwaysOnTop ?? state.alwaysOnTop };
    const pos = clampMiniPlayerBounds(
      savedPos ?? { x: mini.getBounds().x, y: mini.getBounds().y },
      { width: MINI_WINDOW_WIDTH, height: MINI_WINDOW_HEIGHT },
      screen.getAllDisplays(),
      screen.getPrimaryDisplay(),
    );
    mini.setPosition(pos.x, pos.y);
    if (process.platform === 'linux') {
      mini.show();
    } else {
      mini.showInactive();
    }
    applyMiniTopMost(mini, state.alwaysOnTop);
    if (state.alwaysOnTop) {
      scheduleDelayedRaise();
    }
    syncKeepOnTopWatchdog();
    pushState();
    broadcastVisibility();
  };

  const close = () => {
    openedByMinimize = false;
    clearRaiseTimers();
    if (win && !win.isDestroyed() && win.isVisible()) {
      win.hide();
    }
    broadcastVisibility();
  };

  const toggle = () => {
    if (isOpen()) {
      close();
      return false;
    }
    openedByMinimize = false;
    open();
    return true;
  };

  const updateState = (raw: unknown) => {
    state = normalizeMiniPlayerState(raw, state);
    pushState();
  };

  const setAlwaysOnTop = (on: boolean) => {
    state = { ...state, alwaysOnTop: !!on };
    applyMiniTopMost(win, state.alwaysOnTop);
    if (state.alwaysOnTop && isOpen()) {
      scheduleDelayedRaise();
    }
    syncKeepOnTopWatchdog();
    pushState();
    broadcastVisibility();
  };

  const handleMainMinimized = () => {
    if (!settingsNow().miniPlayerAutoShow) return;
    if (!isOpen()) {
      openedByMinimize = true;
      open();
    }
  };

  const handleMainRestored = () => {
    if (openedByMinimize && isOpen()) {
      openedByMinimize = false;
      close();
      return;
    }
    raiseIfPinned();
  };

  const dispose = () => {
    if (saveTimer) clearTimeout(saveTimer);
    clearRaiseTimers();
    posStore?.flush();
    ipcMain.removeHandler('bitchord-mini-win:get-state');
    ipcMain.removeListener('bitchord-mini-win:action', onAction);
    ipcMain.removeListener('bitchord-mini-win:focus-main', onFocusMain);
    ipcMain.removeListener('bitchord-mini-win:close', onClose);
    ipcMain.removeListener('bitchord-mini-win:toggle-pin', onTogglePin);
    if (win && !win.isDestroyed()) {
      win.destroy();
      win = null;
    }
  };

  return {
    isOpen,
    open,
    close,
    toggle,
    updateState,
    setAlwaysOnTop,
    raiseIfPinned,
    handleMainMinimized,
    handleMainRestored,
    dispose,
  };
}
