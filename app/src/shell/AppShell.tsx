import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { resumeSession } from '@/party/listenTogether';
import { startPartySync } from '@/party/partySync';
import { startConnect } from '@/connect/session';
import { useDiscordPresence } from '@/playback/discordPresence';
import { startHistoryReporting } from '@/playback/historyReporting';
import { startLivePresence } from '@/playback/livePresence';
import { startScrobbling } from '@/playback/scrobbling';
import { Outlet, useNavigate } from 'react-router';
import { PrefetchLink } from '@/components/PrefetchLink';
import { config } from '@/config';
import { desktop } from '@/desktop';
import { useExtension } from '@/extension/useExtension';
import { isMobileBrowser } from '@/lib/platform';
import { sizedArtwork } from '@/lib/artwork';
import { usePlayer } from '@/state/player';
import { startWin11ThemeSync, useUi } from '@/state/ui';
import { startListeningStatsTracker } from '@/playback/listeningStats';
import { startCoverThemeSync } from './coverThemeSync';
import { startMiniPlayerSync } from './miniPlayerSync';
import { startTaskbarProgressSync } from './taskbarProgressSync';
import { startConfigSync } from '@/desktopConfigSync';
import { useDesktopPlaybackSync } from '@/desktopPlaybackSync';
import { useKeyboardShortcuts } from './useKeyboardShortcuts';
import { Banner, bannerButtonClass } from './Banner';
import { MobileTopBar } from './MobileTopBar';
import { PlayerBar } from './PlayerBar';
import { SidePanel } from './SidePanel';
import { Sidebar } from './Sidebar';
import { WindowControls } from './WindowControls';
import { AudioPipelineDialog } from './AudioPipelineDialog';
import { AutomixOverviewDialog } from './AutomixOverviewDialog';
import { SongInfoDialog } from './SongInfoDialog';
import { SoftwareUpdateHost } from './UpdateDialog';
import { Toaster } from '@/components/Toaster';
import { FullScreenPlayer } from './fullScreenLoader';
import { useRouteMemoryAndScroll } from './navigationMemory';

const mobile = isMobileBrowser();
const isWinChrome = desktop?.platform === 'win32' || desktop?.platform === 'linux';

/**
 * The app frame (report §1): glass sidebar, the scrolling page, the floating
 * player pill, the side panel, and the bottom band when there is one.
 */
/** Soft ambient blurred artwork + accent backdrop active only in full-app Glassy mode. */
function AppGlassyBackdrop() {
  const artworkUrl = usePlayer((s) => s.nowPlaying?.artworkUrl ?? null);
  const theme = useUi((s) => s.theme);
  const isLight =
    theme === 'light' ||
    (theme === 'system' && typeof window !== 'undefined' && !window.matchMedia('(prefers-color-scheme: dark)').matches);

  return (
    <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden" aria-hidden="true">
      {/* Ambient multi-point accent glow so glass chrome always refracts rich depth even while idle */}
      <div
        className="absolute inset-0"
        style={{
          background: isLight
            ? 'radial-gradient(68% 60% at 14% 8%, color-mix(in srgb, var(--keyColor) 26%, transparent), transparent 68%), radial-gradient(60% 56% at 88% 18%, rgba(124, 152, 245, 0.24), transparent 70%), radial-gradient(65% 65% at 52% 96%, color-mix(in srgb, var(--keyColor) 18%, transparent), transparent 72%)'
            : 'radial-gradient(68% 62% at 12% 6%, color-mix(in srgb, var(--keyColor) 36%, transparent), transparent 68%), radial-gradient(58% 58% at 88% 16%, rgba(120, 140, 235, 0.22), transparent 70%), radial-gradient(72% 64% at 48% 100%, color-mix(in srgb, var(--keyColor) 24%, transparent), transparent 72%)',
        }}
      />
      {artworkUrl && (
        <img
          key={artworkUrl}
          src={sizedArtwork(artworkUrl, 160)}
          alt=""
          referrerPolicy="no-referrer"
          decoding="async"
          draggable={false}
          className={`absolute inset-0 size-full scale-125 object-cover blur-[78px] saturate-[1.55] transition-opacity duration-700 ease-out ${
            isLight ? 'opacity-28 brightness-[1.15]' : 'opacity-46 brightness-[0.72]'
          }`}
        />
      )}
      <div
        className="absolute inset-0"
        style={{
          background: isLight
            ? 'linear-gradient(180deg, rgba(248, 249, 253, 0.56) 0%, rgba(244, 246, 251, 0.68) 100%)'
            : 'linear-gradient(180deg, rgba(10, 11, 16, 0.34) 0%, rgba(10, 11, 16, 0.52) 100%)',
        }}
      />
    </div>
  );
}

