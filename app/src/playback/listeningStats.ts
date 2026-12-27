import { desktop, type PlayStatEvent, type StatsStoreData } from '@/desktop';
import { queryClient } from '@/lib/queryClient';
import { usePlayer } from '@/state/player';

export const listeningStatsKey = ['desktop', 'listening-stats'] as const;
const LOCAL_FALLBACK_KEY = 'bitchord:listening-stats-v1';
const MIN_RECORD_SEC = 25;

function readFallback(): StatsStoreData {
  try {
    const raw = localStorage.getItem(LOCAL_FALLBACK_KEY);
    if (!raw) return { version: 1, events: [] };
    const parsed = JSON.parse(raw) as Partial<StatsStoreData>;
    return { version: 1, events: Array.isArray(parsed.events) ? parsed.events : [] };
  } catch {
    return { version: 1, events: [] };
  }
}

export async function fetchListeningStats(): Promise<StatsStoreData> {
  if (desktop?.stats) {
    return (await desktop.stats.get()) ?? { version: 1, events: [] };
  }
  return readFallback();
}

export async function clearListeningStats(): Promise<void> {
  if (desktop?.stats) {
    await desktop.stats.clear();
  } else {
    localStorage.removeItem(LOCAL_FALLBACK_KEY);
  }
  queryClient.setQueryData<StatsStoreData>(listeningStatsKey, { version: 1, events: [] });
}

async function persistPlayEvent(ev: PlayStatEvent): Promise<void> {
  if (desktop?.stats) {
    await desktop.stats.record(ev).catch(() => false);
  } else {
    const cur = readFallback();
    cur.events.push(ev);
    if (cur.events.length > 5000) cur.events.splice(0, cur.events.length - 5000);
    try {
      localStorage.setItem(LOCAL_FALLBACK_KEY, JSON.stringify(cur));
    } catch {
      // Ignore quota errors.
    }
  }
  queryClient.setQueryData<StatsStoreData>(listeningStatsKey, (prev) =>
    prev ? { version: 1, events: [...prev.events, ev] } : { version: 1, events: [ev] },
  );
}

interface ActiveSession {
  videoId: string;
  title: string;
  artist: string;
  album: string | null;
  artworkUrl: string | null;
  durationSec: number;
  listenedSec: number;
  lastTickMs: number | null;
  recorded: boolean;
}

/**
 * Privately tracks active listening duration locally (never sent anywhere)
 * and records a play once >= 25s (or >= 50% of a short track) has been listened.
 */
export function startListeningStatsTracker(): () => void {
  let session: ActiveSession | null = null;

  const accumulate = (now: number) => {
    if (!session || session.lastTickMs === null) return;
    const deltaSec = (now - session.lastTickMs) / 1000;
    if (deltaSec > 0 && deltaSec < 15) {
      session.listenedSec += deltaSec;
    }
    session.lastTickMs = now;
  };

  const flushSession = () => {
    if (!session || session.recorded) return;
    accumulate(Date.now());
    const minRequired = session.durationSec > 0 ? Math.min(MIN_RECORD_SEC, Math.max(10, session.durationSec * 0.5)) : MIN_RECORD_SEC;
    if (session.listenedSec >= minRequired) {
      session.recorded = true;
      const ev: PlayStatEvent = {
        videoId: session.videoId,
        title: session.title,
        artist: session.artist || 'Unknown Artist',
        album: session.album,
        artworkUrl: session.artworkUrl,
        listenedSec: Math.round(session.listenedSec),
        durationSec: Math.round(session.durationSec),
        timestampMs: Date.now(),
      };
      void persistPlayEvent(ev);
    }
  };

  const syncFromPlayer = () => {
    const state = usePlayer.getState();
    const np = state.nowPlaying;
    const now = Date.now();
    const playing = state.status === 'playing' && !state.muted;

    if (!np) {
      flushSession();
      session = null;
      return;
    }

    if (!session || session.videoId !== np.videoId) {
      flushSession();
      const entry = state.queue[state.index]?.track;
      const album = entry && entry.videoId === np.videoId ? (entry.album?.name ?? null) : null;
      session = {
        videoId: np.videoId,
        title: np.title || 'Unknown Track',
        artist: np.artist || 'Unknown Artist',
        album,
        artworkUrl: np.artworkUrl,
        durationSec: np.durationSec || 0,
        listenedSec: 0,
        lastTickMs: playing ? now : null,
        recorded: false,
      };
      return;
    }

    // Keep metadata updated once stream resolves title/duration.
    if (np.title) session.title = np.title;
    if (np.artist) session.artist = np.artist;
    if (np.artworkUrl) session.artworkUrl = np.artworkUrl;
    if (np.durationSec > 0) session.durationSec = np.durationSec;

    if (playing) {
      if (session.lastTickMs === null) session.lastTickMs = now;
      else accumulate(now);
    } else if (session.lastTickMs !== null) {
      accumulate(now);
      session.lastTickMs = null;
    }
  };

  syncFromPlayer();
  const unsub = usePlayer.subscribe(syncFromPlayer);
  const ticker = setInterval(() => {
    const state = usePlayer.getState();
    if (session && state.status === 'playing' && !state.muted) {
      accumulate(Date.now());
    }
  }, 5000);

  const onUnload = () => flushSession();
  window.addEventListener('beforeunload', onUnload);

  return () => {
    flushSession();
    clearInterval(ticker);
    window.removeEventListener('beforeunload', onUnload);
    unsub();
  };
}
