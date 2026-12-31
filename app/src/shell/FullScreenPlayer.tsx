import { ChevronDown, Infinity as InfinityIcon, Maximize, Minimize, SlidersHorizontal, Users, Volume1, Volume2, VolumeX } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { useLocation, useNavigate } from 'react-router';
import {
  BackwardIcon,
  ForwardIcon,
  LyricsActiveIcon,
  LyricsIcon,
  PlayPauseIcon,
  RepeatIcon,
  RepeatOneIcon,
  ShuffleIcon,
  UpNextIcon,
} from '@/components/icons/Transport';
import { ExplicitBadge } from '@/components/music/ExplicitBadge';
import { PillLoader } from '@/components/PillLoader';
import { FavoriteButton } from '@/components/music/FavoriteButton';
import { TrackMenu } from '@/components/music/TrackMenu';
import { albumHref } from '@/components/music/links';
import { MotionArtwork } from '@/components/music/MotionArtwork';
import { VideoSurface } from '@/components/music/VideoSurface';
import { useConnect } from '@/connect/session';
import { useTrackMotion } from '@/data/apple/motionArt';
import { useYtAuth } from '@/extension/useYtAuth';
import { highestArtwork, sizedArtwork } from '@/lib/artwork';
import { useParty } from '@/party/useParty';
import { useDownloads } from '@/playback/downloadedStore';
import { usePlayer } from '@/state/player';
import { useUi, type FullScreenPanel } from '@/state/ui';
import { desktop } from '@/desktop';
import { useHasVideo } from '@/state/video';
import { useLyrics } from '@/lyrics/useLyrics';
import { Credits, PageLink, pageLink } from './Lcd';
import { FullScreenAmbientHalo, FullScreenSpectrum } from './AudioVisualizer';
import { LyricsPanel, preloadLyricFont } from './LyricsPanel';
import { MeshBackdrop } from './MeshBackdrop';
import { MixingLabel } from './MixingLabel';
import { albumPageFor } from './nowPlayingLinks';
import { UpNext } from './UpNext';
import { MixWindowHighlight, NerdStats } from './NerdStats';
import { QualityBadge } from './QualityBadge';
import { useScrubber } from './useScrubber';
import { VersionLoadingSheen, useVersionSwitching } from './VersionSheen';
import { VideoQuality } from './VideoQuality';
import { VOLUME_LEAVE_GRACE_MS, VolumeControl } from './VolumeControl';
import { nextVolumeFromWheel } from './wheelVolume';

const isWinChrome = desktop?.platform === 'win32' || desktop?.platform === 'linux';

/**
 * Full screen, backed by the OS window when running in the desktop app (so it
 * remembers and restores the exact windowed bounds) and by the browser
 * otherwise. Returns the current state and a toggle.
 */
