import { ipcMain } from 'electron';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { getActiveProfileDir } from './profiles';

export interface PlayStatEvent {
  videoId: string;
  title: string;
  artist: string;
  album: string | null;
  artworkUrl: string | null;
  listenedSec: number;
  durationSec: number;
  timestampMs: number;
}

export interface StatsStoreData {
  version: 1;
  events: PlayStatEvent[];
}

type FromPage = (event: { sender: Electron.WebContents; senderFrame?: Electron.WebFrameMain | null }) => boolean;

const MAX_EVENTS = 25_000;
let cache: StatsStoreData | null = null;
let flushTimer: ReturnType<typeof setTimeout> | null = null;

function statsFile(): string {
  return join(getActiveProfileDir(), 'listening-stats.json');
}

function sanitizeEvent(raw: unknown): PlayStatEvent | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<PlayStatEvent>;
  if (typeof r.videoId !== 'string' || !r.videoId.trim()) return null;
  if (typeof r.title !== 'string' || !r.title.trim()) return null;
  const listenedSec = Number(r.listenedSec);
  if (!Number.isFinite(listenedSec) || listenedSec < 5) return null;
  const durationSec = Number(r.durationSec);
  const timestampMs = Number(r.timestampMs);
  return {
    videoId: r.videoId.trim().slice(0, 64),
    title: r.title.trim().slice(0, 200),
    artist: typeof r.artist === 'string' && r.artist.trim() ? r.artist.trim().slice(0, 200) : 'Unknown Artist',
    album: typeof r.album === 'string' && r.album.trim() ? r.album.trim().slice(0, 200) : null,
    artworkUrl: typeof r.artworkUrl === 'string' && r.artworkUrl.trim() ? r.artworkUrl.trim().slice(0, 500) : null,
    listenedSec: Math.min(Math.round(listenedSec), 6 * 3600),
    durationSec: Number.isFinite(durationSec) && durationSec > 0 ? Math.round(durationSec) : 0,
    timestampMs: Number.isFinite(timestampMs) && timestampMs > 0 ? Math.round(timestampMs) : Date.now(),
  };
}

function loadStats(): StatsStoreData {
  if (cache) return cache;
  try {
    const file = statsFile();
    if (!existsSync(file)) {
      cache = { version: 1, events: [] };
      return cache;
    }
    const parsed = JSON.parse(readFileSync(file, 'utf8')) as Partial<StatsStoreData>;
    const events = Array.isArray(parsed.events)
      ? parsed.events.map(sanitizeEvent).filter((e): e is PlayStatEvent => e !== null).slice(-MAX_EVENTS)
      : [];
    cache = { version: 1, events };
    return cache;
  } catch {
    cache = { version: 1, events: [] };
    return cache;
  }
}

export function flushStats(): void {
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  if (!cache) return;
  try {
    const file = statsFile();
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(cache), 'utf8');
  } catch (error) {
    console.warn('BitChord: failed saving listening-stats.json', error);
  }
}

function scheduleFlush(): void {
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    flushStats();
  }, 1500);
  flushTimer.unref();
}

export function serveStats(fromPage: FromPage): void {
  ipcMain.handle('bitchord-stats:get', (event) => (fromPage(event) ? loadStats() : null));
  ipcMain.handle('bitchord-stats:record', (event, raw: unknown) => {
    if (!fromPage(event)) return false;
    const item = sanitizeEvent(raw);
    if (!item) return false;
    const data = loadStats();
    data.events.push(item);
    if (data.events.length > MAX_EVENTS) {
      data.events.splice(0, data.events.length - MAX_EVENTS);
    }
    scheduleFlush();
    return true;
  });
  ipcMain.handle('bitchord-stats:clear', (event) => {
    if (!fromPage(event)) return false;
    cache = { version: 1, events: [] };
    flushStats();
    return true;
  });
}
