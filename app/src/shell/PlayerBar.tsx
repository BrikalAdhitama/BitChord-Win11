import { Minus, PictureInPicture2, SlidersVertical, Square, X } from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useLocation } from 'react-router';
import { LogoMark } from '@/components/icons/LogoMark';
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
  VolumeIcon,
} from '@/components/icons/Transport';
import { FavoriteButton } from '@/components/music/FavoriteButton';
import { PillLoader } from '@/components/PillLoader';
import { PrefetchLink } from '@/components/PrefetchLink';
import { TrackMenu } from '@/components/music/TrackMenu';
import { desktop } from '@/desktop';
import { highestArtwork } from '@/lib/artwork';
import { meshPalette } from '@/lib/meshPalette';
import { useEqualizer } from '@/playback/equalizer';
import { usePlayer } from '@/state/player';
import { DevicesButton } from '@/connect/DevicesButton';
import { useUi } from '@/state/ui';
import { AccountButton } from './AccountButton';
import { EqualizerDialog } from './EqualizerPanel';
import { preloadFullScreenPlayer } from './fullScreenLoader';
import { Lcd } from './Lcd';
import { warmMeshBackdrop } from './MeshBackdrop';
import { applyPlayerBarMixStyle, prefersReducedMotion, subscribeMixFrame } from './mixSync';
import { scrollPageToTop } from './navigationMemory';
import { fadeForVolume, rangeLook, VOLUME_LEAVE_GRACE_MS, VolumeControl } from './VolumeControl';
import { useVersionSwitching } from './VersionSheen';
import { nextVolumeFromWheel } from './wheelVolume';

const isWinChrome = desktop?.platform === 'win32' || desktop?.platform === 'linux';
const NO_DRAG = { WebkitAppRegion: 'no-drag' } as CSSProperties;
const DRAG = { WebkitAppRegion: 'drag' } as CSSProperties;

/** Always-visible inline horizontal volume control for the Windows 11 top player bar. */
function InlineVolumeControl() {
  const volume = usePlayer((s) => s.volume);
  const muted = usePlayer((s) => s.muted);
  const exclusiveActive = usePlayer((s) => Boolean(s.exclusiveState?.active));
  const setVolume = usePlayer((s) => s.setVolume);
  const toggleMute = usePlayer((s) => s.toggleMute);
  const level = muted ? 0 : exclusiveActive ? 1 : volume;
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
    <div ref={wrapRef} className="mr-1 flex items-center gap-1.5" style={NO_DRAG}>
      <button
        className="grid size-7 place-items-center rounded-[6px] text-secondary transition-colors hover:bg-quinary hover:text-primary"
        aria-label={muted ? 'Unmute' : 'Mute'}
        aria-pressed={muted}
        onClick={toggleMute}
      >
        <VolumeIcon level={level} size={18} />
      </button>
      <input
        className={`block h-4 w-[84px] cursor-pointer appearance-none bg-transparent ${rangeLook}`}
        type="range"
        min={0}
        max={1}
        step={0.01}
        value={level}
        disabled={exclusiveActive}
        aria-label="Volume"
        style={{ '--fill': `${level * 100}%` } as CSSProperties}
        onChange={(e) => {
          if (!exclusiveActive) setVolume(Number(e.currentTarget.value));
        }}
      />
    </div>
  );
}

const control = 'grid place-items-center rounded-[6px] transition-colors disabled:opacity-40';
// Shuffle and repeat: secondary, and white/primary when active (never red key colour).
const toggle = `${control} size-7 text-secondary hover:text-primary aria-pressed:bg-quinary aria-pressed:text-primary`;
const transport = `${control} size-7 text-primary`;
const actionBase =
  'grid h-7 w-6 place-items-center rounded-[6px] text-secondary transition-colors hover:text-primary aria-pressed:text-primary';
const action = `${actionBase} aria-pressed:bg-quinary`;
// The actions the volume level slides in over: they fade out while it's open.
const fading = `${action} ${fadeForVolume}`;
const fadingFavorite = `${actionBase} ${fadeForVolume}`;

