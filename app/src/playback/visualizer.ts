import { ensureVisualizerAnalyser, getVisualizerAnalyser, usePlayer } from '@/state/player';
import { useUi } from '@/state/ui';
import { COMPACT_BANDS, extractLogSpectrum, fillFallbackTargets, SPECTRUM_BANDS } from './visualizerMath';

export { COMPACT_BANDS, extractLogSpectrum, SPECTRUM_BANDS };

export interface VisualizerFrame {
  /** 32 log-spaced perceptual spectrum bands, normalized 0..1. */
  bands: Float32Array;
  /** 5 musical summary bands for the compact top LCD pill, normalized 0..1. */
  compact: Float32Array;
  /** Smoothed low-frequency kick/bass energy, 0..1. */
  bass: number;
  /** Overall smoothed track energy, 0..1. */
  energy: number;
  /** True while actively playing or gently decaying toward rest. */
  active: boolean;
}

type Listener = (frame: VisualizerFrame) => void;

const listeners = new Set<Listener>();
const bands = new Float32Array(SPECTRUM_BANDS);
const compact = new Float32Array(COMPACT_BANDS);
const targets = new Float32Array(SPECTRUM_BANDS);
let rawFreq: Uint8Array<ArrayBuffer> | null = null;
let bass = 0;
let energy = 0;
let rafId = 0;
let ensuringAnalyser = false;
let analyserBypassed = false;
let lastEnsureTrack: string | null = null;
let initializedSubs = false;

function shouldRun(): boolean {
  if (listeners.size === 0) return false;
  if (useUi.getState().visualizer === 'off') return false;
  if (typeof document !== 'undefined' && document.hidden) return false;
  return true;
}

function isAudioPlaying(): boolean {
  const { status, muted, nowPlaying } = usePlayer.getState();
  return Boolean(nowPlaying && status === 'playing' && !muted);
}

function requestAnalyserIfNeeded() {
  if (ensuringAnalyser) return;
  if (!isAudioPlaying()) return;
  if (getVisualizerAnalyser()) {
    analyserBypassed = false;
    return;
  }
  const trackId = usePlayer.getState().nowPlaying?.videoId ?? null;
  if (trackId && trackId === lastEnsureTrack) return;
  lastEnsureTrack = trackId;
  ensuringAnalyser = true;
  void ensureVisualizerAnalyser()
    .then((node) => {
      analyserBypassed = node === null;
    })
    .catch(() => {
      analyserBypassed = true;
    })
    .finally(() => {
      ensuringAnalyser = false;
    });
}

function emit(active: boolean) {
  const frame: VisualizerFrame = { bands, compact, bass, energy, active };
  for (const fn of listeners) fn(frame);
}

function step(nowMs: number) {
  rafId = 0;
  if (!shouldRun()) return;

  const playing = isAudioPlaying();
  let targetBass = 0;
  let targetEnergy = 0;

  if (playing) {
    const analyser = getVisualizerAnalyser();
    if (analyser) {
      if (!rawFreq || rawFreq.length !== analyser.frequencyBinCount) {
        rawFreq = new Uint8Array(analyser.frequencyBinCount);
      }
      analyser.getByteFrequencyData(rawFreq);
      const res = extractLogSpectrum(rawFreq, analyser.context.sampleRate || 48000, targets);
      targetBass = res.bass;
      targetEnergy = res.energy;
    } else {
      requestAnalyserIfNeeded();
      const playerState = usePlayer.getState();
      const bypassed = analyserBypassed || Boolean(playerState.exclusiveState?.active);
      if (bypassed) {
        const res = fillFallbackTargets(nowMs * 0.001, targets);
        targetBass = res.bass;
        targetEnergy = res.energy;
      } else {
        targets.fill(0);
      }
    }
  } else {
    targets.fill(0);
  }

  let maxLevel = 0;
  for (let i = 0; i < SPECTRUM_BANDS; i++) {
    const t = targets[i]!;
    const cur = bands[i]!;
    const coeff = t > cur ? 0.52 : 0.16;
    const next = cur + (t - cur) * coeff;
    bands[i] = next < 0.004 ? 0 : next;
    if (bands[i]! > maxLevel) maxLevel = bands[i]!;
  }

  // Group the 32 bands into 5 balanced musical columns for the compact top LCD pill.
  const ranges: [number, number][] = [
    [0, 5],
    [5, 11],
    [11, 18],
    [18, 25],
    [25, 32],
  ];
  for (let c = 0; c < COMPACT_BANDS; c++) {
    const [a, b] = ranges[c]!;
    let sum = 0;
    let peak = 0;
    for (let i = a; i < b; i++) {
      const v = bands[i]!;
      sum += v;
      if (v > peak) peak = v;
    }
    const mean = sum / (b - a);
    compact[c] = peak * 0.55 + mean * 0.45;
  }

  bass = bass + (targetBass - bass) * (targetBass > bass ? 0.44 : 0.14);
  energy = energy + (targetEnergy - energy) * (targetEnergy > energy ? 0.4 : 0.14);
  if (bass < 0.004) bass = 0;
  if (energy < 0.004) energy = 0;

  const active = playing || maxLevel > 0.006;
  emit(active);

  if (active) {
    rafId = requestAnimationFrame(step);
  }
}

function kick() {
  if (!shouldRun()) {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    bands.fill(0);
    compact.fill(0);
    bass = 0;
    energy = 0;
    emit(false);
    return;
  }
  if (!rafId && (isAudioPlaying() || energy > 0.004 || bass > 0.004)) {
    rafId = requestAnimationFrame(step);
  }
}

function ensureGlobalSubscriptions() {
  if (initializedSubs) return;
  initializedSubs = true;

  usePlayer.subscribe((state, prev) => {
    if (state.nowPlaying?.videoId !== prev.nowPlaying?.videoId) {
      lastEnsureTrack = null;
      analyserBypassed = false;
    }
    if (state.status !== prev.status || state.muted !== prev.muted || state.nowPlaying?.videoId !== prev.nowPlaying?.videoId) {
      if (state.status === 'playing' && !state.muted && listeners.size > 0 && useUi.getState().visualizer !== 'off') {
        requestAnalyserIfNeeded();
      }
      kick();
    }
  });

  useUi.subscribe((state, prev) => {
    if (state.visualizer !== prev.visualizer) {
      if (state.visualizer !== 'off') requestAnalyserIfNeeded();
      kick();
    }
  });

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', kick);
  }
}

/**
 * Subscribes a visualizer surface to the single shared 60fps real-time FFT loop.
 * Automatically idles at 0% CPU whenever paused, hidden, or turned off.
 */
export function subscribeVisualizer(listener: Listener): () => void {
  ensureGlobalSubscriptions();
  listeners.add(listener);
  listener({ bands, compact, bass, energy, active: isAudioPlaying() });
  if (isAudioPlaying() && useUi.getState().visualizer !== 'off') {
    requestAnalyserIfNeeded();
  }
  kick();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  };
}
