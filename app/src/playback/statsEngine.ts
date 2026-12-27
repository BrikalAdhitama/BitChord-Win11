import type { PlayStatEvent } from '@/desktop';

export type StatsRange = '7d' | '30d' | 'all';

export interface TopSongStat {
  videoId: string;
  title: string;
  artist: string;
  album: string | null;
  artworkUrl: string | null;
  plays: number;
  totalSec: number;
}

export interface TopArtistStat {
  name: string;
  plays: number;
  totalSec: number;
  artworkUrl: string | null;
}

export interface DailyActivityPoint {
  dateKey: string;
  label: string;
  minutes: number;
  plays: number;
}

export interface ListeningSummary {
  totalSec: number;
  totalMinutes: number;
  totalPlays: number;
  uniqueSongs: number;
  uniqueArtists: number;
  currentStreakDays: number;
  longestStreakDays: number;
  topSongs: TopSongStat[];
  topArtists: TopArtistStat[];
  hourlyMinutes: number[];
  peakHour: number;
  persona: string;
  dailyActivity: DailyActivityPoint[];
}

function dayKey(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function parseDayKeyUtc(key: string): number {
  const [y, m, d] = key.split('-').map(Number);
  return Date.UTC(y!, (m ?? 1) - 1, d ?? 1);
}

/** Splits collaboration bylines cleanly so primary artist credit gets accurate counts. */
export function primaryArtistName(raw: string): string {
  const cleaned = raw.trim();
  if (!cleaned) return 'Unknown Artist';
  const split = cleaned.split(/\s*(?:,|&|\bfeat\.?\b|\bft\.?\b|•|·)\s*/i)[0]?.trim();
  return split || cleaned;
}

export function listenerPersonaForHour(hour: number): string {
  if (hour >= 5 && hour < 11) return 'Early Bird';
  if (hour >= 11 && hour < 17) return 'Daytime Flow';
  if (hour >= 17 && hour < 22) return 'Evening Chill';
  return 'Night Owl';
}

export function computeStreaks(events: readonly PlayStatEvent[], nowMs = Date.now()): { current: number; longest: number } {
  if (!events.length) return { current: 0, longest: 0 };
  const days = [...new Set(events.map((e) => dayKey(e.timestampMs)))].sort();
  if (!days.length) return { current: 0, longest: 0 };

  const DAY_MS = 24 * 60 * 60 * 1000;
  let longest = 1;
  let run = 1;
  for (let i = 1; i < days.length; i++) {
    const diff = Math.round((parseDayKeyUtc(days[i]!) - parseDayKeyUtc(days[i - 1]!)) / DAY_MS);
    if (diff === 1) {
      run++;
      if (run > longest) longest = run;
    } else if (diff > 1) {
      run = 1;
    }
  }

  const todayKey = dayKey(nowMs);
  const yesterdayKey = dayKey(nowMs - DAY_MS);
  const lastDay = days[days.length - 1]!;
  if (lastDay !== todayKey && lastDay !== yesterdayKey) {
    return { current: 0, longest };
  }

  let current = 1;
  for (let i = days.length - 2; i >= 0; i--) {
    const diff = Math.round((parseDayKeyUtc(days[i + 1]!) - parseDayKeyUtc(days[i]!)) / DAY_MS);
    if (diff === 1) current++;
    else break;
  }
  return { current, longest };
}

export function aggregateListeningStats(
  allEvents: readonly PlayStatEvent[],
  range: StatsRange,
  nowMs = Date.now(),
): ListeningSummary {
  const cutoff =
    range === '7d'
      ? nowMs - 7 * 24 * 60 * 60 * 1000
      : range === '30d'
        ? nowMs - 30 * 24 * 60 * 60 * 1000
        : 0;
  const events = cutoff > 0 ? allEvents.filter((e) => e.timestampMs >= cutoff) : allEvents;

  const songMap = new Map<string, TopSongStat>();
  const artistMap = new Map<string, TopArtistStat>();
  const hourlySec = new Array<number>(24).fill(0);
  const dailyMap = new Map<string, { sec: number; plays: number }>();

  let totalSec = 0;
  for (const ev of events) {
    totalSec += ev.listenedSec;
    const hour = new Date(ev.timestampMs).getHours();
    hourlySec[hour] = (hourlySec[hour] ?? 0) + ev.listenedSec;

    const dk = dayKey(ev.timestampMs);
    const dEntry = dailyMap.get(dk) ?? { sec: 0, plays: 0 };
    dEntry.sec += ev.listenedSec;
    dEntry.plays += 1;
    dailyMap.set(dk, dEntry);

    const existingSong = songMap.get(ev.videoId);
    if (existingSong) {
      existingSong.plays += 1;
      existingSong.totalSec += ev.listenedSec;
      if (!existingSong.artworkUrl && ev.artworkUrl) existingSong.artworkUrl = ev.artworkUrl;
    } else {
      songMap.set(ev.videoId, {
        videoId: ev.videoId,
        title: ev.title,
        artist: ev.artist,
        album: ev.album,
        artworkUrl: ev.artworkUrl,
        plays: 1,
        totalSec: ev.listenedSec,
      });
    }

    const artistName = primaryArtistName(ev.artist);
    const artistKey = artistName.toLowerCase();
    const existingArtist = artistMap.get(artistKey);
    if (existingArtist) {
      existingArtist.plays += 1;
      existingArtist.totalSec += ev.listenedSec;
      if (!existingArtist.artworkUrl && ev.artworkUrl) existingArtist.artworkUrl = ev.artworkUrl;
    } else {
      artistMap.set(artistKey, {
        name: artistName,
        plays: 1,
        totalSec: ev.listenedSec,
        artworkUrl: ev.artworkUrl,
      });
    }
  }

  const topSongs = [...songMap.values()]
    .sort((a, b) => b.plays - a.plays || b.totalSec - a.totalSec)
    .slice(0, 10);
  const topArtists = [...artistMap.values()]
    .sort((a, b) => b.totalSec - a.totalSec || b.plays - a.plays)
    .slice(0, 8);

  const hourlyMinutes = hourlySec.map((s) => Math.round((s / 60) * 10) / 10);
  let peakHour = 20;
  let peakVal = -1;
  for (let h = 0; h < 24; h++) {
    if (hourlySec[h]! > peakVal) {
      peakVal = hourlySec[h]!;
      peakHour = h;
    }
  }

  // Build last 14 days activity series
  const DAY_MS = 24 * 60 * 60 * 1000;
  const dailyActivity: DailyActivityPoint[] = [];
  for (let offset = 13; offset >= 0; offset--) {
    const ts = nowMs - offset * DAY_MS;
    const dk = dayKey(ts);
    const d = new Date(ts);
    const rec = dailyMap.get(dk);
    dailyActivity.push({
      dateKey: dk,
      label: `${d.getDate()}/${d.getMonth() + 1}`,
      minutes: rec ? Math.round(rec.sec / 60) : 0,
      plays: rec?.plays ?? 0,
    });
  }

  // Streaks always reflect full listening history.
  const streaks = computeStreaks(allEvents, nowMs);

  return {
    totalSec,
    totalMinutes: Math.round(totalSec / 60),
    totalPlays: events.length,
    uniqueSongs: songMap.size,
    uniqueArtists: artistMap.size,
    currentStreakDays: streaks.current,
    longestStreakDays: streaks.longest,
    topSongs,
    topArtists,
    hourlyMinutes,
    peakHour,
    persona: listenerPersonaForHour(peakHour),
    dailyActivity,
  };
}
