import { create } from 'zustand';
import { desktop, type Win11Palette } from '@/desktop';

export type SidePanel = 'up-next' | 'lyrics' | null;
export type FullScreenPanel = 'lyrics' | 'queue' | null;
export type FullScreenTheme = 'simple' | 'glassy';
export type ThemePreference = 'win11' | 'cover' | 'system' | 'light' | 'dark';
export type VisualizerMode = 'off' | 'minimal' | 'vivid';
export type FullScreenPhase = 'closed' | 'opening' | 'open' | 'closing';

interface UiState {
  /** The right-hand glass panel (report §7); one of Up Next or Lyrics at a time. */
  sidePanel: SidePanel;
  toggleSidePanel: (panel: Exclude<SidePanel, null>) => void;
  closeSidePanel: () => void;
  /** The full-screen player: artwork, controls and lyrics over the artwork's mesh (report §7). */
  fullScreen: boolean;
  fullScreenPhase: FullScreenPhase;
  /** Full-screen backdrop style: 'simple' (colored mesh) or 'glassy' (frosted refractive glass). */
  fullScreenTheme: FullScreenTheme;
  setFullScreenTheme: (theme: FullScreenTheme) => void;
  /** Remembered right-hand column in the full-screen player; closed by default. */
  fullScreenPanel: FullScreenPanel;
  setFullScreenPanel: (panel: FullScreenPanel) => void;
  setFullScreen: (open: boolean) => void;
  setFullScreenPhase: (phase: FullScreenPhase) => void;
  finishCloseFullScreen: () => void;
  /** The sidebar as a drawer, below 484px where it's otherwise hidden. */
  drawerOpen: boolean;
  setDrawerOpen: (open: boolean) => void;
  /** The extension install banner, dismissed for this tab only. */
  installBannerDismissed: boolean;
  dismissInstallBanner: () => void;
  /** Appearance: Windows 11 live accent ('win11'), Adaptive Cover Art ('cover'), OS ('system'), or forced 'light' / 'dark'. */
  theme: ThemePreference;
  setTheme: (theme: ThemePreference) => void;
  /** Latest live Windows 11 palette reported by the desktop main process. */
  win11Palette: Win11Palette | null;
  /** Latest matte palette derived from the currently playing album cover. */
  coverPalette: Win11Palette | null;
  setCoverPalette: (palette: Win11Palette | null) => void;
  /** Real-time audio visualizer style in the top LCD bar & Full-Screen Player. */
  visualizer: VisualizerMode;
  setVisualizer: (mode: VisualizerMode) => void;
  /** Open modals that push the underlying surface back. */
  modalDepth: number;
  pushModalDepth: () => void;
  popModalDepth: () => void;
  /** Audio Pipeline telemetry sheet opened from QualityBadge (miniplayer or full-screen). */
  audioPipelineOpen: boolean;
  setAudioPipelineOpen: (open: boolean) => void;
  /** Android-parity Automix overview popup opened from player menu or Mixing label. */
  automixOverviewOpen: boolean;
  setAutomixOverviewOpen: (open: boolean) => void;
  /** Monotonic token bumped by keyboard volume/mute shortcuts to briefly slide out the VolumeControl. */
  volumeRevealToken: number;
  revealVolume: () => void;
}

const BANNER_KEY = 'bitchord:install-banner-dismissed';
const THEME_KEY = 'bitchord:theme';
const WIN11_MIGRATED_KEY = 'bitchord:win11-theme-v1';
const VISUALIZER_KEY = 'bitchord:visualizer';
const FS_PANEL_KEY = 'bitchord:fs-panel';
const FS_THEME_KEY = 'bitchord:fs-theme';

function readInitialVisualizer(): VisualizerMode {
  const saved = localStorage.getItem(VISUALIZER_KEY);
  if (saved === 'off' || saved === 'minimal' || saved === 'vivid') return saved;
  return 'minimal';
}

function readInitialFsPanel(): FullScreenPanel {
  const saved = localStorage.getItem(FS_PANEL_KEY);
  if (saved === 'lyrics' || saved === 'queue') return saved;
  if (saved === 'main') return null;
  return desktop?.platform === 'win32' || desktop?.platform === 'linux' ? 'lyrics' : null;
}

function applyUiStyle(style: FullScreenTheme) {
  document.documentElement.dataset.uiStyle = style;
}

function readInitialFsTheme(): FullScreenTheme {
  const saved = localStorage.getItem(FS_THEME_KEY);
  const style: FullScreenTheme = saved === 'glassy' ? 'glassy' : 'simple';
  applyUiStyle(style);
  return style;
}
const darkMedia = window.matchMedia('(prefers-color-scheme: dark)');
const isWinDesktop = desktop?.platform === 'win32' || desktop?.platform === 'linux';

