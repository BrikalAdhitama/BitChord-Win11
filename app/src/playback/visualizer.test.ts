import { describe, expect, it } from 'vitest';
import { extractLogSpectrum, SPECTRUM_BANDS } from './visualizerMath';

describe('visualizer extractLogSpectrum', () => {
  it('returns zeroed bands and energy for silent FFT frames', () => {
    const silent = new Uint8Array(128);
    const out = new Float32Array(SPECTRUM_BANDS);
    const { bass, energy } = extractLogSpectrum(silent, 48000, out);
    expect(bass).toBe(0);
    expect(energy).toBe(0);
    expect(Array.from(out).every((v) => v === 0)).toBe(true);
  });

  it('concentrates energy in low bands when sub-bass bins are active', () => {
    const fft = new Uint8Array(128);
    // ~90-180 Hz bins at 48kHz / 256 FFT (187.5 Hz per bin -> bin 1 is ~187Hz)
    fft[1] = 240;
    const out = new Float32Array(SPECTRUM_BANDS);
    const { bass, energy } = extractLogSpectrum(fft, 48000, out);
    expect(bass).toBeGreaterThan(0.4);
    expect(energy).toBeGreaterThan(0);
    // High-frequency bins remain quiet.
    expect(out[SPECTRUM_BANDS - 1]).toBe(0);
  });

  it('keeps output normalized within 0..1 even at full scale', () => {
    const loud = new Uint8Array(128).fill(255);
    const out = new Float32Array(SPECTRUM_BANDS);
    const { bass, energy } = extractLogSpectrum(loud, 48000, out);
    expect(bass).toBeLessThanOrEqual(1);
    expect(energy).toBeLessThanOrEqual(1);
    expect(Array.from(out).every((v) => v >= 0 && v <= 1)).toBe(true);
  });
});
