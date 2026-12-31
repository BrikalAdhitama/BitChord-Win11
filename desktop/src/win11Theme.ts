import { ipcMain, nativeImage, systemPreferences, type BrowserWindow, type NativeImage } from 'electron';
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

export type Rgb = [number, number, number];

export interface Win11Palette {
  colorKey: string;
  rawHex: string;
  surfaceTint: string;
  chromeBg: string;
  contentTop: string;
  contentBottom: string;
  panelBg: string;
  lcdBg: string;
  inputBg: string;
  cardBg: string;
  navSelected: string;
  stroke: string;
  divider: string;
  accent: string;
  accentRgb: string;
  accentHover: string;
  accentPressed: string;
  accentSolid: string;
  accentOnFill: string;
  iconTop: string;
  iconBottom: string;
}

export interface Win11ThemeSnapshot {
  available: boolean;
  palette: Win11Palette;
}

type FromPage = (event: { sender: Electron.WebContents; senderFrame?: Electron.WebFrameMain | null }) => boolean;

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function toHex([r, g, b]: Rgb): string {
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

function mixRgb(a: Rgb, b: Rgb, t: number): Rgb {
  const k = clamp(t, 0, 1);
  return [
    Math.round(a[0] * k + b[0] * (1 - k)),
    Math.round(a[1] * k + b[1] * (1 - k)),
    Math.round(a[2] * k + b[2] * (1 - k)),
  ];
}

function rgbToHsl([r, g, b]: Rgb): [number, number, number] {
  const rf = r / 255;
  const gf = g / 255;
  const bf = b / 255;
  const max = Math.max(rf, gf, bf);
  const min = Math.min(rf, gf, bf);
  const l = (max + min) * 0.5;
  if (Math.abs(max - min) < 1e-6) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h =
    Math.abs(max - rf) < 1e-6
      ? (gf - bf) / d + (gf < bf ? 6 : 0)
      : Math.abs(max - gf) < 1e-6
        ? (bf - rf) / d + 2
        : (rf - gf) / d + 4;
  h *= 60;
  return [h, s, l];
}

function hslToRgb(h: number, s: number, l: number): Rgb {
  const hn = (((h % 360) + 360) % 360) / 360;
  const sn = clamp(s, 0, 1);
  const ln = clamp(l, 0, 1);
  if (sn <= 1e-6) {
    const v = Math.round(ln * 255);
    return [v, v, v];
  }
  const hue2rgb = (p: number, q: number, tIn: number): number => {
    let t = tIn;
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  const q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn;
  const p = 2 * ln - q;
  return [
    Math.round(hue2rgb(p, q, hn + 1 / 3) * 255),
    Math.round(hue2rgb(p, q, hn) * 255),
    Math.round(hue2rgb(p, q, hn - 1 / 3) * 255),
  ];
}

function abgrDwordToRgb(val: number): Rgb {
  return [val & 0xff, (val >>> 8) & 0xff, (val >>> 16) & 0xff];
}

function contrastOn([r, g, b]: Rgb): string {
  const lum = 0.2126 * (r / 255) + 0.7152 * (g / 255) + 0.0722 * (b / 255);
  return lum > 0.52 ? '#141416' : '#ffffff';
}

/** Exact BitChord Desktop Windows 11 Edition palette derivation from live Windows Accent & Start colors. */
export function buildWin11Palette(accIn: Rgb, startIn: Rgb): { palette: Win11Palette; iconTop: Rgb; iconBottom: Rgb } {
  const [h, s, l] = rgbToHsl(accIn);
  const [sh, ss, sl] = rgbToHsl(startIn);

  const surfaceTintRgb = hslToRgb(sh, Math.min(ss, 0.42), clamp(sl, 0.24, 0.34));
  const uiL = clamp(l < 0.54 ? l + 0.14 : l, 0.58, 0.72);
  const accentRgb = hslToRgb(h, clamp(s, 0.35, 0.85), uiL);
  const hoverRgb = hslToRgb(h, clamp(s, 0.35, 0.85), Math.min(uiL + 0.08, 0.8));
  const pressedRgb = hslToRgb(h, clamp(s, 0.35, 0.85), Math.max(uiL - 0.06, 0.45));
  const solidRgb = hslToRgb(h, clamp(s, 0.35, 0.85), clamp(l, 0.34, 0.52));

  const iconTop = hslToRgb(h, Math.min(s + 0.06, 0.85), clamp(l + 0.08, 0.48, 0.64));
  const iconBottom = hslToRgb(sh, Math.min(ss + 0.06, 0.85), clamp(sl - 0.05, 0.26, 0.42));

  const chromeRgb = mixRgb(surfaceTintRgb, [24, 24, 26], 0.34);
  const contentTopRgb = mixRgb(surfaceTintRgb, [33, 33, 36], 0.36);
  const contentBottomRgb = mixRgb(surfaceTintRgb, [25, 25, 28], 0.28);
  const panelRgb = mixRgb(surfaceTintRgb, [26, 26, 29], 0.36);
  const white: Rgb = [255, 255, 255];

  const lcdRgb = mixRgb(white, chromeRgb, 0.055);
  const inputRgb = mixRgb(white, chromeRgb, 0.055);
  const cardRgb = mixRgb(white, contentTopRgb, 0.045);
  const navSelectedRgb = mixRgb(accentRgb, chromeRgb, 0.2);
  const strokeRgb = mixRgb(white, chromeRgb, 0.1);
  const dividerRgb = mixRgb(white, contentTopRgb, 0.08);

  const colorKey = `${toHex(iconTop).slice(1)}-${toHex(iconBottom).slice(1)}`;
  return {
    iconTop,
    iconBottom,
    palette: {
      colorKey,
      rawHex: toHex(accIn).toUpperCase(),
      surfaceTint: toHex(surfaceTintRgb),
      chromeBg: toHex(chromeRgb),
      contentTop: toHex(contentTopRgb),
      contentBottom: toHex(contentBottomRgb),
      panelBg: toHex(panelRgb),
      lcdBg: toHex(lcdRgb),
      inputBg: toHex(inputRgb),
      cardBg: toHex(cardRgb),
      navSelected: toHex(navSelectedRgb),
      stroke: toHex(strokeRgb),
      divider: toHex(dividerRgb),
      accent: toHex(accentRgb),
      accentRgb: `${accentRgb[0]}, ${accentRgb[1]}, ${accentRgb[2]}`,
      accentHover: toHex(hoverRgb),
      accentPressed: toHex(pressedRgb),
      accentSolid: toHex(solidRgb),
      accentOnFill: contrastOn(accentRgb),
      iconTop: toHex(iconTop),
      iconBottom: toHex(iconBottom),
    },
  };
}

const CLASSIC_ICON_TOP: Rgb = [251, 92, 116];
const CLASSIC_ICON_BOTTOM: Rgb = [250, 35, 59];

function parseRgbCsv(raw: string): Rgb | null {
  const parts = raw.split(',').map((s) => Number(s.trim()));
  if (parts.length < 3 || parts.slice(0, 3).some((n) => !Number.isFinite(n))) return null;
  return [clamp(Math.round(parts[0]!), 0, 255), clamp(Math.round(parts[1]!), 0, 255), clamp(Math.round(parts[2]!), 0, 255)];
}

function parseKdeGlobalsAccent(content: string): { accent: Rgb; start: Rgb } | null {
  let section = '';
  let accent: Rgb | null = null;
  let selectionBg: Rgb | null = null;
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#') || line.startsWith(';')) continue;
    if (line.startsWith('[') && line.endsWith(']')) {
      section = line.slice(1, -1).trim();
      continue;
    }
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    const val = line.slice(eq + 1).trim();
    if (section === 'General' && key === 'AccentColor') {
      accent = parseRgbCsv(val);
    } else if (section === 'Colors:Selection' && key === 'BackgroundNormal') {
      selectionBg = parseRgbCsv(val);
    }
  }
  const primary = accent ?? selectionBg;
  if (!primary) return null;
  return { accent: primary, start: selectionBg ?? primary };
}

function kdeGlobalsPath(): string {
  const xdgConfig = process.env.XDG_CONFIG_HOME?.trim();
  return join(xdgConfig || join(homedir(), '.config'), 'kdeglobals');
}

function readLinuxAccentSync(): { accent: Rgb; start: Rgb } | null {
  if (process.platform !== 'linux') return null;
  try {
    return parseKdeGlobalsAccent(readFileSync(kdeGlobalsPath(), 'utf8'));
  } catch {
    return null;
  }
}

function readXdgPortalAccent(): Promise<Rgb | null> {
  if (process.platform !== 'linux') return Promise.resolve(null);
  return new Promise((resolve) => {
    execFile(
      'gdbus',
      [
        'call',
        '--session',
        '--dest',
        'org.freedesktop.portal.Desktop',
        '--object-path',
        '/org/freedesktop/portal/desktop',
        '--method',
        'org.freedesktop.portal.Settings.Read',
        'org.freedesktop.appearance',
        'accent-color',
      ],
      { timeout: 1500 },
      (err, stdout) => {
        if (err || !stdout) return resolve(null);
        const m = /\(\s*([0-9]*\.?[0-9]+)\s*,\s*([0-9]*\.?[0-9]+)\s*,\s*([0-9]*\.?[0-9]+)\s*\)/.exec(stdout);
        if (!m) return resolve(null);
        const r = Number(m[1]);
        const g = Number(m[2]);
        const b = Number(m[3]);
        if (![r, g, b].every((v) => Number.isFinite(v) && v >= 0 && v <= 1)) return resolve(null);
        resolve([Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)]);
      },
    );
  });
}