/** The floating glass player pill (report ┬º1). */
export function PlayerBar() {
  const location = useLocation();
  const sidePanel = useUi((s) => s.sidePanel);
  const toggleSidePanel = useUi((s) => s.toggleSidePanel);
  const fullScreenPhase = useUi((s) => s.fullScreenPhase);
  const setFullScreen = useUi((s) => s.setFullScreen);
  // While a phone plays (BitChord Connect) the store mirrors it, so this is the phone's track then.
  const hasTrack = usePlayer((s) => s.nowPlaying !== null);
  const videoId = usePlayer((s) => s.nowPlaying?.videoId ?? null);
  const artworkUrl = usePlayer((s) => s.nowPlaying?.artworkUrl ?? null);
  // The queue's entry for what's playing: the track menu needs the full track.
  const track = usePlayer((s) => {
    const entry = s.queue[s.index]?.track;
    return entry && entry.videoId === s.nowPlaying?.videoId ? entry : null;
  });
  const playing = usePlayer((s) => s.status === 'playing');
  const statusLoading = usePlayer((s) => s.status === 'loading' || s.status === 'buffering');
  const { switching } = useVersionSwitching();
  const loading = statusLoading || switching;
  const hasNext = usePlayer((s) => s.index + 1 < s.queue.length || s.repeat !== 'off' || (s.autoplay && s.index >= 0));
  const shuffle = usePlayer((s) => s.shuffle);
  const repeat = usePlayer((s) => s.repeat);
  const prevPulse = usePlayer((s) => s.prevPulse);
  const nextPulse = usePlayer((s) => s.nextPulse);
  const { togglePlay, next, previous, toggleShuffle, cycleRepeat } = usePlayer.getState();
  const volumeRevealToken = useUi((s) => s.volumeRevealToken);
  const [volumeOpen, setVolumeOpen] = useState(false);
  const [eqOpen, setEqOpen] = useState(false);
  const [miniOpen, setMiniOpen] = useState(false);
  const eqEnabled = useEqualizer((s) => s.enabled);
  const [shufflePulse, setShufflePulse] = useState(0);
  const [repeatPulse, setRepeatPulse] = useState(0);
  const [catching, setCatching] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [contentHidden, setContentHidden] = useState(false);
  const [pressed, setPressed] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const volumeHideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const revealRafRef = useRef<number>(0);
  const pillMixRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const api = desktop?.miniPlayer;
    if (!api) return;
    let alive = true;
    void api.state().then((vis) => {
      if (alive && vis) setMiniOpen(vis.open);
    });
    const off = api.onVisibilityChange((vis) => setMiniOpen(vis.open));
    return () => {
      alive = false;
      off();
    };
  }, []);

  useEffect(() => {
    const overlay = pillMixRef.current;
    if (!overlay) return;
    const reduced = prefersReducedMotion();
    const visible = !hidden && !contentHidden && hasTrack;
    return subscribeMixFrame((frame) => {
      applyPlayerBarMixStyle(overlay, frame, visible, reduced);
    });
  }, [hidden, contentHidden, hasTrack]);

  useEffect(() => {
    if (!volumeRevealToken) return;
    setVolumeOpen(true);
    if (volumeHideTimerRef.current) clearTimeout(volumeHideTimerRef.current);
    volumeHideTimerRef.current = setTimeout(() => {
      volumeHideTimerRef.current = null;
      setVolumeOpen(false);
    }, 1400);
  }, [volumeRevealToken]);

  useEffect(() => () => {
    if (volumeHideTimerRef.current) clearTimeout(volumeHideTimerRef.current);
  }, []);

  const warmFullScreenAssets = () => {
    if (!hasTrack) return;
    void preloadFullScreenPlayer();
    warmMeshBackdrop(artworkUrl);
    if (!artworkUrl) return;
    void meshPalette(artworkUrl)
      .then(() => warmMeshBackdrop(artworkUrl))
      .catch(() => undefined);
    const img = new Image();
    img.referrerPolicy = 'no-referrer';
    img.decoding = 'async';
    img.src = highestArtwork(artworkUrl);
    void img.decode().catch(() => undefined);
  };

  // Defer heavy 1200px decode + WebGL shader pre-warm until full-screen is open/opening or the pill is hovered.
  useEffect(() => {
    if (!hasTrack || fullScreenPhase === 'closed') return;
    warmFullScreenAssets();
  }, [hasTrack, artworkUrl, fullScreenPhase]);

  // Hide the pill while the full-screen overlay covers it, then reveal it as the close morph lands.
  useEffect(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    cancelAnimationFrame(revealRafRef.current);

    if (fullScreenPhase === 'opening') {
      setCatching(false);
      setContentHidden(true);
    } else if (fullScreenPhase === 'open') {
      setCatching(false);
      setContentHidden(true);
      setHidden(true);
    } else if (fullScreenPhase === 'closing') {
      setContentHidden(true);
      timerRef.current = setTimeout(() => {
        setHidden(false);
        setCatching(true);
        revealRafRef.current = requestAnimationFrame(() => {
          setContentHidden(false);
        });
      }, 280);
    } else if (fullScreenPhase === 'closed') {
      setHidden(false);
      setContentHidden(false);
    }
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      cancelAnimationFrame(revealRafRef.current);
    };
  }, [fullScreenPhase]);

  const glassy = useUi((s) => s.fullScreenTheme === 'glassy');

  if (isWinChrome) {
    const winToggle = glassy
      ? 'grid size-7 place-items-center rounded-[8px] text-secondary transition-[background-color,color,box-shadow] duration-150 hover:bg-white/14 hover:text-primary aria-pressed:bg-white/18 aria-pressed:text-key aria-pressed:shadow-[inset_0_0.5px_0_rgba(255,255,255,0.34)] disabled:opacity-40'
      : 'grid size-7 place-items-center rounded-[6px] text-secondary transition-colors hover:bg-quinary hover:text-primary aria-pressed:text-key disabled:opacity-40';
    const winTransport = glassy
      ? 'grid size-7 place-items-center rounded-[8px] text-primary transition-colors hover:bg-white/14 disabled:opacity-40'
      : 'grid size-7 place-items-center rounded-[6px] text-primary transition-colors hover:bg-quinary disabled:opacity-40';
    const winAction = glassy
      ? 'grid size-7 place-items-center rounded-[8px] text-secondary transition-[background-color,color,box-shadow] duration-150 hover:bg-white/14 hover:text-primary aria-pressed:bg-white/20 aria-pressed:text-key aria-pressed:shadow-[inset_0_0.5px_0_rgba(255,255,255,0.36)]'
      : 'grid size-7 place-items-center rounded-[6px] text-secondary transition-colors hover:bg-quinary hover:text-primary aria-pressed:bg-quinary aria-pressed:text-key';
    const winCtrlBtn = glassy
      ? 'inline-grid h-full w-11 place-items-center text-secondary transition-colors duration-150 hover:bg-white/14 hover:text-primary'
      : 'inline-grid h-full w-11 place-items-center text-secondary transition-colors duration-150 hover:bg-quinary hover:text-primary';

    return (
      <header
        className={
          glassy
            ? 'fixed inset-x-0 top-0 z-(--z-web-chrome) flex h-(--win-topbar-height,52px) items-center border-b border-white/14 bg-[color-mix(in_srgb,var(--win-chrome-bg,var(--pageBG))_44%,transparent)] shadow-[inset_0_-1px_0_rgba(255,255,255,0.08)] [backdrop-filter:blur(28px)_saturate(185%)] select-none'
            : 'fixed inset-x-0 top-0 z-(--z-web-chrome) flex h-(--win-topbar-height,52px) items-center bg-[var(--win-chrome-bg,var(--pageBG))] select-none'
        }
        style={DRAG}
        role="region"
        aria-label="Player"
      >
        {/* Left brand zone aligned to sidebar width */}
        <div className="flex w-(--web-navigation-width) flex-none items-center px-4">
          <PrefetchLink
            to="/home"
            state={{ restoreScroll: true }}
            style={NO_DRAG}
            className="inline-flex items-center gap-2 rounded-[6px] py-1"
            aria-label="BitChord, Home"
            onClick={(e) => {
              if (location.pathname === '/home') {
                e.preventDefault();
                scrollPageToTop();
              }
            }}
          >
            <LogoMark size={20} className="text-key transition-colors duration-200" />
            <span className="type-[600_14px/18px] tracking-[-0.01em] text-primary">BitChord</span>
          </PrefetchLink>
        </div>

        {/* Left-center transport controls */}
        <div data-pill-transport className="flex flex-none items-center gap-0.5 pr-3" style={NO_DRAG}>
          <button
            className={winToggle}
            aria-label="Shuffle"
            aria-pressed={shuffle}
            onClick={() => (setShufflePulse((n) => n + 1), toggleShuffle())}
          >
            <ShuffleIcon size={24} pulse={shufflePulse} />
          </button>
          <button className={winTransport} disabled={!hasTrack} aria-label="Previous" onClick={previous}>
            <BackwardIcon size={23} pulse={prevPulse} />
          </button>
          <button
            className={winTransport}
            disabled={!hasTrack}
            aria-label={loading ? 'Loading' : playing ? 'Pause' : 'Play'}
            onClick={togglePlay}
          >
            {loading ? <PillLoader size={19} /> : <PlayPauseIcon playing={playing} size={24} />}
          </button>
          <button className={winTransport} disabled={!hasTrack || !hasNext} aria-label="Next" onClick={next}>
            <ForwardIcon size={23} pulse={nextPulse} />
          </button>
          <button
            className={winToggle}
            aria-label={repeat === 'one' ? 'Repeat one' : repeat === 'all' ? 'Repeat all' : 'Repeat'}
            aria-pressed={repeat !== 'off'}
            onClick={() => (setRepeatPulse((n) => n + 1), cycleRepeat())}
          >
            {repeat === 'one' ? <RepeatOneIcon size={24} pulse={repeatPulse} /> : <RepeatIcon size={24} pulse={repeatPulse} />}
          </button>
        </div>

        {/* Centered Windows 11 LCD Now Playing Pill */}
        <div className="flex min-w-0 flex-1 justify-center px-2">
          <div data-player-pill className={`relative h-[42px] w-[min(520px,100%)] ${glassy ? 'rounded-[11px]' : 'rounded-[7px]'}`} style={NO_DRAG}>
            <div
              data-pill-catching={catching || undefined}
              onAnimationEnd={() => setCatching(false)}
              className={`group/pill relative size-full py-0.5 pr-2.5 pl-1.5 transition-colors ${
                glassy
                  ? 'liquid-glass rounded-[11px] hover:bg-white/16'
                  : 'rounded-[7px] border border-[var(--win-stroke,rgba(255,255,255,0.1))] bg-[var(--win-lcd-bg,rgba(255,255,255,0.055))] hover:bg-white/[0.08]'
              } ${
                hidden ? 'pointer-events-none invisible' : 'pointer-events-auto visible'
              } ${hasTrack ? 'cursor-pointer' : ''}`}
              style={{
                opacity: contentHidden ? 0 : 1,
                transform: pressed && !hidden && !catching ? 'scale(0.992)' : undefined,
                transition: 'transform 0.2s var(--spring-soft), opacity 0.16s ease-out, background-color 0.15s ease',
              }}
              onPointerEnter={warmFullScreenAssets}
              onFocus={warmFullScreenAssets}
              onPointerDown={(e) => {
                if (!hasTrack) return;
                if ((e.target as HTMLElement).closest('button, a, input, [data-scrubber]')) return;
                setPressed(true);
              }}
              onPointerUp={() => setPressed(false)}
              onPointerCancel={() => setPressed(false)}
              onPointerLeave={() => setPressed(false)}
              onClick={(e) => {
                if (!hasTrack) return;
                if ((e.target as HTMLElement).closest('button, a, input, [data-scrubber]')) return;
                setPressed(false);
                setFullScreen(true);
              }}
            >
              <Lcd compact />
            </div>
          </div>
        </div>

        {/* Right utility icons: inline volume, favorite, menu, mobile connect, lyrics, queue, avatar, window controls */}
        <div className="flex h-full flex-none items-center gap-1 pl-2" style={NO_DRAG}>
          <InlineVolumeControl />
          <FavoriteButton videoId={videoId} className={winAction} />
          {track && <TrackMenu track={track} className={winAction} placement="below-end" variant="now-playing" />}
          <DevicesButton className={winAction} placement="below-end" />
          <button
            className={`relative ${winAction}`}
            aria-label="10-Band Equalizer"
            title={eqEnabled ? '10-Band Equalizer (On)' : '10-Band Equalizer'}
            aria-pressed={eqEnabled || eqOpen}
            onClick={() => setEqOpen((v) => !v)}
          >
            <SlidersVertical size={16} />
            {eqEnabled && (
              <span
                className="pointer-events-none absolute top-1 right-1 size-1.5 rounded-full bg-key shadow-[0_0_6px_rgba(var(--keyColor-rgb),0.75)]"
                aria-hidden="true"
              />
            )}
          </button>
          <button
            className={winAction}
            aria-label="Lyrics"
            aria-pressed={sidePanel === 'lyrics'}
            onClick={() => toggleSidePanel('lyrics')}
          >
            {sidePanel === 'lyrics' ? <LyricsActiveIcon size={17} /> : <LyricsIcon size={17} />}
          </button>
          <button
            className={winAction}
            aria-label="Up Next"
            aria-pressed={sidePanel === 'up-next'}
            onClick={() => toggleSidePanel('up-next')}
          >
            <UpNextIcon size={17} />
          </button>
          {desktop?.miniPlayer && (
            <button
              className={winAction}
              aria-label="Floating Mini Player"
              title={miniOpen ? 'Close Mini Player (Ctrl+Shift+M)' : 'Open Mini Player (Ctrl+Shift+M)'}
              aria-pressed={miniOpen}
              onClick={() => void desktop?.miniPlayer?.toggle()}
            >
              <PictureInPicture2 size={16} />
            </button>
          )}
          <div className="mx-1 flex items-center">
            <AccountButton compact placement="below-end" />
          </div>
          {desktop?.windowControls && (
            <div className="ml-0.5 flex h-full items-stretch">
              <button className={winCtrlBtn} onClick={() => desktop!.windowControls!.minimize()} aria-label="Minimize">
                <Minus size={15} strokeWidth={1.5} />
              </button>
              <button className={winCtrlBtn} onClick={() => desktop!.windowControls!.maximize()} aria-label="Maximize">
                <Square size={12} strokeWidth={1.5} />
              </button>
              <button
                className="inline-grid h-full w-11 place-items-center text-secondary transition-colors duration-150 hover:bg-red hover:text-white"
                onClick={() => desktop!.windowControls!.close()}
                aria-label="Close"
              >
                <X size={15} strokeWidth={1.5} />
              </button>
            </div>
          )}
        </div>
        {eqOpen && <EqualizerDialog onClose={() => setEqOpen(false)} />}
      </header>
    );
  }

  return (
    // The side panel overlays the page; shift the pill left via transform on wide screens.
    <div
      className="pointer-events-none absolute right-0 bottom-(--player-bottom-offset) left-(--web-navigation-width) z-[calc(var(--z-web-chrome)-1)] flex justify-center px-5 duration-(--duration-panel) ease-panel min-[1280px]:transition-transform min-[1280px]:will-change-transform min-[1280px]:data-[panel-open=true]:-translate-x-[calc(var(--side-panel-width)/2)] max-[1279px]:transition-[padding-inline-end] max-[1279px]:data-[panel-open=true]:pe-[calc(var(--side-panel-width)+20px)] max-sm:hidden"
      data-panel-open={sidePanel !== null}
    >
      {/* Untransformed wrapper so FullScreenPlayer always measures the resting pill bounds. */}
      <div data-player-pill className="relative h-(--player-pill-height) w-[min(668px,100%)] rounded-pill">
        <div
          data-pill-catching={catching || undefined}
          onAnimationEnd={() => setCatching(false)}
          className={`glass-pill group/pill relative size-full rounded-pill px-4 ${
            hidden ? 'pointer-events-none invisible' : 'pointer-events-auto visible'
          } ${hasTrack ? 'cursor-pointer' : ''}`}
          style={{
            transform: pressed && !hidden && !catching ? 'scale(0.986)' : undefined,
            transition: 'transform 0.24s var(--spring-soft)',
          }}
          role="region"
          aria-label="Player"
          onPointerEnter={warmFullScreenAssets}
          onFocus={warmFullScreenAssets}
          onPointerDown={(e) => {
            if (!hasTrack) return;
            if ((e.target as HTMLElement).closest('button, a, input, [data-scrubber]')) return;
            setPressed(true);
          }}
          onPointerUp={() => setPressed(false)}
          onPointerCancel={() => setPressed(false)}
          onPointerLeave={() => setPressed(false)}
          onClick={(e) => {
            if (!hasTrack) return;
            if ((e.target as HTMLElement).closest('button, a, input, [data-scrubber]')) return;
            setPressed(false);
            setFullScreen(true);
          }}
        >
          <div
            ref={pillMixRef}
            data-mix-pill
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-hidden rounded-pill opacity-0"
          >
            <div
              data-mix-core
              className="absolute inset-y-0 left-1/2 w-[58%] -translate-x-1/2 rounded-pill will-change-[transform,opacity]"
              style={{
                background:
                  'radial-gradient(ellipse 68% 92% at 50% 50%, color-mix(in srgb, var(--systemPrimary) 16%, transparent) 0%, color-mix(in srgb, var(--systemPrimary) 5%, transparent) 54%, transparent 78%)',
              }}
            />
            <div
              data-mix-wave
              className="absolute inset-y-0 left-1/2 w-[96%] -translate-x-1/2 rounded-pill will-change-[transform,opacity]"
              style={{
                background:
                  'radial-gradient(ellipse 52% 110% at 50% 50%, transparent 24%, color-mix(in srgb, var(--systemPrimary) 16%, transparent) 50%, color-mix(in srgb, var(--systemPrimary) 6%, transparent) 68%, transparent 84%)',
              }}
            />
            <div
              data-mix-rim
              className="absolute inset-0 rounded-pill will-change-opacity"
              style={{
                boxShadow:
                  'inset 0 0 0 1px color-mix(in srgb, var(--systemPrimary) 24%, transparent), inset 0 0 18px color-mix(in srgb, var(--systemPrimary) 9%, transparent)',
              }}
            />
          </div>
          <div
            className="relative z-1 grid size-full grid-cols-[184px_minmax(180px,427px)_minmax(57px,auto)] items-center"
            style={{
              opacity: contentHidden ? 0 : 1,
              transition: contentHidden ? 'opacity 0.08s ease-out' : 'opacity 0.2s ease-out',
            }}
          >
        <div data-pill-transport className="mr-2 flex items-center justify-between">
          <button
            className={toggle}
            aria-label="Shuffle"
            aria-pressed={shuffle}
            onClick={() => (setShufflePulse((n) => n + 1), toggleShuffle())}
          >
            <ShuffleIcon size={28} pulse={shufflePulse} />
          </button>
          <div className="flex items-center gap-1.5">
            <button
              className={transport}
              disabled={!hasTrack}
              aria-label="Previous"
              onClick={previous}
            >
              <BackwardIcon size={26} pulse={prevPulse} />
            </button>
            <button className={transport} disabled={!hasTrack} aria-label={loading ? 'Loading' : playing ? 'Pause' : 'Play'} onClick={togglePlay}>
              {loading ? <PillLoader size={22} /> : <PlayPauseIcon playing={playing} size={28} />}
            </button>
            <button
              className={transport}
              disabled={!hasTrack || !hasNext}
              aria-label="Next"
              onClick={next}
            >
              <ForwardIcon size={26} pulse={nextPulse} />
            </button>
          </div>
          <button
            className={toggle}
            aria-label={repeat === 'one' ? 'Repeat one' : repeat === 'all' ? 'Repeat all' : 'Repeat'}
            aria-pressed={repeat !== 'off'}
            onClick={() => (setRepeatPulse((n) => n + 1), cycleRepeat())}
          >
            {repeat === 'one' ? <RepeatOneIcon size={28} pulse={repeatPulse} /> : <RepeatIcon size={28} pulse={repeatPulse} />}
          </button>
        </div>

        <div className="h-full min-w-0 px-4">
          <Lcd />
        </div>

        <div
          className="group/actions relative flex items-center justify-end gap-[9px]"
          data-volume-open={volumeOpen || undefined}
          // A moment's grace: the level sits a few pixels from the speaker, and the
          // pointer crossing that gap (or overshooting the bar) shouldn't close it.
          onPointerEnter={() => {
            if (volumeHideTimerRef.current) {
              clearTimeout(volumeHideTimerRef.current);
              volumeHideTimerRef.current = null;
            }
          }}
          onPointerLeave={() => {
            if (volumeHideTimerRef.current) clearTimeout(volumeHideTimerRef.current);
            volumeHideTimerRef.current = setTimeout(() => {
              volumeHideTimerRef.current = null;
              setVolumeOpen(false);
            }, VOLUME_LEAVE_GRACE_MS);
          }}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setVolumeOpen(false);
          }}
        >
          <FavoriteButton videoId={videoId} className={fadingFavorite} />
          {track && <TrackMenu track={track} className={fading} placement="above-end" variant="now-playing" />}
          {/* Always here: the panel itself says whether this track has lyrics, and from where. */}
          <button className={fading} aria-label="Lyrics" aria-pressed={sidePanel === 'lyrics'} onClick={() => toggleSidePanel('lyrics')}>
            {sidePanel === 'lyrics' ? <LyricsActiveIcon size={18} /> : <LyricsIcon size={18} />}
          </button>
          <button
            className={fading}
            aria-label="Up Next"
            aria-pressed={sidePanel === 'up-next'}
            onClick={() => toggleSidePanel('up-next')}
          >
            <UpNextIcon size={18} />
          </button>
          {/* BitChord Connect: last before the volume, which must stay last for its slider to sit right. */}
          <DevicesButton className={fading} />
          <VolumeControl
            open={volumeOpen}
            onOpen={() => {
              if (volumeHideTimerRef.current) {
                clearTimeout(volumeHideTimerRef.current);
                volumeHideTimerRef.current = null;
              }
              setVolumeOpen(true);
            }}
            className={action}
          />
        </div>
          </div>
        </div>
      </div>
    </div>
  );
}