function isTintedTheme(pref: ThemePreference): pref is 'win11' | 'cover' {
  return pref === 'win11' || pref === 'cover';
}

function resolveTheme(pref: ThemePreference): 'light' | 'dark' {
  if (isTintedTheme(pref)) return 'dark';
  return pref === 'system' ? (darkMedia.matches ? 'dark' : 'light') : pref;
}

function pickActivePalette(
  pref: ThemePreference,
  win11Palette: Win11Palette | null,
  coverPalette: Win11Palette | null,
): Win11Palette | null {
  if (pref === 'cover') return coverPalette ?? win11Palette;
  if (pref === 'win11') return win11Palette;
  return null;
}

function syncCoverIcon(palette: Win11Palette | null) {
  void desktop?.win11Theme?.setCoverAccent?.(
    palette
      ? { iconTop: palette.iconTop, iconBottom: palette.iconBottom, chromeBg: palette.chromeBg }
      : null,
  );
}

const WIN11_CSS_VARS = [
  '--win-chrome-bg',
  '--win-content-top',
  '--win-content-bottom',
  '--win-panel-bg',
  '--win-lcd-bg',
  '--win-input-bg',
  '--win-card-bg',
  '--win-nav-selected',
  '--win-stroke',
  '--win-divider',
  '--win-accent',
  '--win-accent-rgb',
  '--win-accent-hover',
  '--win-accent-pressed',
  '--win-accent-solid',
  '--win-accent-on-fill',
  '--win-icon-top',
  '--win-icon-bottom',
] as const;

function applyWin11PaletteVars(palette: Win11Palette | null, enabled: boolean) {
  const style = document.documentElement.style;
  if (!enabled || !palette) {
    for (const prop of WIN11_CSS_VARS) style.removeProperty(prop);
    return;
  }
  style.setProperty('--win-chrome-bg', palette.chromeBg);
  style.setProperty('--win-content-top', palette.contentTop);
  style.setProperty('--win-content-bottom', palette.contentBottom);
  style.setProperty('--win-panel-bg', palette.panelBg);
  style.setProperty('--win-lcd-bg', palette.lcdBg);
  style.setProperty('--win-input-bg', palette.inputBg);
  style.setProperty('--win-card-bg', palette.cardBg);
  style.setProperty('--win-nav-selected', palette.navSelected);
  style.setProperty('--win-stroke', palette.stroke);
  style.setProperty('--win-divider', palette.divider);
  style.setProperty('--win-accent', palette.accent);
  style.setProperty('--win-accent-rgb', palette.accentRgb);
  style.setProperty('--win-accent-hover', palette.accentHover);
  style.setProperty('--win-accent-pressed', palette.accentPressed);
  style.setProperty('--win-accent-solid', palette.accentSolid);
  style.setProperty('--win-accent-on-fill', palette.accentOnFill);
  style.setProperty('--win-icon-top', palette.iconTop);
  style.setProperty('--win-icon-bottom', palette.iconBottom);
}

function applyTheme(pref: ThemePreference, animate: boolean, palette: Win11Palette | null = null) {
  const resolved = resolveTheme(pref);
  const tintedOn = isTintedTheme(pref);
  const current = document.documentElement.dataset.theme;
  const currentWin11 = document.documentElement.dataset.win11 === 'true';
  const commit = () => {
    document.documentElement.dataset.theme = resolved;
    if (tintedOn) document.documentElement.dataset.win11 = 'true';
    else delete document.documentElement.dataset.win11;
    applyWin11PaletteVars(palette, tintedOn);
  };
  if (current === resolved && currentWin11 === tintedOn) {
    applyWin11PaletteVars(palette, tintedOn);
    return;
  }
  if (animate && typeof document.startViewTransition === 'function' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    document.startViewTransition(commit);
  } else {
    commit();
  }
}

function readInitialTheme(): ThemePreference {
  if (isWinDesktop) document.documentElement.dataset.winChrome = 'true';
  let saved = localStorage.getItem(THEME_KEY);
  // One-time upgrade for existing Windows installs so Windows 11 Edition activates immediately.
  if (isWinDesktop && !localStorage.getItem(WIN11_MIGRATED_KEY)) {
    localStorage.setItem(WIN11_MIGRATED_KEY, '1');
    if (saved !== 'light') {
      saved = 'win11';
      localStorage.setItem(THEME_KEY, 'win11');
    }
  }
  const pref: ThemePreference =
    saved === 'win11' || saved === 'cover' || saved === 'light' || saved === 'dark' || saved === 'system'
      ? saved
      : isWinDesktop
        ? 'win11'
        : 'dark';
  document.documentElement.dataset.theme = resolveTheme(pref);
  if (isTintedTheme(pref)) document.documentElement.dataset.win11 = 'true';
  else delete document.documentElement.dataset.win11;
  return pref;
}

