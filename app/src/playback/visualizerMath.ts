export const SPECTRUM_BANDS = 32;
export const COMPACT_BANDS = 5;

/**
 * Maps raw linear FFT magnitude bytes (0..255) into log-spaced perceptual bands
 * with gentle high-frequency tilt compensation so vocals and hi-hats remain crisp
 * alongside bass kicks.
 */
export function extractLogSpectrum(
  freqData: ArrayLike<number>,
  sampleRate: number,
  outBands: Float32Array,
): { bass: number; energy: number } {
  const binCount = freqData.length;
  const bandCount = outBands.length;
  if (binCount === 0 || bandCount === 0) return { bass: 0, energy: 0 };

  const nyquist = Math.max(8000, sampleRate * 0.5);
  const hzPerBin = nyquist / binCount;
  const minHz = 45;
  const maxHz = Math.min(13500, nyquist * 0.88);
  const logMin = Math.log(minHz);
  const logSpan = Math.log(maxHz) - logMin;

  let total = 0;
  let bassSum = 0;
  let bassCount = 0;

  for (let i = 0; i < bandCount; i++) {
    const f0 = Math.exp(logMin + (i / bandCount) * logSpan);
    const f1 = Math.exp(logMin + ((i + 1) / bandCount) * logSpan);
    const startBin = Math.max(1, Math.min(binCount - 1, Math.floor(f0 / hzPerBin)));
    const endBin = Math.max(startBin, Math.min(binCount - 1, Math.ceil(f1 / hzPerBin)));

    let peak = 0;
    let avg = 0;
    let n = 0;
    for (let b = startBin; b <= endBin; b++) {
      const v = (freqData[b] ?? 0) / 255;
      if (v > peak) peak = v;
      avg += v;
      n++;
    }
    const raw = n > 0 ? peak * 0.65 + (avg / n) * 0.35 : 0;
    const tilt = 0.88 + (i / Math.max(1, bandCount - 1)) * 0.38;
    const shaped = Math.min(1, Math.pow(Math.max(0, raw * tilt), 1.15));
    outBands[i] = shaped;
    total += shaped;
    if (i < 5) {
      bassSum += shaped;
      bassCount++;
    }
  }

  return {
    bass: bassCount > 0 ? bassSum / bassCount : 0,
    energy: total / bandCount,
  };
}

/** Smoothly synthesizes calm organic motion ONLY when Web Audio is bypassed (Connect remote or Exclusive DAC). */
export function fillFallbackTargets(nowSec: number, out: Float32Array): { bass: number; energy: number } {
  let sum = 0;
  for (let i = 0; i < out.length; i++) {
    const norm = i / Math.max(1, out.length - 1);
    const arch = Math.sin(norm * Math.PI) * 0.65 + 0.35;
    const wave =
      0.34 +
      0.22 * Math.sin(nowSec * 3.1 + i * 0.42) +
      0.16 * Math.sin(nowSec * 5.7 - i * 0.27) +
      0.1 * Math.cos(nowSec * 1.9 + i * 0.15);
    const v = Math.max(0.06, Math.min(0.82, wave * arch));
    out[i] = v;
    sum += v;
  }
  const b = (out[0]! + out[1]! + out[2]!) / 3;
  return { bass: b, energy: sum / out.length };
}