async function readLinuxDesktopAccent(): Promise<{ accent: Rgb; start: Rgb } | null> {
  if (process.platform !== 'linux') return null;
  try {
    const content = await readFile(kdeGlobalsPath(), 'utf8');
    const parsed = parseKdeGlobalsAccent(content);
    if (parsed) return parsed;
  } catch {
    // Not KDE or kdeglobals missing; try XDG Desktop Portal below.
  }
  const portal = await readXdgPortalAccent();
  return portal ? { accent: portal, start: portal } : null;
}

function readElectronAccentSync(): { accent: Rgb; start: Rgb } {
  if (process.platform === 'linux') {
    const linuxAcc = readLinuxAccentSync();
    if (linuxAcc) return linuxAcc;
  }
  try {
    if (process.platform === 'win32' && typeof systemPreferences.getAccentColor === 'function') {
      const hex = systemPreferences.getAccentColor();
      if (hex && hex.length >= 6) {
        const r = parseInt(hex.slice(0, 2), 16);
        const g = parseInt(hex.slice(2, 4), 16);
        const b = parseInt(hex.slice(4, 6), 16);
        if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
          const rgb: Rgb = [r, g, b];
          return { accent: rgb, start: rgb };
        }
      }
    }
  } catch {
    // Fallback below.
  }
  return { accent: [184, 128, 86], start: [184, 128, 86] };
}

