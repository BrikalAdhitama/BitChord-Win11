import { describe, expect, it } from 'vitest';
import { buildAdaptivePalette, extractCoverColorsFromPixels } from './coverPalette';

function solidPixels(r: number, g: number, b: number, n = 16): Uint8ClampedArray {
  const out = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) {
    out[i * 4] = r;
    out[i * 4 + 1] = g;
    out[i * 4 + 2] = b;
    out[i * 4 + 3] = 255;
  }
  return out;
}

describe('coverPalette', () => {
  it('extracts vibrant chromatic hue even when surrounded by dark borders', () => {
    const border = solidPixels(10, 10, 12, 12);
    const art = solidPixels(40, 155, 225, 12);
    const combined = new Uint8ClampedArray(border.length + art.length);
    combined.set(border, 0);
    combined.set(art, border.length);

    const { accent } = extractCoverColorsFromPixels(combined);
    expect(accent[2]).toBeGreaterThan(accent[0] + 100);
    const palette = buildAdaptivePalette(accent);
    expect(palette.colorKey).toMatch(/^cover-[0-9a-f]{6}-[0-9a-f]{6}$/);
    expect(palette.accent).toMatch(/^#[0-9a-f]{6}$/);
    expect(palette.chromeBg).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('keeps monochrome / grayscale album covers neutral matte instead of false red', () => {
    const pixels = solidPixels(160, 160, 160, 24);
    const { accent, surface } = extractCoverColorsFromPixels(pixels);
    const palette = buildAdaptivePalette(accent, surface);
    // All RGB channels of neutral accent should stay nearly equal.
    const r = parseInt(palette.accent.slice(1, 3), 16);
    const g = parseInt(palette.accent.slice(3, 5), 16);
    const b = parseInt(palette.accent.slice(5, 7), 16);
    expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThanOrEqual(8);
  });
});
