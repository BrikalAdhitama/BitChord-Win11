import { create } from 'zustand';

export const EQ_BANDS = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000] as const;
export const EQ_LABELS = ['32', '64', '125', '250', '500', '1K', '2K', '4K', '8K', '16K'] as const;
export const EQ_MIN_DB = -12;
export const EQ_MAX_DB = 12;

export interface EqPreset {
  id: string;
  label: string;
  preampDb: number;
  gains: readonly [number, number, number, number, number, number, number, number, number, number];
}

export const EQ_PRESETS: readonly EqPreset[] = [
  { id: 'flat', label: 'Flat', preampDb: 0, gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { id: 'bass-boost', label: 'Bass Boost', preampDb: -1.5, gains: [5.5, 4.5, 3, 1.5, 0, 0, 0, 0.5, 1, 1] },
  { id: 'vocal', label: 'Vocal', preampDb: -1, gains: [-2, -1.5, -0.5, 1.5, 3.5, 4, 3, 1.5, 0.5, 0] },
  { id: 'studio', label: 'Studio', preampDb: -0.5, gains: [1, 1.5, 0.5, -0.5, 0, 0.5, 1.5, 2, 1.5, 1] },
  { id: 'late-night', label: 'Late Night', preampDb: -1, gains: [3, 2, 1, 0, -1, 0, 1, 2, 2.5, 2] },
  { id: 'electronic', label: 'Electronic', preampDb: -1.5, gains: [4.5, 3.5, 1.5, 0, -1.5, 0.5, 2, 3, 3.5, 2.5] },
  { id: 'acoustic', label: 'Acoustic', preampDb: -0.5, gains: [2, 1.5, 1, 1.5, 0.5, 0.5, 1.5, 2, 1.5, 1] },
  { id: 'rock', label: 'Rock', preampDb: -1, gains: [3.5, 2.5, 1, -1, -1.5, 0.5, 2.5, 3.5, 3, 2] },
];

export interface EqualizerSnapshot {
  enabled: boolean;
  preampDb: number;
  gains: number[];
  preset: string;
}

interface EqualizerStore extends EqualizerSnapshot {
  setEnabled: (on: boolean) => void;
  setPreamp: (db: number) => void;
  setBand: (index: number, db: number) => void;
  applyPreset: (id: string) => void;
  reset: () => void;
}

const STORAGE_KEY = 'bitchord:eq-v1';

export function clampEqDb(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(Math.max(EQ_MIN_DB, Math.min(EQ_MAX_DB, value)) * 2) / 2;
}

function readSavedEq(): EqualizerSnapshot {
  try {
    if (typeof localStorage === 'undefined') {
      return { enabled: false, preampDb: 0, gains: new Array(10).fill(0), preset: 'flat' };
    }
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { enabled: false, preampDb: 0, gains: new Array(10).fill(0), preset: 'flat' };
    const parsed = JSON.parse(raw) as Partial<EqualizerSnapshot>;
    const gains =
      Array.isArray(parsed.gains) && parsed.gains.length === EQ_BANDS.length
        ? parsed.gains.map((v) => clampEqDb(Number(v)))
        : new Array(10).fill(0);
    return {
      enabled: Boolean(parsed.enabled),
      preampDb: clampEqDb(Number(parsed.preampDb ?? 0)),
      gains,
      preset: typeof parsed.preset === 'string' && parsed.preset ? parsed.preset : 'custom',
    };
  } catch {
    return { enabled: false, preampDb: 0, gains: new Array(10).fill(0), preset: 'flat' };
  }
}

function saveEq(state: EqualizerSnapshot): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        enabled: state.enabled,
        preampDb: state.preampDb,
        gains: state.gains,
        preset: state.preset,
      }),
    );
  } catch {
    // Ignore storage quota issues.
  }
}