/** Reads Windows 11 live AccentColorMenu / StartColorMenu / AccentPalette from Explorer\Accent. */
function readRegistryAccent(): Promise<{ accent: Rgb; start: Rgb } | null> {
  if (process.platform !== 'win32') return Promise.resolve(null);
  return new Promise((resolve) => {
    execFile(
      'reg.exe',
      ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Accent'],
      { windowsHide: true, timeout: 2000 },
      (err, stdout) => {
        if (err || !stdout) return resolve(null);
        let accent: Rgb | null = null;
        let start: Rgb | null = null;
        const accMatch = /AccentColorMenu\s+REG_DWORD\s+0x([0-9a-fA-F]+)/.exec(stdout);
        if (accMatch) accent = abgrDwordToRgb(parseInt(accMatch[1]!, 16));
        const startMatch = /StartColorMenu\s+REG_DWORD\s+0x([0-9a-fA-F]+)/.exec(stdout);
        if (startMatch) start = abgrDwordToRgb(parseInt(startMatch[1]!, 16));

        if (!accent || !start) {
          const palMatch = /AccentPalette\s+REG_BINARY\s+([0-9a-fA-F]+)/.exec(stdout);
          if (palMatch && palMatch[1]!.length >= 40) {
            const hex = palMatch[1]!;
            const byteAt = (idx: number) => parseInt(hex.slice(idx * 2, idx * 2 + 2), 16);
            if (!accent) accent = [byteAt(12), byteAt(13), byteAt(14)];
            if (!start) start = [byteAt(16), byteAt(17), byteAt(18)];
          }
        }
        const primary = accent ?? start;
        if (!primary) return resolve(null);
        resolve({ accent: primary, start: start ?? primary });
      },
    );
  });
}

