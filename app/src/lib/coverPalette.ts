import type { Win11Palette } from '@/desktop';
import { artworkAtPixels } from './artwork';

export type Rgb = [number, number, number];

const MAX_CACHE = 48;
const paletteCache = new Map<string, Win11Palette>();
const inflight = new Map<string, Promise<Win11Palette>>();

function setBounded(key: string, value: Win11Palette) {
  if (paletteCache.has(key)) paletteCache.delete(key);
  paletteCache.set(key, value);
  if (paletteCache.size > MAX_CACHE) {
    const oldest = paletteCache.keys().next().value;
    if (oldest) paletteCache.delete(oldest);
  }
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function toHex([r, g, b]: Rgb): string {
  return `#${clamp(Math.round(r), 0, 255).toString(16).padStart(2, '0')}${clamp(Math.round(g), 0, 255).toString(16).padStart(2, '0')}${clamp(Math.round(b), 0, 255).toString(16).padStart(2, '0')}`;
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

function contrastOn([r, g, b]: Rgb): string {
  const lum = 0.2126 * (r / 255) + 0.7152 * (g / 255) + 0.0722 * (b / 255);
  return lum > 0.52 ? '#141416' : '#ffffff';
}

/**
 * Derives a calm, matte Windows 11 Edition palette from cover art colors.
 * Matches desktop/src/win11Theme.ts so sidebar, content sheet, cards and icons
 * stay solid, high-contrast and never glassy or eye-searing.
 */
export function buildAdaptivePalette(accIn: Rgb, startIn: Rgb = accIn): Win11Palette {
  const [h, s, l] = rgbToHsl(accIn);
  const [sh, ss, sl] = rgbToHsl(startIn);
  const isNeutral = s < 0.08 && ss < 0.08;

  const surfaceTintRgb = isNeutral
    ? hslToRgb(sh, Math.min(ss, 0.06), 0.24)
    : hslToRgb(sh, Math.min(ss, 0.38), clamp(sl, 0.23, 0.33));

  const accentSat = isNeutral ? Math.min(s, 0.08) : clamp(s, 0.34, 0.78);
  const uiL = isNeutral ? 0.72 : clamp(l < 0.54 ? l + 0.14 : l, 0.58, 0.72);
  const accentRgb = hslToRgb(h, accentSat, uiL);
  const hoverRgb = hslToRgb(h, accentSat, Math.min(uiL + 0.08, 0.82));
  const pressedRgb = hslToRgb(h, accentSat, Math.max(uiL - 0.06, 0.45));
  const solidRgb = hslToRgb(h, isNeutral ? Math.min(s, 0.08) : clamp(s, 0.34, 0.76), clamp(l, 0.34, 0.5));

  const iconTop = isNeutral
    ? hslToRgb(h, Math.min(s, 0.08), 0.56)
    : hslToRgb(h, Math.min(s + 0.05, 0.82), clamp(l + 0.08, 0.48, 0.64));
  const iconBottom = isNeutral
    ? hslToRgb(sh, Math.min(ss, 0.08), 0.34)
    : hslToRgb(sh, Math.min(ss + 0.05, 0.82), clamp(sl - 0.05, 0.26, 0.42));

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

  const colorKey = `cover-${toHex(iconTop).slice(1)}-${toHex(iconBottom).slice(1)}`;
  return {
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
  };
}

/**
 * Extracts dominant accent & surface tint RGBs from RGBA pixels using a
 * midtone-chroma weighted hue histogram so borders and pure black/white areas
 * don't wash out the album's real mood.
 */
export function extractCoverColorsFromPixels(data: ArrayLike<number>): { accent: Rgb; surface: Rgb } {
  const BINS = 16;
  const bins = Array.from({ length: BINS }, () => ({ w: 0, r: 0, g: 0, b: 0 }));
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let sumS = 0;
  let count = 0;

  for (let i = 0; i + 2 < data.length; i += 4) {
    const r = data[i]!;
    const g = data[i + 1]!;
    const b = data[i + 2]!;
    const [h, s, l] = rgbToHsl([r, g, b]);
    sumR += r;
    sumG += g;
    sumB += b;
    sumS += s;
    count++;

    const midtone = Math.sin(Math.PI * l);
    const w = Math.pow(s, 1.8) * midtone;
    if (w > 0.008) {
      const idx = Math.floor((h / 360) * BINS) % BINS;
      const bin = bins[idx]!;
      bin.w += w;
      bin.r += r * w;
      bin.g += g * w;
      bin.b += b * w;
    }
  }

  if (count === 0) return { accent: [140, 140, 150], surface: [100, 100, 110] };

  let bestIdx = 0;
  for (let i = 1; i < BINS; i++) {
    if (bins[i]!.w > bins[bestIdx]!.w) bestIdx = i;
  }
  const best = bins[bestIdx]!;
  const avgS = sumS / count;

  if (best.w / count < 0.012 || avgS < 0.08) {
    const neutral: Rgb = [Math.round(sumR / count), Math.round(sumG / count), Math.round(sumB / count)];
    return { accent: neutral, surface: neutral };
  }

  const dominant: Rgb = [
    Math.round(best.r / best.w),
    Math.round(best.g / best.w),
    Math.round(best.b / best.w),
  ];

  // Blend slightly with the neighbor hues or average for a cohesive matte surface tint.
  const avgRgb: Rgb = [Math.round(sumR / count), Math.round(sumG / count), Math.round(sumB / count)];
  const surface = mixRgb(dominant, avgRgb, 0.72);
  return { accent: dominant, surface };
}

export function cachedCoverPalette(url: string | null | undefined): Win11Palette | null {
  return url ? (paletteCache.get(url) ?? null) : null;
}

export function extractCoverPalette(url: string): Promise<Win11Palette> {
  const cached = paletteCache.get(url);
  if (cached) return Promise.resolve(cached);
  const pending = inflight.get(url);
  if (pending) return pending;

  const job = (async () => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.decoding = 'async';
    img.src = artworkAtPixels(url, 60);
    await img.decode();
    const side = 24;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = side;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('2d canvas unavailable');
    ctx.drawImage(img, 0, 0, side, side);
    const { data } = ctx.getImageData(0, 0, side, side);
    const { accent, surface } = extractCoverColorsFromPixels(data);
    const palette = buildAdaptivePalette(accent, surface);
    setBounded(url, palette);
    return palette;
  })().finally(() => {
    inflight.delete(url);
  });

  inflight.set(url, job);
  return job;
}