export const useEqualizer = create<EqualizerStore>()((set, get) => ({
  ...readSavedEq(),
  setEnabled: (enabled) => {
    set({ enabled });
    saveEq(get());
  },
  setPreamp: (db) => {
    set({ preampDb: clampEqDb(db), preset: 'custom' });
    saveEq(get());
  },
  setBand: (index, db) => {
    if (index < 0 || index >= EQ_BANDS.length) return;
    const next = [...get().gains];
    next[index] = clampEqDb(db);
    set({ gains: next, preset: 'custom', enabled: true });
    saveEq(get());
  },
  applyPreset: (id) => {
    const found = EQ_PRESETS.find((p) => p.id === id);
    if (!found) return;
    set({
      preset: found.id,
      preampDb: found.preampDb,
      gains: [...found.gains],
      enabled: found.id === 'flat' ? get().enabled : true,
    });
    saveEq(get());
  },
  reset: () => {
    set({ preset: 'flat', preampDb: 0, gains: new Array(10).fill(0) });
    saveEq(get());
  },
}));

/**
 * Computes a smooth combined frequency response curve in dB across log-spaced
 * frequencies from 24 Hz to 19 kHz for the live SVG equalizer graph.
 */
export function computeEqCurve(
  gains: readonly number[],
  preampDb: number,
  enabled: boolean,
  points = 64,
): number[] {
  if (!enabled) return new Array<number>(points).fill(0);
  const minLog = Math.log2(24);
  const maxLog = Math.log2(19000);
  const bandLogs = EQ_BANDS.map((f) => Math.log2(f));
  const out = new Array<number>(points);

  for (let i = 0; i < points; i++) {
    const logF = minLog + (i / Math.max(1, points - 1)) * (maxLog - minLog);
    let db = preampDb * 0.5;
    for (let b = 0; b < EQ_BANDS.length; b++) {
      const g = gains[b] ?? 0;
      if (Math.abs(g) < 1e-4) continue;
      const dist = logF - bandLogs[b]!;
      // Low shelf (32 Hz) holds below 32 Hz; high shelf (16 kHz) holds above 16 kHz; peaking uses Gaussian-like bell.
      if (b === 0 && dist < 0) {
        db += g;
      } else if (b === EQ_BANDS.length - 1 && dist > 0) {
        db += g;
      } else {
        const sigma = 0.68;
        db += g * Math.exp(-(dist * dist) / (2 * sigma * sigma));
      }
    }
    out[i] = Math.max(EQ_MIN_DB - 2, Math.min(EQ_MAX_DB + 2, db));
  }
  return out;
}

/**
 * Click-free 10-band Web Audio equalizer (Preamp -> 32Hz lowshelf -> 8 peaking -> 16kHz highshelf).
 * Sits in the shared pre-master bus so Automix, Crossfade, Karaoke, and the Visualizer all stay in sync.
 */
export class TenBandEqualizer {
  readonly input: GainNode;
  readonly output: GainNode;
  private readonly filters: BiquadFilterNode[];

  constructor(private readonly ctx: AudioContext) {
    this.input = new GainNode(ctx, { gain: 1 });
    this.output = new GainNode(ctx, { gain: 1 });
    this.filters = EQ_BANDS.map((freq, idx) => {
      const type: BiquadFilterType = idx === 0 ? 'lowshelf' : idx === EQ_BANDS.length - 1 ? 'highshelf' : 'peaking';
      return new BiquadFilterNode(ctx, {
        type,
        frequency: freq,
        Q: type === 'peaking' ? 1.41 : 0.71,
        gain: 0,
      });
    });

    let cursor: AudioNode = this.input;
    for (const filter of this.filters) {
      cursor.connect(filter);
      cursor = filter;
    }
    cursor.connect(this.output);
  }

  apply(state: Pick<EqualizerSnapshot, 'enabled' | 'preampDb' | 'gains'>, immediate = false): void {
    const now = this.ctx.currentTime;
    const preampLinear = state.enabled ? Math.pow(10, clampEqDb(state.preampDb) / 20) : 1;
    if (immediate) {
      this.input.gain.setValueAtTime(preampLinear, now);
    } else {
      this.input.gain.setTargetAtTime(preampLinear, now, 0.02);
    }
    for (let i = 0; i < this.filters.length; i++) {
      const targetDb = state.enabled ? clampEqDb(state.gains[i] ?? 0) : 0;
      const param = this.filters[i]!.gain;
      if (immediate) param.setValueAtTime(targetDb, now);
      else param.setTargetAtTime(targetDb, now, 0.02);
    }
  }
}