/** Renders a crisp anti-aliased BitChord rounded wave icon directly to an Electron NativeImage (BGRA). */
export function createTintedBitChordIcon(iconTop: Rgb, iconBottom: Rgb, size = 64): NativeImage {
  const bgra = Buffer.alloc(size * size * 4);
  const radius = size * (15 / 64);
  const half = size * 0.5;
  const arcs: [number, number, number, number][] = [
    [-0.42, 0.54, 0.22, 0.075],
    [-0.08, 0.66, 0.26, 0.085],
    [0.28, 0.78, 0.3, 0.095],
  ];

  for (let y = 0; y < size; y++) {
    const fy = y + 0.5;
    const t = y / Math.max(1, size - 1);
    const bgR = iconTop[0] + (iconBottom[0] - iconTop[0]) * t;
    const bgG = iconTop[1] + (iconBottom[1] - iconTop[1]) * t;
    const bgB = iconTop[2] + (iconBottom[2] - iconTop[2]) * t;

    for (let x = 0; x < size; x++) {
      const fx = x + 0.5;
      const qx = Math.abs(fx - half) - (half - radius - 1);
      const qy = Math.abs(fy - half) - (half - radius - 1);
      const dist = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius;
      const alpha = clamp(0.5 - dist, 0, 1);
      if (alpha <= 0) continue;

      const nx = (fx - half) / half;
      const ny = (fy - half) / half;
      let waveCov = 0;
      for (const [cy, span, curve, thick] of arcs) {
        if (Math.abs(nx) <= span + thick) {
          const u = clamp(nx / span, -1, 1);
          const arcY = cy + curve * (1 - u * u) - 0.04 * u;
          const dx = Math.max(Math.abs(nx) - span, 0);
          const dy = ny - arcY;
          const d = Math.hypot(dx, dy) - thick;
          const cov = clamp((0.04 - d) / 0.06, 0, 1);
          if (cov > waveCov) waveCov = cov;
        }
      }

      const r = Math.round(bgR * (1 - waveCov) + 255 * waveCov);
      const g = Math.round(bgG * (1 - waveCov) + 255 * waveCov);
      const b = Math.round(bgB * (1 - waveCov) + 255 * waveCov);
      const a = Math.round(alpha * 255);
      // Electron createFromBitmap expects premultiplied BGRA on Windows.
      const premul = a / 255;
      const off = (y * size + x) * 4;
      bgra[off] = Math.round(b * premul);
      bgra[off + 1] = Math.round(g * premul);
      bgra[off + 2] = Math.round(r * premul);
      bgra[off + 3] = a;
    }
  }

  return nativeImage.createFromBitmap(bgra, { width: size, height: size });
}

export interface Win11ThemeController {
  getSnapshot(): Win11ThemeSnapshot;
  applyToWindow(window: BrowserWindow): void;
  dispose(): void;
}

/**
 * Keeps BitChord's window icon, tray icon, and renderer CSS tokens in sync
 * with Windows 11's live Desktop Accent Color.
 */
export type Win11ThemeMode = 'win11' | 'cover' | 'dark' | 'light' | 'system';

export interface CoverIconAccent {
  iconTop: string;
  iconBottom: string;
  chromeBg: string;
}

function parseHexRgb(hex: unknown): Rgb | null {
  if (typeof hex !== 'string') return null;
  const m = /^#?([0-9a-fA-F]{6})$/.exec(hex.trim());
  if (!m) return null;
  const raw = m[1]!;
  return [
    parseInt(raw.slice(0, 2), 16),
    parseInt(raw.slice(2, 4), 16),
    parseInt(raw.slice(4, 6), 16),
  ];
}

