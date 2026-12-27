import { describe, expect, it } from 'vitest';
import { clampEqDb, computeEqCurve, EQ_BANDS, EQ_PRESETS, useEqualizer } from './equalizer';

describe('10-band equalizer', () => {
  it('clamps dB values cleanly to [-12, +12] in 0.5 dB steps', () => {
    expect(clampEqDb(20)).toBe(12);
    expect(clampEqDb(-25)).toBe(-12);
    expect(clampEqDb(3.3)).toBe(3.5);
    expect(clampEqDb(Number.NaN)).toBe(0);
  });

  it('applies presets, switches to custom on manual edit, and resets to flat', () => {
    useEqualizer.getState().reset();
    useEqualizer.getState().applyPreset('bass-boost');
    expect(useEqualizer.getState().enabled).toBe(true);
    expect(useEqualizer.getState().preset).toBe('bass-boost');
    expect(useEqualizer.getState().gains[0]).toBe(5.5);

    useEqualizer.getState().setBand(4, 2.5);
    expect(useEqualizer.getState().preset).toBe('custom');
    expect(useEqualizer.getState().gains[4]).toBe(2.5);

    useEqualizer.getState().reset();
    expect(useEqualizer.getState().preset).toBe('flat');
    expect(useEqualizer.getState().gains).toEqual(new Array(EQ_BANDS.length).fill(0));
  });

  it('computes flat zero curve when bypassed and boosted low-end curve for Bass Boost', () => {
    const bass = EQ_PRESETS.find((p) => p.id === 'bass-boost')!;
    const bypassed = computeEqCurve(bass.gains, bass.preampDb, false, 32);
    expect(bypassed.every((v) => v === 0)).toBe(true);

    const active = computeEqCurve(bass.gains, bass.preampDb, true, 32);
    expect(active[0]!).toBeGreaterThan(3);
    expect(active[0]!).toBeGreaterThan(active[16]!);
  });
});
