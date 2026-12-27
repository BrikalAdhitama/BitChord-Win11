import { describe, expect, it } from 'vitest';
import type { PlayStatEvent } from '@/desktop';
import { aggregateListeningStats, computeStreaks, primaryArtistName } from './statsEngine';

const DAY_MS = 24 * 60 * 60 * 1000;

function ev(overrides: Partial<PlayStatEvent> = {}): PlayStatEvent {
  return {
    videoId: 'vid-1',
    title: 'In the Rain',
    artist: 'Dept, Kelsey Kuan',
    album: 'In the Rain',
    artworkUrl: null,
    listenedSec: 180,
    durationSec: 190,
    timestampMs: Date.UTC(2026, 11, 27, 14, 0, 0),
    ...overrides,
  };
}

describe('statsEngine', () => {
  it('extracts primary artist cleanly from collaboration credits', () => {
    expect(primaryArtistName('Dept, Kelsey Kuan')).toBe('Dept');
    expect(primaryArtistName('The Weeknd feat. JENNIE')).toBe('The Weeknd');
    expect(primaryArtistName('Tulus')).toBe('Tulus');
  });

  it('computes current and longest streaks accurately across consecutive days', () => {
    const now = Date.UTC(2026, 11, 27, 15, 0, 0);
    const events = [
      ev({ timestampMs: now - 10 * DAY_MS }),
      ev({ timestampMs: now - 9 * DAY_MS }),
      ev({ timestampMs: now - 8 * DAY_MS }),
      ev({ timestampMs: now - 7 * DAY_MS }),
      // gap
      ev({ timestampMs: now - 1 * DAY_MS }),
      ev({ timestampMs: now }),
    ];
    expect(computeStreaks(events, now)).toEqual({ current: 2, longest: 4 });
  });

  it('aggregates top songs, top artists, and range filters accurately', () => {
    const now = Date.UTC(2026, 11, 27, 15, 0, 0);
    const events = [
      ev({ videoId: 'a', title: 'Song A', artist: 'Tulus', listenedSec: 200, timestampMs: now - 2 * DAY_MS }),
      ev({ videoId: 'a', title: 'Song A', artist: 'Tulus', listenedSec: 200, timestampMs: now - 1 * DAY_MS }),
      ev({ videoId: 'b', title: 'Song B', artist: 'Dept', listenedSec: 180, timestampMs: now - 15 * DAY_MS }),
    ];
    const week = aggregateListeningStats(events, '7d', now);
    expect(week.totalPlays).toBe(2);
    expect(week.topSongs[0]?.title).toBe('Song A');
    expect(week.topArtists[0]?.name).toBe('Tulus');

    const all = aggregateListeningStats(events, 'all', now);
    expect(all.totalPlays).toBe(3);
    expect(all.uniqueArtists).toBe(2);
  });
});
