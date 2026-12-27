import { AutoDJ, type AutomixHost, type AutoDJSnapshot } from './engine/autodj';
import { Deck } from './engine/deck';
import type { TransitionPlan } from './engine/transition-scheduler';
import { TenBandEqualizer, useEqualizer } from '../equalizer';

export type { AutomixHost, AutoDJSnapshot, TransitionPlan };
export type { MixWindow } from './engine/autodj';
export { analyzer } from './analysis/analyzer';
export {
  buildMixTransitionView,
  cachedWavePalette,
  DEFAULT_WAVE_PALETTE,
  loadMixWaveform,
  loadWavePalette,
  MIX_BOX_END,
  MIX_BOX_START,
  type MixDeckView,
  type MixTransitionView,
  type WavePalette,
} from './mixOverview';

export { AUTOMIX_BARS } from './choices';

export interface AutomixGraph {
  ctx: AudioContext;
  /** Unity-gain pre-master bus feeding the 10-band equalizer. */
  preMaster: GainNode;
  /** Real-time 10-band parametric equalizer inserted pre-master. */
  eq: TenBandEqualizer;
  /** Real-time FFT analyser tapped post-EQ / pre-master so quiet playback and EQ tweaks stay responsive. */
  analyser: AnalyserNode;
  /** The user's volume and mute. */
  master: GainNode;
  decks: Deck[];
  dj: AutoDJ;
}

/**
 * Routes the player's two <audio> elements through Web Audio, one AutoMix
 * deck each, and builds the mix loop over them. A media element can be
 * routed only once, so this is for the life of the page; from then on the
 * elements stay at volume 1 and the graph carries volume and crossfades.
 */
export function createAutomixGraph(
  audios: HTMLAudioElement[],
  host: (decks: Deck[]) => Omit<AutomixHost, 'ctx'>,
  onUpdate?: (snap: AutoDJSnapshot) => void,
): AutomixGraph {
  const ctx = new AudioContext({ latencyHint: 'playback' });
  void ctx.resume();
  const preMaster = new GainNode(ctx, { gain: 1 });
  const eq = new TenBandEqualizer(ctx);
  const master = new GainNode(ctx, { gain: 1 });
  const analyser = new AnalyserNode(ctx, {
    fftSize: 256,
    smoothingTimeConstant: 0.78,
    minDecibels: -82,
    maxDecibels: -14,
  });
  eq.apply(useEqualizer.getState(), true);
  useEqualizer.subscribe((state) => eq.apply(state, false));

  preMaster.connect(eq.input);
  eq.output.connect(master);
  eq.output.connect(analyser);
  master.connect(ctx.destination);
  const decks = audios.map((audio, n) => new Deck(n === 0 ? 'A' : 'B', ctx, audio, preMaster));
  const dj = new AutoDJ({ ctx, ...host(decks) }, onUpdate);
  return { ctx, preMaster, eq, analyser, master, decks, dj };
}