/** Separate component so phase changes do not re-render the shell or active page. */
function FullScreenHost() {
  const mounted = useUi((s) => s.fullScreenPhase !== 'closed');
  if (!mounted) return null;
  return (
    <Suspense fallback={null}>
      <FullScreenPlayer />
    </Suspense>
  );
}
export function AppShell() {
  const navigate = useNavigate();
  useKeyboardShortcuts();
  useDiscordPresence();
  // Listen Together: pick a party back up after a reload, and keep the player in step with it.
  useEffect(() => {
    resumeSession();
    return startPartySync();
  }, []);
  // Plays into the account's YouTube Music history (Settings › Share Listening Activity).
  useEffect(() => startHistoryReporting(), []);
  // Desktop app: Last.fm, ListenBrainz and Resonance (Settings › Account & Integrations › Scrobbling).
  useEffect(() => startScrobbling(), []);
  // Counts this tab in the "listening now" figure beside the phone and PC apps.
  useEffect(() => startLivePresence(), []);
  // Desktop app: mirror settings into the user's Music folder config file.
  useEffect(() => startConfigSync(), []);
  // Desktop app: live Windows 11 Desktop Accent theme & dynamic icon sync.
  useEffect(() => startWin11ThemeSync(), []);
  // Adaptive Cover Art theme mode: matte palette & icon sync from playing artwork.
  useEffect(() => startCoverThemeSync(), []);
  // Windows taskbar live song playback progress bar.
  useEffect(() => startTaskbarProgressSync(), []);
  // Floating always-on-top Mini Player live playback, seek, volume & theme sync.
  useEffect(() => startMiniPlayerSync(), []);
  // Local private listening statistics & Wrapped tracker.
  useEffect(() => startListeningStatsTracker(), []);
  // Desktop app: BitChord Connect, phones running BitChord on this network.
  useEffect(() => startConnect(), []);
  // Desktop app: persist & restore last played track + timestamp (local or YouTube account).
  useDesktopPlaybackSync(navigate);
  const extension = useExtension();
  const bannerDismissed = useUi((s) => s.installBannerDismissed);
  const dismissBanner = useUi((s) => s.dismissInstallBanner);
  const fullScreen = useUi((s) => s.fullScreen);
  const glassy = useUi((s) => s.fullScreenTheme === 'glassy');
  const [fullScreenMounted, setFullScreenMounted] = useState(fullScreen);
  if (fullScreen && !fullScreenMounted) setFullScreenMounted(true);
  useEffect(() => { if (!fullScreen) setFullScreenMounted(false); }, [fullScreen]);


  const scrollRef = useRef<HTMLElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  useRouteMemoryAndScroll(scrollRef, contentRef);

  // Scale and dim the underlying page imperatively while the full-screen player or a modal is open.
  const canvasRef = useRef<HTMLDivElement>(null);
  const depthRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const apply = (phase: string, modalDepth: number) => {
      const canvas = canvasRef.current;
      const depth = depthRef.current;
      if (!canvas || !depth) return;
      const pushedBack = phase === 'open' || modalDepth > 0;
      const depthActive = phase !== 'closed' || modalDepth > 0;
      canvas.classList.toggle('bg-black', depthActive);
      depth.style.transition = pushedBack
        ? 'transform 0.48s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.36s ease-out'
        : 'transform 0.42s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.32s ease-out';
      depth.style.transform = pushedBack ? 'translate3d(0, 0, 0) scale(0.92)' : 'translate3d(0, 0, 0) scale(1)';
      depth.style.opacity = pushedBack ? '0.55' : '1';
      depth.style.borderRadius = depthActive ? '22px' : '0px';
    };
    const init = useUi.getState();
    apply(init.fullScreenPhase, init.modalDepth);
    return useUi.subscribe((s, prev) => {
      if (s.fullScreenPhase !== prev.fullScreenPhase || s.modalDepth !== prev.modalDepth) {
        apply(s.fullScreenPhase, s.modalDepth);
      }
    });
  }, []);

  let banner = null;
  if (mobile) {
    banner = (
      <Banner
        title="BitChord is better in the app."
        detail="Phone browsers can’t run the BitChord extension. The Android app has everything."
        action={
          <a className={bannerButtonClass} href={config.androidAppUrl} target="_blank" rel="noreferrer">
            Get the App
          </a>
        }
      />
    );
  } else if (extension.state === 'missing' && !bannerDismissed) {
    banner = (
      <Banner
        title="Play YouTube Music with the BitChord extension."
        detail="Playback, YouTube Music sign-in, Spotify and Discord need the extension. Addons and lyrics work without it."
        action={
          <PrefetchLink className={bannerButtonClass} to="/extension">
            Get the Extension
          </PrefetchLink>
        }
        onDismiss={dismissBanner}
      />
    );
  }

  return (
    <div className="grid h-full grid-rows-[minmax(0,1fr)_auto]">
      {/* Frameless window drag region for non-Windows desktop builds (Windows embeds drag + controls in PlayerBar). */}
      {config.desktop && !isWinChrome && (
        <div
          className="fixed inset-x-0 top-0 z-(--z-web-chrome) h-8"
          style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
        />
      )}
      {!isWinChrome && <WindowControls />}
      <div ref={canvasRef} className="relative min-h-0 overflow-hidden">
        <div
          ref={depthRef}
          className={`absolute inset-0 origin-center overflow-hidden [contain:strict] ${
            isWinChrome ? 'bg-[var(--win-chrome-bg,var(--pageBG))]' : 'bg-page'
          }`}
          style={{
            transform: 'translate3d(0, 0, 0) scale(1)',
            opacity: 1,
            borderRadius: '0px',
            willChange: 'transform, opacity',
          }}
        >
          {glassy && <AppGlassyBackdrop />}
          <Sidebar />
          {!isWinChrome && <MobileTopBar />}
          <main
            ref={scrollRef}
            id="scrollable-page"
            className={
              isWinChrome
                ? glassy
                  ? 'absolute top-(--win-topbar-height,52px) right-0 bottom-0 left-(--web-navigation-width) z-[1] overflow-x-hidden overflow-y-auto overscroll-contain rounded-tl-[12px] border-t border-l border-white/16 bg-[color-mix(in_srgb,var(--win-content-top,var(--pageBG))_44%,transparent)] shadow-[inset_1px_1px_0_rgba(255,255,255,0.14)] [backdrop-filter:blur(18px)_saturate(155%)] will-change-[scroll-position] [contain:strict] [scrollbar-gutter:stable] data-tint:bg-(--page-tint) data-tint:bg-none data-tint:transition-[background-color] data-tint:duration-300 data-tint:ease-in'
                  : 'absolute top-(--win-topbar-height,52px) right-0 bottom-0 left-(--web-navigation-width) overflow-x-hidden overflow-y-auto overscroll-contain rounded-tl-[10px] border-t border-l border-[var(--win-stroke,rgba(255,255,255,0.08))] bg-[linear-gradient(180deg,var(--win-content-top,var(--pageBG)),var(--win-content-bottom,var(--pageBG)))] will-change-[scroll-position] [contain:strict] [scrollbar-gutter:stable] data-tint:bg-(--page-tint) data-tint:bg-none data-tint:transition-[background-color] data-tint:duration-300 data-tint:ease-in'
                : glassy
                  ? 'absolute inset-0 z-[1] overflow-x-hidden overflow-y-auto overscroll-contain bg-transparent pl-(--web-navigation-width) will-change-[scroll-position] [contain:strict] [scrollbar-gutter:stable] data-tint:bg-(--page-tint) data-tint:transition-[background-color] data-tint:duration-300 data-tint:ease-in max-sm:pt-(--mobile-top-bar-height) max-sm:pl-0'
                  : 'absolute inset-0 overflow-x-hidden overflow-y-auto overscroll-contain pl-(--web-navigation-width) will-change-[scroll-position] [contain:strict] [scrollbar-gutter:stable] data-tint:bg-(--page-tint) data-tint:transition-[background-color] data-tint:duration-300 data-tint:ease-in max-sm:pt-(--mobile-top-bar-height) max-sm:pl-0'
            }
          >
            <div
              ref={contentRef}
              className={
                isWinChrome
                  ? 'min-h-full pb-12'
                  : 'min-h-full pb-[calc(var(--player-pill-height)+var(--player-bottom-offset)+40px)]'
              }
            >
              <Outlet />
            </div>
          </main>
          {/* Fade page tint out into the app background as it approaches and passes under the sidebar (non-Win11). */}
          {!isWinChrome && (
            <div
              className="pointer-events-none absolute inset-y-0 left-0 z-(--z-default) w-(--web-navigation-width) bg-[linear-gradient(90deg_in_oklab,var(--pageBG)_0%,var(--pageBG)_12%,color-mix(in_oklab,var(--pageBG)_99.0%,transparent)_17.5%,color-mix(in_oklab,var(--pageBG)_96.2%,transparent)_23.0%,color-mix(in_oklab,var(--pageBG)_91.6%,transparent)_28.5%,color-mix(in_oklab,var(--pageBG)_85.4%,transparent)_34.0%,color-mix(in_oklab,var(--pageBG)_77.8%,transparent)_39.5%,color-mix(in_oklab,var(--pageBG)_69.1%,transparent)_45.0%,color-mix(in_oklab,var(--pageBG)_59.8%,transparent)_50.5%,color-mix(in_oklab,var(--pageBG)_50.0%,transparent)_56.0%,color-mix(in_oklab,var(--pageBG)_40.2%,transparent)_61.5%,color-mix(in_oklab,var(--pageBG)_30.9%,transparent)_67.0%,color-mix(in_oklab,var(--pageBG)_22.2%,transparent)_72.5%,color-mix(in_oklab,var(--pageBG)_14.6%,transparent)_78.0%,color-mix(in_oklab,var(--pageBG)_8.4%,transparent)_83.5%,color-mix(in_oklab,var(--pageBG)_3.8%,transparent)_89.0%,color-mix(in_oklab,var(--pageBG)_1.0%,transparent)_94.5%,transparent_100%)] max-sm:hidden"
              aria-hidden="true"
            />
          )}
          <SidePanel />
        </div>
        <PlayerBar />
      </div>
      {banner}
<FullScreenHost />
      <AudioPipelineDialog />
      <AutomixOverviewDialog />
      <SongInfoDialog />
      {config.desktop && <SoftwareUpdateHost />}
      <Toaster />
    </div>
  );
}








