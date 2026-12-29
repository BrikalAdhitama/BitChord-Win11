import { cachedLikeStatus, ensureLikeStatus, onLocalLike, toggleTrackLikedImperative } from '@/data/music/queries';
import { desktop, type MiniPlayerAction, type MiniPlayerPayload, type MiniPlayerThemePayload } from '@/desktop';
import { ytAuthSnapshot } from '@/extension/useYtAuth';
import { sizedArtwork } from '@/lib/artwork';
import { queryClient } from '@/lib/queryClient';
import { getPlayhead, onUserSeek, usePlayer } from '@/state/player';
import { useUi } from '@/state/ui';

function resolveMiniTheme(): MiniPlayerThemePayload {
  const ui = useUi.getState();
  const glassy = ui.fullScreenTheme === 'glassy';
  const activePalette =
    ui.theme === 'cover' ? (ui.coverPalette ?? ui.win11Palette) : ui.theme === 'win11' ? ui.win11Palette : null;

  if (activePalette) {
    return {
      bg: activePalette.chromeBg,
      cardBg: activePalette.cardBg,
      stroke: activePalette.stroke,
      accent: activePalette.accent,
      accentRgb: activePalette.accentRgb,
      accentOnFill: activePalette.accentOnFill,
      textPrimary: 'rgba(255, 255, 255, 0.94)',
      textSecondary: 'rgba(255, 255, 255, 0.62)',
      lightMode: false,
      glassy,
    };
  }

  const resolvedLight = document.documentElement.dataset.theme === 'light';
  if (resolvedLight) {
    return {
      bg: '#f5f5f7',
      cardBg: '#e8e8ed',
      stroke: 'rgba(0, 0, 0, 0.11)',
      accent: '#d60017',
      accentRgb: '214, 0, 23',
      accentOnFill: '#ffffff',
      textPrimary: 'rgba(0, 0, 0, 0.88)',
      textSecondary: 'rgba(0, 0, 0, 0.56)',
      lightMode: true,
      glassy,
    };
  }

  return {
    bg: '#1c1c1e',
    cardBg: '#27272a',
    stroke: 'rgba(255, 255, 255, 0.12)',
    accent: '#fa586a',
    accentRgb: '250, 88, 106',
    accentOnFill: '#ffffff',
    textPrimary: 'rgba(255, 255, 255, 0.94)',
    textSecondary: 'rgba(255, 255, 255, 0.62)',
    lightMode: false,
    glassy,
  };
}

function buildPayload(): MiniPlayerPayload {
  const s = usePlayer.getState();
  const np = s.nowPlaying;
  const currentTrack = s.queue[s.index]?.track;
  const explicit = Boolean(currentTrack && currentTrack.videoId === np?.videoId ? currentTrack.explicit : false);
  const videoId = np?.videoId ?? null;
  const canLike = Boolean(videoId && ytAuthSnapshot().signedIn);
  const liked = canLike && videoId ? cachedLikeStatus(videoId) === 'LIKE' : false;
  const playhead = getPlayhead();
  const durationSec = np?.durationSec ?? 0;
  const positionSec = np ? Math.max(0, Math.min(durationSec || 86400, playhead?.sec ?? 0)) : 0;
  const hasNext = s.index + 1 < s.queue.length || s.repeat !== 'off' || (s.autoplay && s.index >= 0);

  return {
    hasTrack: np !== null,
    playing: s.status === 'playing',
    loading: s.status === 'loading' || s.status === 'buffering',
    hasNext,
    title: np?.title ?? null,
    artist: np?.artist ?? null,
    artworkUrl: np?.artworkUrl ? sizedArtwork(np.artworkUrl, 240) : null,
    explicit,
    canLike,
    liked,
    positionSec,
    durationSec,
    volume: s.volume,
    muted: s.muted,
    theme: resolveMiniTheme(),
  };
}