export function serveWin11Theme(
  getWindow: () => BrowserWindow | null,
  fromPage: FromPage,
  onTrayIcon: (icon: NativeImage | null) => void,
): Win11ThemeController {
  const available = process.platform === 'win32' || process.platform === 'linux';
  const initial = readElectronAccentSync();
  let built = buildWin11Palette(initial.accent, initial.start);
  let activeMode: Win11ThemeMode = available ? 'win11' : 'dark';
  let coverAccent: { iconTop: Rgb; iconBottom: Rgb; chromeBg: string; key: string } | null = null;
  let lastAppliedIconKey = '';

  const resolveActiveVisuals = () => {
    if (activeMode === 'cover' && coverAccent) {
      return {
        top: coverAccent.iconTop,
        bottom: coverAccent.iconBottom,
        bg: coverAccent.chromeBg,
        key: coverAccent.key,
      };
    }
    if (activeMode === 'win11' || activeMode === 'cover') {
      return {
        top: built.iconTop,
        bottom: built.iconBottom,
        bg: built.palette.chromeBg,
        key: built.palette.colorKey,
      };
    }
    return {
      top: CLASSIC_ICON_TOP,
      bottom: CLASSIC_ICON_BOTTOM,
      bg: activeMode === 'light' ? '#ffffff' : '#1f1f1f',
      key: `classic-${activeMode}`,
    };
  };

  const applyIcons = (force = false) => {
    if (!available) return;
    const { top, bottom, bg, key } = resolveActiveVisuals();
    if (!force && key === lastAppliedIconKey) return;
    lastAppliedIconKey = key;

    const winIcon = createTintedBitChordIcon(top, bottom, 64);
    const trayIcon = createTintedBitChordIcon(top, bottom, 32);
    const win = getWindow();
    if (win && !win.isDestroyed()) {
      win.setIcon(winIcon);
      win.setBackgroundColor(bg);
    }
    onTrayIcon(trayIcon);
  };

  const broadcast = () => {
    const win = getWindow();
    if (win && !win.isDestroyed()) {
      win.webContents.send('bitchord-theme:changed', { available, palette: built.palette });
    }
  };

  let polling = false;
  const refresh = async () => {
    if (!available || polling) return;
    polling = true;
    try {
      const live = process.platform === 'win32' ? await readRegistryAccent() : await readLinuxDesktopAccent();
      const fallback = readElectronAccentSync();
      const acc = live?.accent ?? fallback.accent;
      const start = live?.start ?? fallback.start;
      const next = buildWin11Palette(acc, start);
      if (next.palette.colorKey !== built.palette.colorKey || next.palette.rawHex !== built.palette.rawHex) {
        built = next;
        applyIcons(false);
        broadcast();
      }
    } finally {
      polling = false;
    }
  };

  ipcMain.handle('bitchord-theme:get', (event) => (fromPage(event) ? { available, palette: built.palette } : null));
  ipcMain.handle('bitchord-theme:set-mode', (event, mode: unknown) => {
    if (!fromPage(event)) return null;
    if (mode === 'win11' || mode === 'cover' || mode === 'dark' || mode === 'light' || mode === 'system') {
      activeMode = mode;
      applyIcons(true);
    }
    return { available, palette: built.palette };
  });
  ipcMain.handle('bitchord-theme:set-cover-accent', (event, payload: unknown) => {
    if (!fromPage(event)) return;
    if (!payload || typeof payload !== 'object') {
      coverAccent = null;
      if (activeMode === 'cover') applyIcons(false);
      return;
    }
    const raw = payload as Partial<CoverIconAccent>;
    const top = parseHexRgb(raw.iconTop);
    const bottom = parseHexRgb(raw.iconBottom);
    const bgRgb = parseHexRgb(raw.chromeBg);
    if (!top || !bottom || !bgRgb) return;
    const chromeBg = toHex(bgRgb);
    coverAccent = {
      iconTop: top,
      iconBottom: bottom,
      chromeBg,
      key: `cover-${toHex(top).slice(1)}-${toHex(bottom).slice(1)}`,
    };
    if (activeMode === 'cover') applyIcons(false);
  });

  const onAccentChanged = () => void refresh();
  if (available) {
    if (process.platform === 'win32') systemPreferences.on('accent-color-changed', onAccentChanged);
    void refresh();
  }
  const timer = available ? setInterval(() => void refresh(), 3000) : null;
  timer?.unref();

  return {
    getSnapshot: () => ({ available, palette: built.palette }),
    applyToWindow: (window) => {
      if (!available || window.isDestroyed()) return;
      const { top, bottom, bg, key } = resolveActiveVisuals();
      window.setIcon(createTintedBitChordIcon(top, bottom, 64));
      window.setBackgroundColor(bg);
      onTrayIcon(createTintedBitChordIcon(top, bottom, 32));
      lastAppliedIconKey = key;
    },
    dispose: () => {
      if (timer) clearInterval(timer);
      if (process.platform === 'win32') systemPreferences.removeListener('accent-color-changed', onAccentChanged);
    },
  };
}