export const useUi = create<UiState>()((set) => ({
  sidePanel: null,
  toggleSidePanel: (panel) => set((s) => ({ sidePanel: s.sidePanel === panel ? null : panel })),
  closeSidePanel: () => set({ sidePanel: null }),
  fullScreen: false,
  fullScreenPhase: 'closed',
  fullScreenTheme: readInitialFsTheme(),
  setFullScreenTheme: (fullScreenTheme) => {
    localStorage.setItem(FS_THEME_KEY, fullScreenTheme);
    applyUiStyle(fullScreenTheme);
    set({ fullScreenTheme });
  },
  fullScreenPanel: readInitialFsPanel(),
  setFullScreenPanel: (fullScreenPanel) => {
    if (fullScreenPanel) localStorage.setItem(FS_PANEL_KEY, fullScreenPanel);
    else localStorage.setItem(FS_PANEL_KEY, 'main');
    set({ fullScreenPanel });
  },
  setFullScreen: (open) =>
    set((s) => {
      if (open) {
        if (s.fullScreenPhase === 'open' || s.fullScreenPhase === 'opening') return s;
        return { fullScreen: true, fullScreenPhase: 'opening' };
      }
      if (s.fullScreenPhase === 'closed' || s.fullScreenPhase === 'closing') return s;
      return { fullScreen: true, fullScreenPhase: 'closing' };
    }),
  setFullScreenPhase: (phase) => set({ fullScreenPhase: phase, fullScreen: phase !== 'closed' }),
  finishCloseFullScreen: () =>
    set((s) => (s.fullScreenPhase === 'closing' ? { fullScreenPhase: 'closed', fullScreen: false } : s)),
  drawerOpen: false,
  setDrawerOpen: (drawerOpen) => set({ drawerOpen }),
  installBannerDismissed: sessionStorage.getItem(BANNER_KEY) === '1',
  dismissInstallBanner: () => {
    sessionStorage.setItem(BANNER_KEY, '1');
    set({ installBannerDismissed: true });
  },
  theme: readInitialTheme(),
  win11Palette: null,
  coverPalette: null,
  visualizer: readInitialVisualizer(),
  setTheme: (theme) => {
    localStorage.setItem(THEME_KEY, theme);
    localStorage.setItem(WIN11_MIGRATED_KEY, '1');
    const state = useUi.getState();
    applyTheme(theme, true, pickActivePalette(theme, state.win11Palette, state.coverPalette));
    if (theme === 'cover') syncCoverIcon(state.coverPalette);
    void desktop?.win11Theme?.setMode(theme);
    set({ theme });
  },
  setCoverPalette: (coverPalette) => {
    const state = useUi.getState();
    if (state.coverPalette?.colorKey === coverPalette?.colorKey && state.coverPalette?.rawHex === coverPalette?.rawHex) {
      return;
    }
    set({ coverPalette });
    if (state.theme === 'cover') {
      applyWin11PaletteVars(pickActivePalette('cover', state.win11Palette, coverPalette), true);
      syncCoverIcon(coverPalette);
    }
  },
  setVisualizer: (visualizer) => {
    localStorage.setItem(VISUALIZER_KEY, visualizer);
    set({ visualizer });
  },
  modalDepth: 0,
  pushModalDepth: () => set((s) => ({ modalDepth: s.modalDepth + 1 })),
  popModalDepth: () => set((s) => ({ modalDepth: Math.max(0, s.modalDepth - 1) })),
  audioPipelineOpen: false,
  setAudioPipelineOpen: (audioPipelineOpen) => set({ audioPipelineOpen }),
  automixOverviewOpen: false,
  setAutomixOverviewOpen: (automixOverviewOpen) => set({ automixOverviewOpen }),
  volumeRevealToken: 0,
  revealVolume: () => set((s) => ({ volumeRevealToken: s.volumeRevealToken + 1 })),
}));

darkMedia.addEventListener('change', () => {
  if (useUi.getState().theme === 'system') applyTheme('system', true);
});

/** Subscribes to Windows 11 live Desktop Accent updates and keeps CSS tokens & icons synced. */
export function startWin11ThemeSync(): () => void {
  const api = desktop?.win11Theme;
  if (!api) return () => {};
  const applySnapshot = (snapshot: { available: boolean; palette: Win11Palette } | null) => {
    if (!snapshot?.palette) return;
    const state = useUi.getState();
    const activePalette = pickActivePalette(state.theme, snapshot.palette, state.coverPalette);
    applyWin11PaletteVars(activePalette, isTintedTheme(state.theme));
    useUi.setState({ win11Palette: snapshot.palette });
  };
  void api.setMode(useUi.getState().theme).then(applySnapshot).catch(() => {});
  return api.onChange(applySnapshot);
}

// For browser-driven tests, next to __bcPlayer.
if (import.meta.env.DEV) Object.assign(window, { __bcUi: useUi });