function handleAction(action: MiniPlayerAction): void {
  const player = usePlayer.getState();
  switch (action.type) {
    case 'togglePlay':
      player.togglePlay();
      break;
    case 'previous':
      player.previous();
      break;
    case 'next':
      player.next();
      break;
    case 'seek':
      player.seek(action.sec);
      break;
    case 'setVolume':
      if (player.muted && action.volume > 0) player.toggleMute();
      player.setVolume(action.volume);
      break;
    case 'toggleMute':
      player.toggleMute();
      break;
    case 'toggleLike': {
      const videoId = player.nowPlaying?.videoId;
      if (videoId) void toggleTrackLikedImperative(videoId);
      break;
    }
  }
}

/**
 * Synchronizes playback metadata, live playhead, volume, and active Win11/Cover Art
 * matte palette with the floating always-on-top Mini Player window.
 */
export function startMiniPlayerSync(): () => void {
  const api = desktop?.miniPlayer;
  if (!api) return () => {};

  let miniOpen = false;
  let tickTimer: ReturnType<typeof setInterval> | null = null;

  const push = () => {
    api.update(buildPayload());
  };

  const syncTicker = () => {
    const playing = usePlayer.getState().status === 'playing';
    if (miniOpen && playing) {
      if (!tickTimer) {
        tickTimer = setInterval(push, 1000);
      }
    } else if (tickTimer) {
      clearInterval(tickTimer);
      tickTimer = null;
    }
  };

  const warmLikeForCurrent = () => {
    if (!miniOpen) return;
    const videoId = usePlayer.getState().nowPlaying?.videoId;
    if (!videoId || !ytAuthSnapshot().signedIn) return;
    if (cachedLikeStatus(videoId) !== undefined) return;
    void ensureLikeStatus(videoId).then(() => push());
  };

  void api.state().then((vis) => {
    miniOpen = Boolean(vis?.open);
    push();
    warmLikeForCurrent();
    syncTicker();
  });

  const offVisibility = api.onVisibilityChange((vis) => {
    miniOpen = vis.open;
    if (miniOpen) {
      push();
      warmLikeForCurrent();
    }
    syncTicker();
  });

  const offAction = api.onAction((action) => {
    handleAction(action);
    push();
  });

  const offLike = onLocalLike((videoId) => {
    if (usePlayer.getState().nowPlaying?.videoId === videoId) push();
  });

  const offQueryCache = queryClient.getQueryCache().subscribe((event) => {
    const key = event.query.queryKey;
    if (key[0] === 'music' && key[1] === 'like') {
      if (key[2] === usePlayer.getState().nowPlaying?.videoId) push();
    } else if (key[0] === 'yt-auth') {
      push();
      warmLikeForCurrent();
    }
  });

  const offPlayer = usePlayer.subscribe((s, prev) => {
    if (
      s.status !== prev.status ||
      s.nowPlaying?.videoId !== prev.nowPlaying?.videoId ||
      s.nowPlaying?.title !== prev.nowPlaying?.title ||
      s.nowPlaying?.artist !== prev.nowPlaying?.artist ||
      s.nowPlaying?.artworkUrl !== prev.nowPlaying?.artworkUrl ||
      s.nowPlaying?.durationSec !== prev.nowPlaying?.durationSec ||
      s.volume !== prev.volume ||
      s.muted !== prev.muted ||
      s.index !== prev.index ||
      s.queue.length !== prev.queue.length ||
      s.repeat !== prev.repeat ||
      s.autoplay !== prev.autoplay
    ) {
      push();
      if (s.nowPlaying?.videoId !== prev.nowPlaying?.videoId) warmLikeForCurrent();
      syncTicker();
    }
  });

  const offUi = useUi.subscribe((s, prev) => {
    if (
      s.theme !== prev.theme ||
      s.fullScreenTheme !== prev.fullScreenTheme ||
      s.win11Palette !== prev.win11Palette ||
      s.coverPalette !== prev.coverPalette
    ) {
      push();
    }
  });

  const offSeek = onUserSeek(() => {
    push();
  });

  return () => {
    if (tickTimer) clearInterval(tickTimer);
    offVisibility();
    offAction();
    offLike();
    offQueryCache();
    offPlayer();
    offUi();
    offSeek();
  };
}