function useWindowFullScreen(open: boolean): { maximized: boolean; fullscreen: boolean; toggle: () => void } {
  const [maximized, setMaximized] = useState(false);
  const [fullscreen, setFullscreen] = useState(() =>
    desktop?.window ? false : document.fullscreenElement !== null,
  );
  const entered = useRef(false);
  useEffect(() => {
    if (!desktop?.window) return;
    let cancelled = false;
    void desktop.window.state().then((s) => {
      if (cancelled) return;
      setMaximized(s.maximized);
      setFullscreen(s.fullscreen);
    });
    const off = desktop.window.onStateChange?.((s) => {
      setMaximized(s.maximized);
      setFullscreen(s.fullscreen);
    });
    return () => {
      cancelled = true;
      off?.();
    };
  }, []);
  useEffect(() => {
    if (desktop?.window) return;
    const onChange = () => setFullscreen(document.fullscreenElement !== null);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);
  const toggle = useCallback(() => {
    if (desktop?.window) {
      if (!fullscreen) entered.current = true;
      void desktop.window.setFullScreen(!fullscreen);
    } else if (fullscreen) {
      void document.exitFullscreen();
    } else {
      void document.documentElement.requestFullscreen().then(() => (entered.current = true), () => undefined);
    }
  }, [fullscreen]);
  // Exit OS full screen when the now-playing view closes or unmounts.
  useEffect(() => {
    if (open) return;
    if (desktop?.window && entered.current) void desktop.window.setFullScreen(false);
    else if (!desktop?.window && document.fullscreenElement) void document.exitFullscreen();
  }, [open]);
  useEffect(() => {
    return () => {
      if (desktop?.window && entered.current) void desktop.window.setFullScreen(false);
      else if (!desktop?.window && document.fullscreenElement) void document.exitFullscreen();
    };
  }, []);
  // Escape reverts to the windowed position in the desktop app.
  useEffect(() => {
    if (!desktop?.window) return;
    const win = desktop.window;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !entered.current) return;
      void win.setFullScreen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return { maximized, fullscreen, toggle };
}

/** The seek line under the track's names: thicker on hover, with the times beneath its ends. */
function Scrubber({ paused = false, compact = false }: { paused?: boolean; compact?: boolean }) {
  const { bar, elapsed, remaining, mixLabel, qualityLabel, dragging, handlers } = useScrubber(paused);
  const { sheenVisible } = useVersionSwitching();
  return (
    <div className={`group/scrub ${compact ? 'mt-2' : ''}`} data-scrubber data-no-drag data-dragging={dragging || undefined}>
      {/* A taller hit area than the line it carries. */}
      <div className="group/hit flex h-4 cursor-pointer touch-none items-center" {...handlers}>
        <div
          className={`relative flex-1 overflow-hidden rounded-pill bg-quaternary transition-[height] duration-120 ease-in ${
            compact
              ? 'h-1.5 group-hover/hit:h-2 group-data-dragging/scrub:h-2'
              : 'h-1.5 group-hover/hit:h-2.5 group-data-dragging/scrub:h-2.5'
          }`}
          aria-hidden="true"
        >
          <MixWindowHighlight />
          <div
            className={`size-full transition-opacity duration-[450ms] ease-[cubic-bezier(0.4,0,0.2,1)] ${
              sheenVisible ? 'opacity-0' : 'opacity-100'
            }`}
          >
            <div
              ref={bar}
              className="relative size-full origin-left [transform:scaleX(0)] bg-[#ffffffc8] transition-[background-color] duration-120 ease-in group-hover/hit:bg-white group-data-dragging/scrub:bg-white"
            />
          </div>
          <VersionLoadingSheen visible={sheenVisible} />
        </div>
      </div>
      <div className="relative mt-0.5 flex justify-between type-[500_11px/14px] tabular-nums text-[#ffffff8c]">
        <span ref={elapsed} />
        {!compact && (
          <>
            <span
              ref={qualityLabel}
              className="pointer-events-none absolute inset-x-0 flex justify-center will-change-[opacity,transform] [&[data-hidden]_button]:pointer-events-none"
            >
              <QualityBadge preserveDuringMix />
            </span>
            <MixingLabel labelRef={mixLabel} className="absolute inset-x-0 flex justify-center text-secondary" />
          </>
        )}
        <span ref={remaining} />
      </div>
    </div>
  );
}

const transportButton =
  'grid place-items-center rounded-full transition-[background-color,scale,opacity] duration-100 ease-in enabled:hover:bg-[#ffffff1a] enabled:active:scale-90 disabled:opacity-35';
// Shuffle and repeat, when on: full white on the mesh, where red would clash.
const toggle = `${transportButton} size-9 text-[#ffffff99] aria-pressed:bg-[#ffffff24] aria-pressed:text-white`;
const skip = `${transportButton} size-12 text-white`;

/** Shuffle, previous, play/pause, next, repeat. Supports compact artwork-overlay mode. */
function Transport({ compact = false, glassy = false }: { compact?: boolean; glassy?: boolean }) {
  const hasTrack = usePlayer((s) => s.nowPlaying !== null);
  const playing = usePlayer((s) => s.status === 'playing');
  const statusLoading = usePlayer((s) => s.status === 'loading' || s.status === 'buffering');
  const { switching } = useVersionSwitching();
  const loading = statusLoading || switching;
  const hasNext = usePlayer((s) => s.index + 1 < s.queue.length || s.repeat !== 'off' || (s.autoplay && s.index >= 0));
  const shuffle = usePlayer((s) => s.shuffle);
  const repeat = usePlayer((s) => s.repeat);
  const prevPulse = usePlayer((s) => s.prevPulse);
  const nextPulse = usePlayer((s) => s.nextPulse);
  const [shufflePulse, setShufflePulse] = useState(0);
  const [repeatPulse, setRepeatPulse] = useState(0);
  const { togglePlay, next, previous, toggleShuffle, cycleRepeat } = usePlayer.getState();

  const toggleClass = (pressed: boolean) =>
    glassy
      ? pressed
        ? 'liquid-glass relative grid size-9 place-items-center rounded-full bg-white/22 text-white transition-[background-color,scale,opacity] duration-150 enabled:hover:bg-white/28 enabled:active:scale-90'
        : 'grid size-9 place-items-center rounded-full text-[#ffffffa6] transition-[background-color,color,scale,opacity] duration-150 enabled:hover:bg-white/14 enabled:hover:text-white enabled:active:scale-90'
      : toggle;
  const skipClass = (sizeClass: string) =>
    glassy
      ? `grid ${sizeClass} place-items-center rounded-full text-white transition-[background-color,scale,opacity] duration-150 enabled:hover:bg-white/14 enabled:active:scale-90 disabled:opacity-35`
      : `${transportButton} ${sizeClass} text-white`;
  const playClass = (sizeClass: string) =>
    glassy
      ? `liquid-glass relative grid ${sizeClass} place-items-center rounded-full text-white transition-[background-color,scale,opacity] duration-150 enabled:hover:bg-white/20 enabled:active:scale-90 disabled:opacity-35`
      : `${transportButton} ${sizeClass} text-white`;

  if (compact) {
    return (
      <div className="mt-1 flex items-center justify-center gap-3.5">
        <button
          className={toggleClass(shuffle)}
          aria-label="Shuffle"
          aria-pressed={shuffle}
          onClick={() => (setShufflePulse((n) => n + 1), toggleShuffle())}
        >
          <ShuffleIcon size={22} pulse={shufflePulse} />
        </button>
        <button className={skipClass('size-10')} disabled={!hasTrack} aria-label="Previous" onClick={previous}>
          <BackwardIcon size={30} pulse={prevPulse} />
        </button>
        <button
          className={playClass('size-12')}
          disabled={!hasTrack}
          aria-label={loading ? 'Loading' : playing ? 'Pause' : 'Play'}
          onClick={togglePlay}
        >
          {loading ? <PillLoader size={24} /> : <PlayPauseIcon playing={playing} size={38} />}
        </button>
        <button className={skipClass('size-10')} disabled={!hasTrack || !hasNext} aria-label="Next" onClick={next}>
          <ForwardIcon size={30} pulse={nextPulse} />
        </button>
        <button
          className={toggleClass(repeat !== 'off')}
          aria-label={repeat === 'one' ? 'Repeat one' : repeat === 'all' ? 'Repeat all' : 'Repeat'}
          aria-pressed={repeat !== 'off'}
          onClick={() => (setRepeatPulse((n) => n + 1), cycleRepeat())}
        >
          {repeat === 'one' ? <RepeatOneIcon size={22} pulse={repeatPulse} /> : <RepeatIcon size={22} pulse={repeatPulse} />}
        </button>
      </div>
    );
  }

  return (
    <div className="flex h-14 w-full items-center justify-between">
      <button
        className={toggleClass(shuffle)}
        aria-label="Shuffle"
        aria-pressed={shuffle}
        onClick={() => (setShufflePulse((n) => n + 1), toggleShuffle())}
      >
        <ShuffleIcon size={28} pulse={shufflePulse} />
      </button>
      <button
        className={glassy ? skipClass('size-12') : skip}
        disabled={!hasTrack}
        aria-label="Previous"
        onClick={previous}
      >
        <BackwardIcon size={40} pulse={prevPulse} />
      </button>
      <button
        className={playClass('size-15')}
        disabled={!hasTrack}
        aria-label={loading ? 'Loading' : playing ? 'Pause' : 'Play'}
        onClick={togglePlay}
      >
        {loading ? <PillLoader size={30} /> : <PlayPauseIcon playing={playing} size={50} />}
      </button>
      <button
        className={glassy ? skipClass('size-12') : skip}
        disabled={!hasTrack || !hasNext}
        aria-label="Next"
        onClick={next}
      >
        <ForwardIcon size={40} pulse={nextPulse} />
      </button>
      <button
        className={toggleClass(repeat !== 'off')}
        aria-label={repeat === 'one' ? 'Repeat one' : repeat === 'all' ? 'Repeat all' : 'Repeat'}
        aria-pressed={repeat !== 'off'}
        onClick={() => (setRepeatPulse((n) => n + 1), cycleRepeat())}
      >
        {repeat === 'one' ? <RepeatOneIcon size={28} pulse={repeatPulse} /> : <RepeatIcon size={28} pulse={repeatPulse} />}
      </button>
    </div>
  );
}

/** Inline horizontal volume slider shown inside the right Playback Controls panel. */
function FullScreenVolumeBar({ glassy = false }: { glassy?: boolean }) {
  const volume = usePlayer((s) => s.volume);
  const muted = usePlayer((s) => s.muted);
  const setVolume = usePlayer((s) => s.setVolume);
  const toggleMute = usePlayer((s) => s.toggleMute);
  const level = muted ? 0 : volume;
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      const state = usePlayer.getState();
      const next = nextVolumeFromWheel(state.volume, e.deltaY);
      if (next === state.volume) return;
      e.preventDefault();
      state.setVolume(next);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  return (
    <div
      ref={wrapRef}
      data-no-drag
      className={
        glassy
          ? 'liquid-glass relative mx-auto mt-4 flex h-10 w-[min(100%,340px)] items-center gap-2.5 rounded-pill px-3 text-[#ffffffb3]'
          : 'mx-auto mt-4 flex w-[min(100%,340px)] items-center gap-2.5 text-[#ffffff80]'
      }
    >
      <button
        className="relative z-1 grid size-7 place-items-center rounded-full transition-colors hover:bg-white/12 hover:text-white"
        aria-label={muted ? 'Unmute' : 'Mute'}
        aria-pressed={muted}
        onClick={toggleMute}
      >
        {level === 0 ? <VolumeX size={17} /> : <Volume1 size={17} />}
      </button>
      <input
        type="range"
        min={0}
        max={1}
        step={0.01}
        value={level}
        aria-label="Volume"
        style={{ '--fill': `${level * 100}%` } as CSSProperties}
        onChange={(e) => setVolume(Number(e.currentTarget.value))}
        className="relative z-1 h-4 flex-1 cursor-pointer appearance-none border-0 bg-transparent p-0 outline-none [&::-moz-range-thumb]:size-3 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-white [&::-moz-range-track]:h-1.5 [&::-moz-range-track]:rounded-full [&::-moz-range-track]:bg-[linear-gradient(to_right,#ffffffd9_var(--fill),#ffffff2e_var(--fill))] [&::-webkit-slider-runnable-track]:h-1.5 [&::-webkit-slider-runnable-track]:rounded-full [&::-webkit-slider-runnable-track]:bg-[linear-gradient(to_right,#ffffffd9_var(--fill),#ffffff2e_var(--fill))] [&::-webkit-slider-thumb]:-mt-[3px] [&::-webkit-slider-thumb]:size-3 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow-[0_1px_3px_#0006]"
      />
      <Volume2 size={17} className="relative z-1 shrink-0" aria-hidden="true" />
    </div>
  );
}

/** Signature bottom dock under the album cover: Lyrics · [Controls|Listen Together] · Up Next. */
function BottomDock({
  panel,
  onSelectPanel,
  glassy = false,
}: {
  panel: FullScreenPanel;
  onSelectPanel: (target: 'lyrics' | 'queue' | 'main') => void;
  glassy?: boolean;
}) {
  const navigate = useNavigate();
  const setFullScreen = useUi((s) => s.setFullScreen);
  const yt = useYtAuth();
  const partyCode = useParty((s) => Boolean(s.code));
  const partyMembers = useParty((s) => s.members);
  const connectSnap = useConnect((s) => s.snapshot);
  const connectRemote = useConnect((s) => s.remote);
  const shuffle = usePlayer((s) => s.shuffle);
  const repeat = usePlayer((s) => s.repeat);
  const autoplay = usePlayer((s) => s.autoplay);
  const { toggleShuffle, cycleRepeat, setAutoplay } = usePlayer.getState();

  const isLyrics = panel === 'lyrics';
  const isQueue = panel === 'queue';
  const isMain = panel === null;

  const hostFirst = partyMembers.find((m) => m.isHost)?.displayName?.trim().split(/\s+/)[0];
  const remoteDevice = connectRemote ? connectSnap?.devices.find((d) => d.id === connectRemote)?.name : null;
  const accountFirst = yt.state === 'ready' ? yt.auth.active?.name?.trim().split(/\s+/)[0] : null;
  const deviceLabel = partyCode
    ? hostFirst
      ? `${hostFirst}’s Jam`
      : 'Listening together'
    : remoteDevice
      ? `Playing on ${remoteDevice}`
      : accountFirst
        ? `${accountFirst}’s PC`
        : 'BitChord Desktop';

  const circleBtn = glassy
    ? 'liquid-glass relative grid size-[38px] place-items-center rounded-full text-[#ffffffd9] transition-[background-color,color,scale] duration-150 hover:bg-white/18 hover:text-white active:scale-92 aria-pressed:bg-white/22 aria-pressed:text-white'
    : 'grid size-[38px] place-items-center rounded-full text-[#ffffffbf] transition-[background-color,color,scale] duration-150 hover:bg-[#ffffff1c] hover:text-white active:scale-92 aria-pressed:bg-[#ffffff33] aria-pressed:text-white aria-pressed:shadow-[inset_0_0_0_0.5px_#ffffff29]';
  const capsuleClass = glassy
    ? 'liquid-glass relative flex h-[42px] items-center overflow-hidden rounded-pill transition-all duration-200'
    : 'flex h-[42px] items-center overflow-hidden rounded-pill bg-[#ffffff1f] shadow-[inset_0_0_0_0.5px_#ffffff17] transition-all duration-200';
  const segDivider = glassy ? 'h-5 w-px bg-white/20' : 'h-full w-px bg-[#ffffff2e]';
  const segBtn = glassy
    ? 'relative z-1 grid h-[42px] w-[62px] place-items-center text-[#ffffffd9] transition-[background-color,color] duration-150 hover:bg-white/16 hover:text-white aria-pressed:bg-white/22 aria-pressed:text-white'
    : 'grid h-[42px] w-[62px] place-items-center text-[#ffffffcc] transition-[background-color,color] duration-150 hover:bg-[#ffffff17] hover:text-white aria-pressed:bg-[#ffffff26] aria-pressed:text-white';

  return (
    <div className="mt-3.5 flex w-full max-w-[360px] flex-col items-center select-none">
      <div className="flex w-full items-center justify-between px-4">
        <button className={circleBtn} aria-label="Lyrics" aria-pressed={isLyrics} onClick={() => onSelectPanel('lyrics')}>
          {isLyrics ? <LyricsActiveIcon size={20} /> : <LyricsIcon size={20} />}
        </button>
        <div className={capsuleClass}>
          {isQueue ? (
            <>
              <button className={segBtn} aria-label="Shuffle" aria-pressed={shuffle} onClick={toggleShuffle}>
                <ShuffleIcon size={22} />
              </button>
              <span className={segDivider} aria-hidden="true" />
              <button
                className={segBtn}
                aria-label={repeat === 'one' ? 'Repeat one' : repeat === 'all' ? 'Repeat all' : 'Repeat'}
                aria-pressed={repeat !== 'off'}
                onClick={cycleRepeat}
              >
                {repeat === 'one' ? <RepeatOneIcon size={22} /> : <RepeatIcon size={22} />}
              </button>
              <span className={segDivider} aria-hidden="true" />
              <button className={segBtn} aria-label="AutoPlay" aria-pressed={autoplay} onClick={() => setAutoplay(!autoplay)}>
                <InfinityIcon size={18} strokeWidth={2.3} />
              </button>
            </>
          ) : (
            <>
              <button
                className={segBtn}
                aria-label="Playback controls"
                title="Playback controls"
                aria-pressed={isMain}
                onClick={() => onSelectPanel('main')}
              >
                <SlidersHorizontal size={18} strokeWidth={2.1} />
              </button>
              <span className={segDivider} aria-hidden="true" />
              <button
                className={segBtn}
                aria-label="Listen Together"
                title="Listen Together"
                aria-pressed={partyCode}
                onClick={() => {
                  setFullScreen(false);
                  navigate('/settings/listen-together');
                }}
              >
                <div className="flex items-center gap-1">
                  <Users size={18} />
                  {partyCode && partyMembers.length > 0 && <span className="type-[700_12px/14px]">{partyMembers.length}</span>}
                </div>
              </button>
            </>
          )}
        </div>
        <button className={circleBtn} aria-label="Up Next" aria-pressed={isQueue} onClick={() => onSelectPanel('queue')}>
          <UpNextIcon size={20} />
        </button>
      </div>
      <button
        className="mt-2 max-w-[240px] truncate px-2 py-0.5 type-[500_11px/14px] text-[#ffffff8c] transition-colors hover:text-white"
        onClick={() => onSelectPanel('main')}
      >
        {deviceLabel}
      </button>
    </div>
  );
}

// Close, browser full screen, the column toggles and the speaker, in the corners.
const chromeButton =
  'grid size-8 place-items-center rounded-full text-secondary transition-[background-color,color] duration-100 ease-in hover:bg-quinary hover:text-primary';
const chrome = `absolute z-1 ${chromeButton}`;
const artworkLayer = 'absolute inset-0 size-full rounded-[inherit] object-cover opacity-0 transition-opacity duration-300 ease-in';

/** How long the pointer can rest before a playing music video hides its controls. */
const IDLE_MS = 3000;

/** Measures the floating player pill so the lightweight backdrop bubble matches its exact stadium-pill corners. */
function getPillClipPath(): string {
  const pill = document.querySelector<HTMLElement>('[data-player-pill]');
  if (!pill) return 'inset(calc(100% - 76px) 20px 20px 20px round 28px)';
  const r = pill.getBoundingClientRect();
  if (r.width === 0 || r.height === 0) return 'inset(calc(100% - 76px) 20px 20px 20px round 28px)';
  const top = Math.max(0, r.top);
  const right = Math.max(0, window.innerWidth - r.right);
  const bottom = Math.max(0, window.innerHeight - r.bottom);
  const left = Math.max(0, r.left);
  return `inset(${top}px ${right}px ${bottom}px ${left}px round ${Math.round(r.height / 2)}px)`;
}

const OPEN_CLIP = 'inset(0px 0px 0px 0px round 0px)';

/** Computes the FLIP transform placing the cover directly over the pill thumbnail. */
function artFlipTransform(slot: HTMLElement | null, isPlaying: boolean): string | null {
  if (!slot) return null;
  const pillArt = document.querySelector<HTMLElement>('[data-pill-artwork]');
  if (!pillArt) return null;
  const from = pillArt.getBoundingClientRect();
  const to = slot.getBoundingClientRect();
  if (from.width === 0 || from.height === 0 || to.width === 0 || to.height === 0) return null;
  const scale = isPlaying ? 1 : 0.92;
  const dx = from.left + from.width / 2 - (to.left + to.width / 2);
  const dy = from.top + from.height / 2 - (to.top + to.height / 2);
  const sx = from.width / (to.width * scale);
  const sy = from.height / (to.height * scale);
  return `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(2)}px, 0) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;
}

const IDENTITY_TRANSFORM = 'translate3d(0px, 0px, 0px) scale(1, 1)';

const cachedEasings = new Map<string, string>();
function readEasing(varName: string, fallback: string): string {
  let value = cachedEasings.get(varName);
  if (value !== undefined) return value;
  value = getComputedStyle(document.documentElement).getPropertyValue(varName).trim() || fallback;
  cachedEasings.set(varName, value);
  return value;
}

function runAnim(
  el: HTMLElement,
  keyframes: Keyframe[],
  options: KeyframeAnimationOptions,
  fallbackEasing = 'cubic-bezier(0.22, 1, 0.36, 1)',
): Animation | null {
  if (typeof el.animate !== 'function') return null;
  try {
    return el.animate(keyframes, options);
  } catch {
    return el.animate(keyframes, { ...options, easing: fallbackEasing });
  }
}

function readMorphState(root: HTMLElement, artFly: HTMLElement | null, fallbackClip: string) {
  const csRoot = getComputedStyle(root);
  const clip =
    csRoot.clipPath && csRoot.clipPath !== 'none' && csRoot.clipPath !== 'inset(0px)' ? csRoot.clipPath : fallbackClip;
  const parsedOpacity = Number.parseFloat(csRoot.opacity);
  const opacity = Number.isFinite(parsedOpacity) ? parsedOpacity : 1;
  const transform = csRoot.transform && csRoot.transform !== 'none' ? csRoot.transform : IDENTITY_TRANSFORM;
  const borderRadius = csRoot.borderRadius && csRoot.borderRadius !== '0px' ? csRoot.borderRadius : '0px';
  const csArt = artFly ? getComputedStyle(artFly).transform : null;
  const art = csArt && csArt !== 'none' ? csArt : IDENTITY_TRANSFORM;
  return { clip, opacity, transform, borderRadius, art };
}

function LyricsPrewarmer() {
  useLyrics();
  useEffect(() => {
    void preloadLyricFont();
  }, []);
  return null;
}

function DeferredMotionArtwork({
  videoId,
  title,
  artist,
  album,
  playing,
}: {
  videoId: string | undefined;
  title: string | undefined;
  artist: string | undefined;
  album: string | undefined;
  playing: boolean;
}) {
  const motion = useTrackMotion(title, artist, album, videoId);
  if (!motion) return null;
  return (
    <MotionArtwork
      key={motion.url}
      motion={motion}
      className="absolute inset-0 size-full rounded-[inherit] object-cover opacity-0 transition-opacity duration-600 ease-in data-ready:opacity-100"
      playing={playing}
    />
  );
}

/**
 * The full-screen player (report ┬º7): the artwork on the left with the
 * track's names, the seek line and the transport under it; the lyrics, the
 * same am-lyrics panel as the side panel's, on the right; all over a mesh
 * gradient of the artwork's colours. With the lyrics closed, the artwork
 * column sits in the middle on its own, as Apple's does.
 *
 * A music video plays as Apple's do: on its own, it fills the window with
 * the names and transport over its foot, fading out while the pointer rests;
 * beside the lyrics or Up Next, it takes the artwork's place at 16:9.
 */
export function FullScreenPlayer() {
  const nowPlaying = usePlayer((s) => s.nowPlaying);
  const sourceTitle = usePlayer((s) => s.queue[s.index]?.source?.title ?? null);
  // The queue's row for what's playing: it carries the album and each artist's channel.
  const track = usePlayer((s) => {
    const entry = s.queue[s.index]?.track;
    return entry && entry.videoId === s.nowPlaying?.videoId ? entry : null;
  });
  const downloadedAlbum = useDownloads((s) =>
    s.meta[nowPlaying?.videoId ?? '']?.track.album?.name ?? undefined,
  );
  const { pathname } = useLocation();
  const openedAt = useRef(pathname);
  const playing = usePlayer((s) => s.status === 'playing' || s.status === 'buffering');
  const fullScreenPhase = useUi((s) => s.fullScreenPhase);
  const fullScreenTheme = useUi((s) => s.fullScreenTheme);
  const modalOpen = useUi((s) => s.modalDepth > 0);
  const panel = useUi((s) => s.fullScreenPanel);
  const setPanel = useUi((s) => s.setFullScreenPanel);
  const volumeRevealToken = useUi((s) => s.volumeRevealToken);
  const setFullScreen = useUi((s) => s.setFullScreen);
  const setFullScreenPhase = useUi((s) => s.setFullScreenPhase);
  const finishCloseFullScreen = useUi((s) => s.finishCloseFullScreen);
  const video = useHasVideo(nowPlaying?.videoId);
  const [idle, setIdle] = useState(false);
  const [volumeOpen, setVolumeOpen] = useState(false);
  const [settled, setSettled] = useState(false);
  const [blurReady, setBlurReady] = useState(false);
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const volumeHideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { maximized: windowMaximized, fullscreen: windowFullScreen, toggle: toggleWindowFullScreen } = useWindowFullScreen(
    fullScreenPhase === 'open',
  );
  const close = useRef<HTMLButtonElement>(null);

  const rootRef = useRef<HTMLDivElement>(null);
  const playerColRef = useRef<HTMLElement>(null);
  const prevPlayerLeftRef = useRef<number | null>(null);
  const settledPlayerLeftRef = useRef<number | null>(null);
  const artSlotRef = useRef<HTMLDivElement>(null);
  const artFlyRef = useRef<HTMLDivElement>(null);
  const animsRef = useRef<Animation[]>([]);
  const hasOpenedRef = useRef(false);
  const playingRef = useRef(playing);
  playingRef.current = playing;

  useLayoutEffect(() => {
    const root = rootRef.current;
    const artFly = artFlyRef.current;
    if (!root) return;

    const cancelAnims = () => {
      for (const a of animsRef.current) a.cancel();
      animsRef.current = [];
    };

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const launchOpen = (fromClip: string, fromArt: string | null, fromOpacity = 1) => {
      hasOpenedRef.current = true;
      cancelAnims();
      root.style.clipPath = '';
      root.style.opacity = '';
      root.style.transform = '';
      root.style.borderRadius = '';
      root.style.transition = '';
      if (artFly) artFly.style.transform = '';
      if (!reducedMotion) {
        root.style.willChange = 'clip-path, opacity';
        const nextAnims: Animation[] = [];
        const clipAnim = runAnim(root, [{ clipPath: fromClip }, { clipPath: OPEN_CLIP }], {
          duration: 420,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
        });
        if (clipAnim) nextAnims.push(clipAnim);
        if (fromOpacity < 0.99) {
          const opacityAnim = runAnim(root, [{ opacity: fromOpacity }, { opacity: 1 }], {
            duration: 120,
            easing: 'ease-out',
          });
          if (opacityAnim) nextAnims.push(opacityAnim);
        }
        if (artFly && fromArt && fromArt !== IDENTITY_TRANSFORM) {
          artFly.style.willChange = 'transform';
          const artAnim = runAnim(artFly, [{ transform: fromArt }, { transform: IDENTITY_TRANSFORM }], {
            duration: 520,
            easing: readEasing('--spring-hero', 'cubic-bezier(0.22, 1, 0.36, 1)'),
          });
          if (artAnim) nextAnims.push(artAnim);
        }
        animsRef.current = nextAnims;
      }
      root.dataset.fsPhase = 'open';
      setFullScreenPhase('open');
    };

    if (fullScreenPhase === 'opening') {
      if (hasOpenedRef.current) {
        const cur = readMorphState(root, artFly, getPillClipPath());
        launchOpen(cur.clip, cur.art, cur.opacity);
        return;
      }

      const pillClip = getPillClipPath();
      const artFlip = reducedMotion ? null : artFlipTransform(artSlotRef.current, playingRef.current);

      root.dataset.fsPhase = 'entering';
      root.style.willChange = 'clip-path, opacity';
      root.style.clipPath = reducedMotion ? '' : pillClip;
      if (artFly && artFlip) {
        artFly.style.willChange = 'transform';
        artFly.style.transform = artFlip;
      }

      const raf = requestAnimationFrame(() => launchOpen(pillClip, artFlip));
      return () => cancelAnimationFrame(raf);
    }

    if (fullScreenPhase === 'open') {
      root.dataset.fsPhase = 'open';
      const settleTimer = setTimeout(() => {
        root.style.willChange = 'auto';
        if (artFly) artFly.style.willChange = 'auto';
        setSettled(true);
      }, reducedMotion ? 16 : 430);
      const blurTimer = setTimeout(() => {
        setBlurReady(true);
      }, reducedMotion ? 16 : 630);
      return () => {
        clearTimeout(settleTimer);
        clearTimeout(blurTimer);
      };
    }

    if (fullScreenPhase === 'closing') {
      const cur = readMorphState(root, artFly, OPEN_CLIP);
      cancelAnims();
      root.style.clipPath = '';
      root.style.transform = '';
      root.style.borderRadius = '';
      root.style.transition = '';
      if (artFly) artFly.style.transform = '';

      const pillClip = getPillClipPath();
      const artFlip = reducedMotion ? null : artFlipTransform(artSlotRef.current, playingRef.current);

      root.dataset.fsPhase = 'closing';
      if (!reducedMotion) {
        root.style.willChange = 'clip-path, transform, border-radius, opacity';
        const nextAnims: Animation[] = [];
        const clipAnim = runAnim(
          root,
          [
            { clipPath: cur.clip, transform: cur.transform, borderRadius: cur.borderRadius },
            { clipPath: pillClip, transform: IDENTITY_TRANSFORM, borderRadius: '0px' },
          ],
          {
            duration: 360,
            easing: 'cubic-bezier(0.32, 0.72, 0, 1)',
            fill: 'forwards',
          },
        );
        const opacityAnim = runAnim(root, [{ opacity: cur.opacity }, { opacity: 0 }], {
          duration: 140,
          delay: 280,
          easing: 'ease-out',
          fill: 'forwards',
        });
        if (clipAnim) nextAnims.push(clipAnim);
        if (opacityAnim) nextAnims.push(opacityAnim);
        if (artFly && artFlip) {
          artFly.style.willChange = 'transform';
          const artAnim = runAnim(artFly, [{ transform: cur.art }, { transform: artFlip }], {
            duration: 360,
            easing: readEasing('--spring-close', 'cubic-bezier(0.32, 0.72, 0, 1)'),
            fill: 'forwards',
          });
          if (artAnim) nextAnims.push(artAnim);
        }
        animsRef.current = nextAnims;
      }

      const timer = setTimeout(() => finishCloseFullScreen(), reducedMotion ? 16 : 430);
      return () => clearTimeout(timer);
    }
  }, [fullScreenPhase, setFullScreenPhase, finishCloseFullScreen]);

  // Scale the player back when a modal opens above it.
  const wasModalOpenRef = useRef(false);
  useEffect(() => {
    if (modalOpen === wasModalOpenRef.current) return;
    wasModalOpenRef.current = modalOpen;
    const root = rootRef.current;
    if (!root || fullScreenPhase !== 'open') return;
    const transition = modalOpen
      ? 'transform 0.48s var(--spring-envelope), opacity 0.32s ease-out'
      : 'transform 0.42s var(--spring-soft), opacity 0.32s ease-out';
    const transform = modalOpen ? 'translate3d(0, 0, 0) scale(0.92)' : 'translate3d(0, 0, 0) scale(1)';
    const opacity = modalOpen ? '0.72' : '1';
    const radius = modalOpen ? '22px' : '0px';
    root.style.transition = transition;
    root.style.transform = transform;
    root.style.opacity = opacity;
    root.style.borderRadius = radius;
  }, [modalOpen, fullScreenPhase]);
  const showLyrics = panel === 'lyrics';
  const showQueue = panel === 'queue';
  const togglePanel = (p: 'lyrics' | 'queue') => {
    prevPlayerLeftRef.current = !video ? (playerColRef.current?.getBoundingClientRect().left ?? null) : null;
    setPanel(panel === p ? null : p);
  };

  // Glide the artwork column horizontally when toggling Lyrics or Up Next (via click OR L shortcut).
  useEffect(() => {
    const el = playerColRef.current;
    if (!el) return;
    const syncSettled = () => {
      settledPlayerLeftRef.current = !video ? el.getBoundingClientRect().left : null;
    };
    const ro = new ResizeObserver(syncSettled);
    ro.observe(el);
    return () => ro.disconnect();
  }, [video]);

  useLayoutEffect(() => {
    const el = playerColRef.current;
    const prevLeft = prevPlayerLeftRef.current ?? settledPlayerLeftRef.current;
    prevPlayerLeftRef.current = null;
    if (!el || prevLeft === null || video) {
      settledPlayerLeftRef.current = !video && el ? el.getBoundingClientRect().left : null;
      return;
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      settledPlayerLeftRef.current = el.getBoundingClientRect().left;
      return;
    }

    const nextLeft = el.getBoundingClientRect().left;
    settledPlayerLeftRef.current = nextLeft;
    const dx = prevLeft - nextLeft;
    if (Math.abs(dx) < 1) return;

    el.style.willChange = 'transform';
    el.style.transition = 'none';
    el.style.transform = `translate3d(${dx.toFixed(2)}px, 0, 0)`;
    void el.offsetWidth;

    let settleTimer: ReturnType<typeof setTimeout> | null = null;
    const raf = requestAnimationFrame(() => {
      el.style.transition = 'transform 0.62s var(--spring-hero)';
      el.style.transform = 'translate3d(0px, 0px, 0px)';
      settleTimer = setTimeout(() => {
        el.style.willChange = 'auto';
        el.style.transition = '';
        el.style.transform = '';
        settledPlayerLeftRef.current = el.getBoundingClientRect().left;
      }, 660);
    });
    return () => {
      cancelAnimationFrame(raf);
      if (settleTimer) clearTimeout(settleTimer);
    };
  }, [showLyrics, showQueue, video]);

  useEffect(() => {
    if (!volumeRevealToken) return;
    wake();
    setVolumeOpen(true);
    if (volumeHideTimer.current) clearTimeout(volumeHideTimer.current);
    volumeHideTimer.current = setTimeout(() => {
      volumeHideTimer.current = null;
      setVolumeOpen(false);
    }, 1400);
  }, [volumeRevealToken]);

  useEffect(() => () => {
    if (volumeHideTimer.current) clearTimeout(volumeHideTimer.current);
  }, []);

  const wake = () => {
    setIdle(false);
    if (idleTimer.current) clearTimeout(idleTimer.current);
    idleTimer.current = setTimeout(() => setIdle(true), IDLE_MS);
  };
  useEffect(() => {
    wake();
    return () => {
      if (idleTimer.current) clearTimeout(idleTimer.current);
    };
  }, []);

  const openerRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    openerRef.current = document.activeElement as HTMLElement | null;
    return () => {
      openerRef.current?.focus({ preventScroll: true });
    };
  }, []);
  // Focus after the open spring settles so Frame 0 skips focus/accessibility style recalc.
  useEffect(() => {
    if (settled) close.current?.focus({ preventScroll: true });
  }, [settled]);

  // A title, artist or album link went somewhere: get out of the way so the page shows.
  useEffect(() => {
    if (pathname !== openedAt.current) setFullScreen(false);
  }, [pathname, setFullScreen]);

  const pullCleanupRef = useRef<(() => void) | null>(null);
  const pullSettleRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      pullCleanupRef.current?.();
      if (pullSettleRef.current) clearTimeout(pullSettleRef.current);
    },
    [],
  );

  const handleTopPullDown = (e: React.PointerEvent<HTMLDivElement>) => {
    wake();
    const root = rootRef.current;
    if (!root || fullScreenPhase !== 'open' || modalOpen || e.button !== 0) return;

    const target = e.target as HTMLElement;
    const fromGrabber = Boolean(target.closest('[data-fs-grabber]'));
    if (!fromGrabber && (e.clientY > 128 || target.closest('button, a, input, [role="slider"]'))) return;

    pullCleanupRef.current?.();
    if (pullSettleRef.current) {
      clearTimeout(pullSettleRef.current);
      pullSettleRef.current = null;
    }
    const pointerId = e.pointerId;
    const startX = e.clientX;
    const startY = e.clientY;
    let lastY = startY;
    let lastTime = performance.now();
    let velocityY = 0;
    let dragging = false;

    const resetPullStyles = () => {
      root.style.transition = 'transform 0.32s var(--spring-soft), border-radius 0.32s ease-out';
      root.style.transform = 'translate3d(0px, 0px, 0px)';
      root.style.borderRadius = '0px';
      pullSettleRef.current = setTimeout(() => {
        pullSettleRef.current = null;
        if (rootRef.current) {
          rootRef.current.style.willChange = 'auto';
          rootRef.current.style.transition = '';
        }
      }, 340);
    };

    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      const dy = ev.clientY - startY;
      const dx = Math.abs(ev.clientX - startX);
      if (!dragging) {
        if (dy <= 6 || (!fromGrabber && dx > dy)) return;
        dragging = true;
        root.style.transition = 'none';
        root.style.willChange = 'transform, border-radius';
      }
      const now = performance.now();
      const dt = Math.max(1, now - lastTime);
      velocityY = (ev.clientY - lastY) / dt;
      lastY = ev.clientY;
      lastTime = now;

      const clamped = Math.max(0, dy);
      const progress = Math.min(1, clamped / 240);
      const offset = clamped * 0.55;
      const scale = 1 - progress * 0.035;
      const radius = progress * 24;
      root.style.transform = `translate3d(0px, ${offset.toFixed(1)}px, 0px) scale(${scale.toFixed(4)})`;
      root.style.borderRadius = `${radius.toFixed(1)}px`;
    };

    const cleanupListeners = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onCancel);
      pullCleanupRef.current = null;
    };

    const onCancel = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      cleanupListeners();
      if (dragging) resetPullStyles();
    };

    const onEnd = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      cleanupListeners();
      const dy = ev.clientY - startY;
      const dx = Math.abs(ev.clientX - startX);
      if (dragging) {
        if (dy >= 64 || (dy >= 28 && velocityY >= 0.35)) {
          setFullScreen(false);
        } else {
          resetPullStyles();
        }
        return;
      }
      if (fromGrabber && Math.abs(dy) < 6 && dx < 6) {
        setFullScreen(false);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onCancel);
    pullCleanupRef.current = cleanupListeners;
  };

  // Nothing left to show once the queue ends.
  useEffect(() => {
    if (!nowPlaying) finishCloseFullScreen();
  }, [nowPlaying, finishCloseFullScreen]);

  if (!nowPlaying) return null;
  const { videoId, title, artist } = nowPlaying;
  const album = track?.album ?? null;
  // When a video plays, clicking Lyrics keeps the video full-screen (theater mode)
  // and slides a floating frosted-glass Lyrics panel over the right side. Songs keep the two-column layout.
  const videoLyricsOpen = video && showLyrics;
  const column = (!video && showLyrics) || showQueue;
  // A music video on its own (or with the overlay Lyrics drawer) fills the window.
  const theater = video && !showQueue;
  // ...and hides the controls and the pointer while it plays undisturbed.
  const hidden = theater && playing && idle ? ' pointer-events-none opacity-0' : '';
  const glassy = fullScreenTheme === 'glassy';
  const glassyBackdrop = glassy && !theater;
  const chromeStyle = glassy
    ? 'liquid-glass relative grid size-8 place-items-center rounded-full text-white/85 transition-[background-color,color] duration-150 hover:bg-white/18 hover:text-white aria-pressed:bg-white/22 aria-pressed:text-white'
    : chromeButton;
  const actionPillStyle = glassy
    ? 'liquid-glass relative grid size-8 flex-none place-items-center rounded-full text-white transition-colors hover:bg-white/18'
    : 'grid size-8 flex-none place-items-center rounded-full bg-quinary text-primary hover:bg-quaternary';
  const corner = `absolute z-3 ${chromeStyle} transition-[background-color,color,opacity,right] duration-300 ease-panel${hidden}`;
  const showWindowFullScreen = Boolean(desktop?.window) || document.fullscreenEnabled;
  void windowMaximized;

  const isClosing = fullScreenPhase === 'closing';
  const selectWinPanel = (target: 'lyrics' | 'queue' | 'main') => {
    if (target === 'main') setPanel(panel === null ? 'lyrics' : null);
    else setPanel(panel === target ? null : target);
  };

  if (isWinChrome) {
    return (
      <>
        {settled && <LyricsPrewarmer />}
        <div
          aria-hidden="true"
          className={`pointer-events-none fixed inset-0 z-[calc(var(--z-contextual-menus)-3)] bg-black transition-opacity ${
            modalOpen ? 'opacity-100 duration-150' : 'opacity-0 delay-350 duration-150'
          }`}
        />
        <div
          ref={rootRef}
          className={`fixed inset-0 z-[calc(var(--z-contextual-menus)-2)] isolate overflow-hidden bg-[#1b181e] text-primary select-none [contain:strict] [transform:translate3d(0,0,0)] [--art:min(38vw,calc(100dvh-165px),460px)] max-md:[--art:min(76vw,calc(100dvh-340px),360px)]${isClosing ? ' pointer-events-none' : ''}${theater && playing && idle ? ' cursor-none' : ''}`}
          role="dialog"
          aria-modal="true"
          aria-label="Now Playing"
          data-full-screen
          data-paused={!playing || undefined}
          onPointerMove={wake}
          onPointerDown={handleTopPullDown}
          onKeyDown={wake}
        >
          <MeshBackdrop
            artworkUrl={nowPlaying.artworkUrl}
            playing={playing && !theater}
            active={settled && !theater}
            paused={isClosing}
            variant={fullScreenTheme}
          />
          {nowPlaying.artworkUrl && !theater && !glassyBackdrop && (
            <div className="pointer-events-none absolute inset-0 -z-1 overflow-hidden" aria-hidden="true">
              <img
                key={`blur-${nowPlaying.artworkUrl}`}
                src={sizedArtwork(nowPlaying.artworkUrl, 240)}
                alt=""
                referrerPolicy="no-referrer"
                decoding="async"
                draggable={false}
                className="size-full scale-125 object-cover opacity-0 blur-[68px] saturate-[1.35] brightness-[0.66] transition-opacity duration-700 ease-out data-loaded:opacity-80"
                onLoad={(e) => e.currentTarget.setAttribute('data-loaded', '')}
              />
              <div className="absolute inset-0 bg-[radial-gradient(circle_at_28%_45%,transparent_10%,rgb(0_0_0/0.24)_100%)]" />
            </div>
          )}
          {theater && (
            <div className="pointer-events-none absolute inset-0 animate-fade-in bg-black">
              <VideoSurface fit="contain" className="size-full" />
            </div>
          )}

          {/* Top centered pill grabber: click or drag down to close */}
          <div className={`pointer-events-none absolute inset-x-0 top-0 z-3 flex justify-center pt-1.5 transition-opacity duration-300${hidden}`}>
            <button
              ref={close}
              type="button"
              data-fs-grabber
              className="group/grabber pointer-events-auto flex h-6 w-20 cursor-grab items-center justify-center active:cursor-grabbing"
              aria-label="Close"
              title="Drag down or click to close"
              onClick={() => setFullScreen(false)}
            >
              <span className="h-[5px] w-[38px] rounded-[3px] bg-[#ffffffb3] shadow-[0_1px_3px_rgb(0_0_0/0.28)] transition-[width,background-color] duration-150 group-hover/grabber:w-[44px] group-hover/grabber:bg-white" />
            </button>
          </div>

          {/* Top-right chrome: Video quality + OS full screen (F11) */}
          <div className={`group/top-chrome absolute top-3 right-4 z-3 flex items-center gap-2 transition-opacity duration-300${hidden}`}>
            {video && (
              <div className="opacity-75 transition-opacity duration-200 group-hover/top-chrome:opacity-100 focus-within:opacity-100 hover:opacity-100">
                <VideoQuality />
              </div>
            )}
            {showWindowFullScreen && (
              <button
                data-fs-corner
                className={
                  glassy
                    ? 'liquid-glass relative grid size-8 place-items-center rounded-full text-white/85 transition-[background-color,color] duration-150 hover:bg-white/18 hover:text-white'
                    : `${chromeButton} bg-white/10 text-white/80 hover:bg-white/20 hover:text-white`
                }
                title={windowFullScreen ? 'Exit full screen (F11)' : 'Full screen (F11)'}
                aria-label={windowFullScreen ? 'Exit full screen' : 'Enter full screen'}
                onClick={toggleWindowFullScreen}
              >
                {windowFullScreen ? <Minimize size={16} /> : <Maximize size={16} />}
              </button>
            )}
          </div>

          {theater ? (
            <div
              className={`absolute inset-x-0 bottom-0 flex justify-center bg-[linear-gradient(to_top,rgb(0_0_0/0.72),rgb(0_0_0/0.35)_55%,transparent)] px-6 pt-32 pb-10 transition-[opacity,padding] duration-300 ease-panel${hidden}${videoLyricsOpen ? ' sm:pe-[364px]' : ''}`}
            >
              <section className="flex w-[min(720px,100%)] min-w-0 flex-col" aria-label="Player">
                <div className="flex items-center gap-3">
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <div className="flex min-w-0 items-center">
                      <PageLink
                        className={`min-w-0 max-w-full self-start truncate type-[600_17px/22px] ${pageLink}`}
                        href={albumHref(album?.id ?? null)}
                        resolve={() => albumPageFor(videoId, album, [title, artist].filter(Boolean).join(' '))}
                      >
                        {title}
                      </PageLink>
                      {track?.explicit && <ExplicitBadge size={14} />}
                    </div>
                    <span className="truncate type-title-3 text-secondary">
                      {artist && <Credits videoId={videoId} line={artist} artists={track?.artists ?? []} className={pageLink} />}
                    </span>
                  </div>
                  <FavoriteButton videoId={nowPlaying.videoId} className={actionPillStyle} size={18} />
                  {track && <TrackMenu track={track} className={actionPillStyle} placement="above-end" variant="now-playing" />}
                </div>
                <div className="mt-3">
                  <Scrubber paused={isClosing} />
                </div>
                <div className="mx-auto mt-2 w-[min(100%,340px)]">
                  <Transport glassy={glassy} />
                </div>
                <div className="mt-1 flex justify-center">
                  <BottomDock panel={panel} onSelectPanel={selectWinPanel} glassy={glassy} />
                </div>
              </section>
            </div>
          ) : (
            <div
              className="mx-auto grid h-full w-full max-w-[1140px] grid-cols-2 items-center gap-x-[clamp(32px,5.5vw,84px)] px-[clamp(24px,5vw,64px)] pt-7 pb-4 max-md:grid-cols-1 max-md:grid-rows-[auto_minmax(0,1fr)] max-md:gap-y-3 max-md:px-5"
              data-lyrics={column || undefined}
            >
              {/* Left column: big square artwork (with hover overlay controls when Lyrics/Queue is open) + Frosted BottomDock */}
              <section ref={playerColRef} className="flex h-full min-h-0 w-full flex-col items-center justify-center" aria-label="Player">
                <div className="flex min-h-0 w-full flex-1 items-center justify-center">
                  <div ref={artSlotRef} className="w-(--art)">
                    <div ref={artFlyRef} className="origin-center">
                      <div
                        className={`group/art relative w-(--art) rounded-[10px] transition-[scale] duration-500 ease-[cubic-bezier(0.215,0.61,0.355,1)] motion-reduce:transition-none${
                          video ? ' aspect-video overflow-hidden bg-black' : ' aspect-square'
                        }${playing ? '' : ' scale-88'}`}
                      >
                        {nowPlaying.artworkUrl && (
                          <>
                            {blurReady && !isClosing && !video && (
                              <FullScreenAmbientHalo artworkUrl={nowPlaying.artworkUrl} active={settled && !isClosing && !video} />
                            )}
                            <img
                              src={sizedArtwork(nowPlaying.artworkUrl, 34)}
                              alt=""
                              referrerPolicy="no-referrer"
                              draggable={false}
                              className="absolute inset-0 size-full rounded-[inherit] object-cover"
                            />
                            <img
                              key={nowPlaying.artworkUrl}
                              ref={(img) => {
                                if (img && img.complete && img.naturalWidth > 0) img.setAttribute('data-loaded', '');
                              }}
                              className={`${artworkLayer} bg-[#0000002e] shadow-[0_14px_34px_rgb(0_0_0/0.42)] data-loaded:opacity-100`}
                              src={highestArtwork(nowPlaying.artworkUrl)}
                              alt=""
                              referrerPolicy="no-referrer"
                              decoding="async"
                              draggable={false}
                              onLoad={(e) => e.currentTarget.setAttribute('data-loaded', '')}
                            />
                          </>
                        )}
                        {blurReady && !isClosing && !video && (
                          <DeferredMotionArtwork
                            videoId={nowPlaying.videoId}
                            title={nowPlaying.title}
                            artist={nowPlaying.artist}
                            album={track?.album?.name ?? downloadedAlbum}
                            playing={playing}
                          />
                        )}
                        {video && !theater && <VideoSurface className="absolute inset-0" />}

                        {/* Hover controls right over the cover while Lyrics or Up Next occupies the right column */}
                        {column && (
                          <div
                            className={`pointer-events-none absolute inset-x-0 bottom-0 flex flex-col justify-end rounded-b-[10px] p-4 opacity-0 transition-opacity duration-200 group-hover/art:pointer-events-auto group-hover/art:opacity-100 focus-within:pointer-events-auto focus-within:opacity-100 ${
                              glassy
                                ? 'border-t border-white/16 bg-black/42 pt-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] [backdrop-filter:blur(22px)_saturate(170%)]'
                                : 'bg-[linear-gradient(to_top,rgb(0_0_0/0.84)_0%,rgb(0_0_0/0.5)_65%,transparent_100%)] pt-12'
                            }`}
                          >
                            <div className="flex items-center gap-2.5">
                              <div className="flex min-w-0 flex-1 flex-col">
                                <div className="flex min-w-0 items-center">
                                  <PageLink
                                    className={`min-w-0 max-w-full truncate type-[600_15px/19px] text-white ${pageLink}`}
                                    href={albumHref(album?.id ?? null)}
                                    resolve={() => albumPageFor(videoId, album, [title, artist].filter(Boolean).join(' '))}
                                  >
                                    {title}
                                  </PageLink>
                                  {track?.explicit && <ExplicitBadge size={12} />}
                                </div>
                                <span className="truncate type-[500_13px/17px] text-[#ffffffb3]">
                                  {artist && <Credits videoId={videoId} line={artist} artists={track?.artists ?? []} className={pageLink} />}
                                </span>
                              </div>
                              <FavoriteButton
                                videoId={nowPlaying.videoId}
                                className={
                                  glassy
                                    ? 'liquid-glass relative grid size-8 flex-none place-items-center rounded-full text-white transition-colors hover:bg-white/20'
                                    : 'grid size-8 flex-none place-items-center rounded-full bg-[#ffffff24] text-white hover:bg-[#ffffff38]'
                                }
                                size={16}
                              />
                              {track && (
                                <TrackMenu
                                  track={track}
                                  className={
                                    glassy
                                      ? 'liquid-glass relative grid size-8 flex-none place-items-center rounded-full text-white transition-colors hover:bg-white/20'
                                      : 'grid size-8 flex-none place-items-center rounded-full bg-[#ffffff24] text-white hover:bg-[#ffffff38]'
                                  }
                                  placement="above-end"
                                  variant="now-playing"
                                />
                              )}
                            </div>
                            <Scrubber paused={isClosing} compact />
                            <Transport compact glassy={glassy} />
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
                <div data-fs-controls className="w-full flex flex-col items-center will-change-[transform,opacity]">
                  {!video && <FullScreenSpectrum active={settled && !isClosing && !theater} />}
                  <BottomDock panel={panel} onSelectPanel={selectWinPanel} glassy={glassy} />
                </div>
              </section>

              {/* Right column: Lyrics (+ Karaoke), Up Next, or Full Playback Controls + Volume Bar */}
              <div className="flex h-full min-h-0 w-full flex-col justify-center overflow-hidden">
                {!video && showLyrics ? (
                  <section
                    data-fs-column
                    className="flex min-h-0 flex-1 animate-fade-in self-stretch [contain:layout_style]"
                    aria-label="Lyrics"
                  >
                    {settled && <LyricsPanel variant="full" deferMs={0} paused={isClosing} noBlur={!blurReady || isClosing} />}
                  </section>
                ) : showQueue ? (
                  <section
                    data-fs-column
                    className="flex min-h-0 flex-1 animate-fade-in flex-col self-stretch [contain:layout_style] [mask-image:linear-gradient(180deg,#000_calc(100%-64px),transparent)]"
                    aria-label="Up Next"
                  >
                    <UpNext />
                  </section>
                ) : (
                  <section
                    data-fs-column
                    className="mx-auto flex w-full max-w-[460px] animate-fade-in flex-col justify-center"
                    aria-label="Playback controls"
                  >
                    {sourceTitle && (
                      <p className="mb-2 truncate type-[500_12px/16px] text-[#ffffff99]">Playing from {sourceTitle}</p>
                    )}
                    <div className="flex items-center gap-3">
                      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <div className="flex min-w-0 items-center">
                          <PageLink
                            className={`min-w-0 max-w-full self-start truncate type-[700_22px/27px] text-white ${pageLink}`}
                            href={albumHref(album?.id ?? null)}
                            resolve={() => albumPageFor(videoId, album, [title, artist].filter(Boolean).join(' '))}
                          >
                            {title}
                          </PageLink>
                          {track?.explicit && <ExplicitBadge size={15} />}
                        </div>
                        <span className="truncate type-[500_16px/21px] text-[#ffffff99]">
                          {artist && <Credits videoId={videoId} line={artist} artists={track?.artists ?? []} className={pageLink} />}
                          {artist && album?.name && ' — '}
                          {album?.name && (
                            <PageLink
                              className={pageLink}
                              href={albumHref(album.id ?? null)}
                              resolve={() => albumPageFor(videoId, album, [title, artist].filter(Boolean).join(' '))}
                            >
                              {album.name}
                            </PageLink>
                          )}
                        </span>
                        <NerdStats />
                      </div>
                      <FavoriteButton
                        videoId={nowPlaying.videoId}
                        className={
                          glassy
                            ? 'liquid-glass relative grid size-[34px] flex-none place-items-center rounded-full text-white transition-colors hover:bg-white/18'
                            : 'grid size-[34px] flex-none place-items-center rounded-full bg-[#ffffff29] text-white transition-colors hover:bg-[#ffffff3d]'
                        }
                        size={18}
                      />
                      {track && (
                        <TrackMenu
                          track={track}
                          className={
                            glassy
                              ? 'liquid-glass relative grid size-[34px] flex-none place-items-center rounded-full text-white transition-colors hover:bg-white/18'
                              : 'grid size-[34px] flex-none place-items-center rounded-full bg-[#ffffff29] text-white transition-colors hover:bg-[#ffffff3d]'
                          }
                          placement="above-end"
                          variant="now-playing"
                        />
                      )}
                    </div>
                    <div className="mt-4">
                      <Scrubber paused={isClosing} />
                    </div>
                    <div className="mx-auto mt-[clamp(10px,2vh,20px)] w-[min(100%,340px)]">
                      <Transport glassy={glassy} />
                    </div>
                    <FullScreenVolumeBar glassy={glassy} />
                  </section>
                )}
              </div>
            </div>
          )}

          {/* Floating frosted-glass Lyrics panel over the right side of full-screen video playback. */}
          {videoLyricsOpen && settled && (
            <aside
              data-fs-column
              className="absolute inset-y-0 right-0 z-2 flex w-[340px] animate-slide-in flex-col border-l border-white/14 bg-[#121216]/60 shadow-[-12px_0_40px_rgba(0,0,0,0.45)] [backdrop-filter:saturate(2)_blur(28px)] will-change-transform [contain:layout_style] max-sm:w-full"
              aria-label="Lyrics"
            >
              <LyricsPanel variant="panel" darkSurface deferMs={0} paused={isClosing} noBlur={!blurReady || isClosing} />
            </aside>
          )}
        </div>
      </>
    );
  }

  return (
    <>
      {settled && <LyricsPrewarmer />}
      <div
        aria-hidden="true"
        className={`pointer-events-none fixed inset-0 z-[calc(var(--z-contextual-menus)-3)] bg-black transition-opacity ${
          modalOpen ? 'opacity-100 duration-150' : 'opacity-0 delay-350 duration-150'
        }`}
      />
      <div
        ref={rootRef}
        // Over everything but menus and dialogs, which portal above it. The on-dark colours come from tokens.css (data-full-screen).
        // --art, the artwork's side: Apple's 461px at 1440px wide, and never taller than the screen leaves room for.
        className={`fixed inset-0 z-[calc(var(--z-contextual-menus)-2)] isolate overflow-hidden text-primary [contain:strict] [transform:translate3d(0,0,0)] [--art:min(32vw,calc(100dvh-330px),720px)] max-md:[--art:min(84vw,calc(100dvh-330px),420px)]${isClosing ? ' pointer-events-none' : ''}${theater && playing && idle ? ' cursor-none' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label="Now Playing"
        data-full-screen
        data-paused={!playing || undefined}
        onPointerMove={wake}
        onPointerDown={handleTopPullDown}
        onKeyDown={wake}
      >
      <MeshBackdrop
        artworkUrl={nowPlaying.artworkUrl}
        playing={playing && !theater}
        active={settled && !theater}
        paused={isClosing}
        variant={fullScreenTheme}
      />
      {theater && (
        <div className="pointer-events-none absolute inset-0 animate-fade-in bg-black">
          <VideoSurface fit="contain" className="size-full" />
        </div>
      )}

      <button
        type="button"
        data-fs-grabber
        className={`group/grabber absolute top-0 left-1/2 z-2 flex h-9 w-28 -translate-x-1/2 touch-none cursor-grab items-start justify-center pt-2.5 transition-opacity duration-300 focus-visible:outline-none active:cursor-grabbing${hidden}`}
        aria-label="Minimize player"
        title="Slide down or click to minimize"
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setFullScreen(false);
          }
        }}
      >
        <span className="h-1 w-9 rounded-pill bg-white/30 transition-[width,background-color] duration-150 group-hover/grabber:w-11 group-hover/grabber:bg-white/55 group-focus-visible/grabber:bg-white/65" />
      </button>

      <button ref={close} data-fs-corner className={`${corner} top-4 left-5`} aria-label="Close" onClick={() => setFullScreen(false)}>
        <ChevronDown size={22} />
      </button>
      {/* The music video's quality, just inside the full-screen button. */}
      {video && (
        <div
          data-fs-corner
          className={`absolute top-[18px] z-3 transition-[opacity,right] duration-300 ease-panel${hidden}${
            showWindowFullScreen
              ? videoLyricsOpen
                ? ' right-15 sm:right-[400px]'
                : ' right-15'
              : videoLyricsOpen
                ? ' right-5 sm:right-[360px]'
                : ' right-5'
          }`}
        >
          <VideoQuality />
        </div>
      )}
      {/* Shown except when the window is already maximized (the player already fills the
          screen there). In OS full screen it becomes an exit toggle, so the user can
          leave full screen from the app. */}
      {showWindowFullScreen && (
        <button
          data-fs-corner
          className={`${corner} top-4 ${videoLyricsOpen ? 'right-5 sm:right-[360px]' : 'right-5'}`}
          aria-label={windowFullScreen ? 'Exit full screen' : 'Enter full screen'}
          onClick={toggleWindowFullScreen}
        >
          {windowFullScreen ? <Minimize size={18} /> : <Maximize size={18} />}
        </button>
      )}

      {/* Apple's grid areas "controls lyrics": the artwork column, then the lyrics. */}
      <div
        className={
          theater
            ? `absolute inset-x-0 bottom-0 flex justify-center bg-[linear-gradient(to_top,rgb(0_0_0/0.72),rgb(0_0_0/0.35)_55%,transparent)] px-6 pt-32 pb-16 transition-[opacity,padding] duration-300 ease-panel${hidden}${videoLyricsOpen ? ' sm:pe-[364px]' : ''}`
            : `grid h-full items-center justify-center gap-x-[clamp(48px,7vw,144px)] px-[clamp(24px,9vw,144px)] py-16 max-md:px-6 max-md:pb-18 ${
                column
                  ? 'grid-cols-[var(--art)_minmax(0,38vw)] max-md:grid-cols-[minmax(0,1fr)] max-md:grid-rows-[minmax(0,1fr)_auto] max-md:items-stretch max-md:gap-y-4'
                  : 'grid-cols-[var(--art)]'
              }`
        }
        data-lyrics={column || undefined}
      >
        <section
          ref={playerColRef}
          className={
            theater ? 'flex w-[min(720px,100%)] min-w-0 flex-col' : `flex w-(--art) min-w-0 flex-col${column ? ' max-md:order-2 max-md:w-full' : ''}`
          }
          aria-label="Player"
        >
          <div ref={artSlotRef} className={`w-(--art)${column ? ' max-md:hidden' : ''}${theater ? ' hidden' : ''}`}>
            <div ref={artFlyRef} className="origin-center">
              {/* Shrinks a touch while paused, as Apple's does. Beside a column, a music video plays here at 16:9. */}
              <div
                className={`relative w-(--art) rounded-[10px] shadow-[0_8px_32px_#00000040] transition-[scale] duration-450 ease-[cubic-bezier(0.34,1.3,0.64,1)] motion-reduce:transition-none${
                  video ? ' aspect-video overflow-hidden bg-black' : ' aspect-square'
                }${playing ? '' : ' scale-92'}`}
              >
                {nowPlaying.artworkUrl && (
                  <>
                    {blurReady && !isClosing && !video && (
                      <img
                        key={`glow-${nowPlaying.artworkUrl}`}
                        className={`${artworkLayer} -z-1 translate-y-2 scale-96 blur-[20px] saturate-200 data-loaded:opacity-40`}
                        src={sizedArtwork(nowPlaying.artworkUrl, 60)}
                        alt=""
                        referrerPolicy="no-referrer"
                        decoding="async"
                        onLoad={(e) => e.currentTarget.setAttribute('data-loaded', '')}
                      />
                    )}
                    {/* Cached 34px thumbnail as base layer until the 600px cover decodes. */}
                    <img
                      src={sizedArtwork(nowPlaying.artworkUrl, 34)}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="absolute inset-0 size-full rounded-[inherit] object-cover"
                    />
                    <img
                      key={nowPlaying.artworkUrl}
                      ref={(img) => {
                        if (img && img.complete && img.naturalWidth > 0) img.setAttribute('data-loaded', '');
                      }}
                      className={`${artworkLayer} data-loaded:opacity-100`}
                      src={highestArtwork(nowPlaying.artworkUrl)}
                      alt=""
                      referrerPolicy="no-referrer"
                      decoding="async"
                      onLoad={(e) => e.currentTarget.setAttribute('data-loaded', '')}
                    />
                  </>
                )}
                {blurReady && !isClosing && !video && (
                  <DeferredMotionArtwork
                    videoId={nowPlaying.videoId}
                    title={nowPlaying.title}
                    artist={nowPlaying.artist}
                    album={track?.album?.name ?? downloadedAlbum}
                    playing={playing}
                  />
                )}
                {video && !theater && <VideoSurface className="absolute inset-0" />}
              </div>
            </div>
          </div>

          <div data-fs-controls className="will-change-[transform,opacity]">
            <div className={`flex items-center gap-3${theater ? '' : ' mt-[clamp(20px,3.2vh,32px)]'}${column ? ' max-md:mt-0' : ''}`}>
            {/* As the mini player's: the title opens the album, each credited name its artist. */}
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <div className="flex min-w-0 items-center">
                <PageLink
                  className={`min-w-0 max-w-full self-start truncate type-[600_17px/22px] ${pageLink}`}
                  href={albumHref(album?.id ?? null)}
                  resolve={() => albumPageFor(videoId, album, [title, artist].filter(Boolean).join(' '))}
                >
                  {title}
                </PageLink>
                {track?.explicit && <ExplicitBadge size={14} />}
              </div>
              <span className="truncate type-title-3 text-secondary">
                {artist && <Credits videoId={videoId} line={artist} artists={track?.artists ?? []} className={pageLink} />}
                {artist && album?.name && (
                  <span aria-hidden="true" className="mx-1 inline-block align-[-0.06em] text-[1.45em] font-semibold leading-none">
                    ·
                  </span>
                )}
                {album?.name && (
                  <PageLink
                    className={pageLink}
                    href={albumHref(album.id ?? null)}
                    resolve={() => albumPageFor(videoId, album, [title, artist].filter(Boolean).join(' '))}
                  >
                    {album.name}
                  </PageLink>
                )}
              </span>
              <NerdStats />
            </div>
            <FavoriteButton
              videoId={nowPlaying.videoId}
              className={actionPillStyle}
              size={18}
            />
            {track && (
              <TrackMenu
                track={track}
                className={actionPillStyle}
                placement="above-end"
                variant="now-playing"
              />
            )}
          </div>

            <div className="mt-3.5">
              <Scrubber paused={isClosing} />
            </div>
            <div className="mx-auto mt-[clamp(8px,1.6vh,16px)] w-[min(100%,315px)]">
              <Transport glassy={glassy} />
            </div>
          </div>
        </section>

        {!video && showLyrics && (
          <section
            data-fs-column
            className="flex min-h-0 self-stretch [contain:layout_style] md:pl-6"
            aria-label="Lyrics"
          >
            {/* Mount unblurred lyrics right after the expand finishes, then enable line blur. */}
            {settled && <LyricsPanel variant="full" deferMs={0} paused={isClosing} noBlur={!blurReady || isClosing} />}
          </section>
        )}
        {showQueue && (
          // Up Next in the right-hand column: the side panel's list, laid out as a column.
          <section
            data-fs-column
            className={`flex min-h-0 flex-col self-stretch [contain:layout_style] [mask-image:linear-gradient(180deg,#000_calc(100%-80px),transparent)]${fullScreenPhase === 'open' ? ' animate-column-in' : ''}`}
            aria-label="Up Next"
          >
            <UpNext />
          </section>
        )}
      </div>

      {/* Floating frosted-glass Lyrics panel over the right side of full-screen video playback. */}
      {videoLyricsOpen && settled && (
        <aside
          data-fs-column
          className="absolute inset-y-0 right-0 z-2 flex w-[340px] animate-slide-in flex-col border-l border-white/14 bg-[#121216]/60 shadow-[-12px_0_40px_rgba(0,0,0,0.45)] [backdrop-filter:saturate(2)_blur(28px)] will-change-transform [contain:layout_style] max-sm:w-full"
          aria-label="Lyrics"
        >
          <LyricsPanel variant="panel" darkSurface deferMs={0} paused={isClosing} noBlur={!blurReady || isClosing} />
        </aside>
      )}

      <button
        data-fs-corner
        className={`${corner} bottom-5 left-5 aria-pressed:text-primary`}
        aria-label="Lyrics"
        aria-pressed={showLyrics}
        onClick={() => togglePanel('lyrics')}
      >
        {showLyrics ? <LyricsActiveIcon size={18} /> : <LyricsIcon size={18} />}
      </button>
      {/* Volume on the left (slider opens to its left), Up Next on the right. */}
      <div
        data-fs-corner
        className={`group/actions absolute bottom-5 z-3 flex items-center gap-1 [--volume-gap:36px] transition-[opacity,right] duration-300 ease-panel${hidden}${
          videoLyricsOpen ? ' right-5 sm:right-[360px]' : ' right-5'
        }`}
        data-volume-open={volumeOpen || undefined}
        // A moment's grace: the level sits a few pixels from the speaker, and the
        // pointer crossing that gap (or overshooting the bar) shouldn't close it.
        onPointerEnter={() => {
          if (volumeHideTimer.current) {
            clearTimeout(volumeHideTimer.current);
            volumeHideTimer.current = null;
          }
        }}
        onPointerLeave={() => {
          if (volumeHideTimer.current) clearTimeout(volumeHideTimer.current);
          volumeHideTimer.current = setTimeout(() => {
            volumeHideTimer.current = null;
            setVolumeOpen(false);
          }, VOLUME_LEAVE_GRACE_MS);
        }}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setVolumeOpen(false);
        }}
      >
        <div className="relative">
          <VolumeControl
            open={volumeOpen}
            onOpen={() => {
              if (volumeHideTimer.current) {
                clearTimeout(volumeHideTimer.current);
                volumeHideTimer.current = null;
              }
              setVolumeOpen(true);
            }}
            className={chromeStyle}
            iconSize={18}
          />
        </div>
        <button
          className={`${chromeStyle} aria-pressed:text-primary`}
          aria-label="Up Next"
          aria-pressed={showQueue}
          onClick={() => togglePanel('queue')}
        >
          <UpNextIcon size={18} />
        </button>
      </div>
      </div>
    </>
  );
}
