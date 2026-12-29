import { useQuery } from '@tanstack/react-query';
import { BarChart3, Clock, Disc3, Download, Flame, Music2, Play, Trash2, Users } from 'lucide-react';
import { useMemo, useState } from 'react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { PageHeader } from '@/components/PageHeader';
import { sizedArtwork } from '@/lib/artwork';
import {
  clearListeningStats,
  fetchListeningStats,
  listeningStatsKey,
} from '@/playback/listeningStats';
import {
  aggregateListeningStats,
  type ListeningSummary,
  type StatsRange,
  type TopSongStat,
} from '@/playback/statsEngine';
import { usePlayer } from '@/state/player';
import { useUi } from '@/state/ui';

const RANGE_OPTIONS: { value: StatsRange; label: string }[] = [
  { value: '7d', label: '7 Days' },
  { value: '30d', label: '30 Days' },
  { value: 'all', label: 'All Time' },
];

function formatDurationHuman(totalSec: number): string {
  const mins = Math.round(totalSec / 60);
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

function formatHourRange(hour: number): string {
  const pad = (n: number) => String(n % 24).padStart(2, '0');
  return `${pad(hour)}:00 – ${pad(hour + 1)}:00`;
}

/** Draws a crisp 1080×1350 matte Wrapped summary poster on Canvas and saves it as PNG. */
function exportWrappedPng(summary: ListeningSummary, range: StatsRange, accentHex: string, chromeBg: string): void {
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Matte layered dark background tinted with active Win11 / Cover Art accent
  const bgGrad = ctx.createLinearGradient(0, 0, W, H);
  bgGrad.addColorStop(0, chromeBg || '#1e1c24');
  bgGrad.addColorStop(1, '#121216');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // Subtle top matte radial glow
  const glow = ctx.createRadialGradient(W * 0.8, 120, 40, W * 0.8, 120, 620);
  glow.addColorStop(0, `${accentHex}38`);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // Inner frame
  ctx.strokeStyle = 'rgba(255,255,255,0.09)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(48, 48, W - 96, H - 96, 28);
  ctx.stroke();

  const rangeLabel = range === '7d' ? 'LAST 7 DAYS' : range === '30d' ? 'LAST 30 DAYS' : 'ALL TIME';

  // Header badge
  ctx.fillStyle = accentHex;
  ctx.font = '700 22px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(`BITCHORD WIN11  ·  ${rangeLabel}`, 92, 124);

  ctx.fillStyle = '#f5f5f7';
  ctx.font = '700 62px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('Listening Wrapped', 92, 200);

  ctx.fillStyle = 'rgba(255,255,255,0.62)';
  ctx.font = '500 26px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(`${summary.persona}  ·  Peak around ${formatHourRange(summary.peakHour)}`, 92, 246);

  // 4 KPI Cards
  const kpis = [
    { label: 'TIME LISTENED', value: formatDurationHuman(summary.totalSec) },
    { label: 'TRACKS PLAYED', value: String(summary.totalPlays) },
    { label: 'ARTISTS', value: String(summary.uniqueArtists) },
    { label: 'DAY STREAK', value: `${summary.currentStreakDays}d` },
  ];
  const cardW = (W - 184 - 48) / 4;
  kpis.forEach((kpi, idx) => {
    const x = 92 + idx * (cardW + 16);
    const y = 296;
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    ctx.beginPath();
    ctx.roundRect(x, y, cardW, 134, 18);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.font = '600 16px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(kpi.label, x + 22, y + 42);

    ctx.fillStyle = '#ffffff';
    ctx.font = '700 40px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(kpi.value, x + 22, y + 100);
  });

  // Top 5 Songs
  ctx.fillStyle = accentHex;
  ctx.font = '700 22px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('TOP TRACKS', 92, 502);

  const top5Songs = summary.topSongs.slice(0, 5);
  top5Songs.forEach((song, i) => {
    const y = 528 + i * 74;
    ctx.fillStyle = 'rgba(255,255,255,0.04)';
    ctx.beginPath();
    ctx.roundRect(92, y, W - 184, 62, 14);
    ctx.fill();

    ctx.fillStyle = accentHex;
    ctx.font = '700 24px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(`${i + 1}`, 116, y + 40);

    const title = song.title.length > 36 ? `${song.title.slice(0, 35)}…` : song.title;
    ctx.fillStyle = '#ffffff';
    ctx.font = '600 24px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(title, 158, y + 32);

    const artist = song.artist.length > 44 ? `${song.artist.slice(0, 43)}…` : song.artist;
    ctx.fillStyle = 'rgba(255,255,255,0.58)';
    ctx.font = '500 18px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(artist, 158, y + 54);

    ctx.fillStyle = 'rgba(255,255,255,0.72)';
    ctx.font = '600 20px "Segoe UI", system-ui, sans-serif';
    const playsLabel = `${song.plays}×`;
    const tw = ctx.measureText(playsLabel).width;
    ctx.fillText(playsLabel, W - 116 - tw, y + 38);
  });

  // Top 5 Artists
  ctx.fillStyle = accentHex;
  ctx.font = '700 22px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('TOP ARTISTS', 92, 954);

  const top5Artists = summary.topArtists.slice(0, 5);
  const maxArtistSec = Math.max(1, ...top5Artists.map((a) => a.totalSec));
  top5Artists.forEach((artist, i) => {
    const y = 982 + i * 52;
    ctx.fillStyle = '#ffffff';
    ctx.font = '600 22px "Segoe UI", system-ui, sans-serif';
    const name = artist.name.length > 24 ? `${artist.name.slice(0, 23)}…` : artist.name;
    ctx.fillText(`${i + 1}.  ${name}`, 92, y + 24);

    const barX = 480;
    const barW = 410;
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.beginPath();
    ctx.roundRect(barX, y + 8, barW, 18, 9);
    ctx.fill();

    ctx.fillStyle = accentHex;
    ctx.beginPath();
    ctx.roundRect(barX, y + 8, Math.max(18, (artist.totalSec / maxArtistSec) * barW), 18, 9);
    ctx.fill();

    ctx.fillStyle = 'rgba(255,255,255,0.68)';
    ctx.font = '600 19px "Segoe UI", system-ui, sans-serif';
    const dur = formatDurationHuman(artist.totalSec);
    const dw = ctx.measureText(dur).width;
    ctx.fillText(dur, W - 92 - dw, y + 24);
  });

  // Footer
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.font = '500 20px "Segoe UI", system-ui, sans-serif';
  const dateStr = new Date().toISOString().slice(0, 10);
  ctx.fillText(`BitChord Win11 Edition by BrikalAdhitama  ·  100% Local & Private  ·  ${dateStr}`, 92, H - 78);

  const link = document.createElement('a');
  link.download = `BitChord-Wrapped-${dateStr}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}

export default function StatsPage() {
  const [range, setRange] = useState<StatsRange>('30d');
  const [confirmClear, setConfirmClear] = useState(false);
  const query = useQuery({
    queryKey: listeningStatsKey,
    queryFn: fetchListeningStats,
    staleTime: 10_000,
  });

  const theme = useUi((s) => s.theme);
  const win11Palette = useUi((s) => s.win11Palette);
  const coverPalette = useUi((s) => s.coverPalette);
  const activePalette = theme === 'cover' ? (coverPalette ?? win11Palette) : theme === 'win11' ? win11Palette : null;

  const events = query.data?.events ?? [];
  const summary = useMemo(() => aggregateListeningStats(events, range), [events, range]);

  const maxSongPlays = Math.max(1, ...summary.topSongs.map((s) => s.plays));
  const maxArtistSec = Math.max(1, ...summary.topArtists.map((a) => a.totalSec));
  const maxHourMin = Math.max(1, ...summary.hourlyMinutes);
  const maxDayMin = Math.max(1, ...summary.dailyActivity.map((d) => d.minutes));

  const playTopSong = (song: TopSongStat) => {
    usePlayer.getState().playTrack(
      {
        videoId: song.videoId,
        title: song.title,
        artists: [{ name: song.artist, id: null }],
        album: song.album ? { name: song.album, id: null } : null,
        durationSec: null,
        explicit: false,
        thumbnail: song.artworkUrl,
        index: null,
        plays: null,
      },
      { title: 'Listening Stats', type: 'other' },
    );
  };

  const cardClass =
    'bc-glass-card rounded-[10px] border border-[var(--win-stroke,rgba(255,255,255,0.08))] bg-[var(--win-card-bg,rgba(255,255,255,0.04))] p-4';

  return (
    <div className="mx-auto max-w-[1040px] pb-12">
      <div className="flex flex-wrap items-end justify-between gap-4 pr-(--body-gutter)">
        <PageHeader title="Listening Stats" />
        <div className="flex flex-wrap items-center gap-2 pb-1">
          <div className="bc-glass-pill-rail inline-flex items-center gap-0.5 rounded-pill bg-quaternary p-[3px]" role="radiogroup" aria-label="Timeframe">
            {RANGE_OPTIONS.map((opt) => {
              const active = range === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setRange(opt.value)}
                  className={`rounded-pill px-3 py-1 type-callout-emphasized transition-colors ${
                    active ? 'bc-glass-pill-active bg-page text-primary shadow-[0_1px_4px_rgb(0_0_0/0.22)]' : 'text-secondary hover:text-primary'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          {summary.totalPlays > 0 && (
            <>
              <button
                type="button"
                onClick={() =>
                  exportWrappedPng(
                    summary,
                    range,
                    activePalette?.accent ?? '#d99f77',
                    activePalette?.chromeBg ?? '#1c1c1e',
                  )
                }
                className="inline-flex h-8 items-center gap-1.5 rounded-pill bg-key px-3.5 type-callout-emphasized text-[var(--button-pill-color,#fff)] transition-opacity hover:opacity-90"
              >
                <Download size={14} />
                <span>Export Wrapped PNG</span>
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="grid size-8 place-items-center rounded-pill bg-quinary text-secondary transition-colors hover:bg-quaternary hover:text-destructive"
                title="Clear local listening stats"
                aria-label="Clear local listening stats"
              >
                <Trash2 size={14} />
              </button>
            </>
          )}
        </div>
      </div>

      <div className="mt-4 flex flex-col gap-4 px-(--body-gutter)">
        {/* 100% private local note + persona */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-secondary type-callout">
          <span>100% local &amp; private on this PC — every song listened for ≥ 25 seconds is recorded automatically.</span>
          {summary.totalPlays > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded-pill bg-key/15 px-3 py-0.5 type-callout-emphasized text-key">
              <Flame size={13} />
              <span>{summary.persona} · Peak {formatHourRange(summary.peakHour)}</span>
            </span>
          )}
        </div>

        {/* KPI Summary Grid */}
        <section className="grid grid-cols-4 gap-3 max-md:grid-cols-2" aria-label="Summary metrics">
          <div className={cardClass}>
            <div className="flex items-center gap-2 text-secondary type-callout">
              <Clock size={14} className="text-key" />
              <span>Time Listened</span>
            </div>
            <p className="mt-2 type-title-1-emphasized tabular-nums text-primary">{formatDurationHuman(summary.totalSec)}</p>
            <p className="mt-0.5 type-footnote text-tertiary">{summary.totalMinutes.toLocaleString()} minutes</p>
          </div>
          <div className={cardClass}>
            <div className="flex items-center gap-2 text-secondary type-callout">
              <Music2 size={14} className="text-key" />
              <span>Tracks Played</span>
            </div>
            <p className="mt-2 type-title-1-emphasized tabular-nums text-primary">{summary.totalPlays.toLocaleString()}</p>
            <p className="mt-0.5 type-footnote text-tertiary">{summary.uniqueSongs.toLocaleString()} unique songs</p>
          </div>
          <div className={cardClass}>
            <div className="flex items-center gap-2 text-secondary type-callout">
              <Users size={14} className="text-key" />
              <span>Artists</span>
            </div>
            <p className="mt-2 type-title-1-emphasized tabular-nums text-primary">{summary.uniqueArtists.toLocaleString()}</p>
            <p className="mt-0.5 type-footnote text-tertiary">
              {summary.topArtists[0] ? `Top: ${summary.topArtists[0].name}` : 'Start listening'}
            </p>
          </div>
          <div className={cardClass}>
            <div className="flex items-center gap-2 text-secondary type-callout">
              <Flame size={14} className="text-key" />
              <span>Listening Streak</span>
            </div>
            <p className="mt-2 type-title-1-emphasized tabular-nums text-primary">
              {summary.currentStreakDays} {summary.currentStreakDays === 1 ? 'day' : 'days'}
            </p>
            <p className="mt-0.5 type-footnote text-tertiary">Best: {summary.longestStreakDays} days</p>
          </div>
        </section>

        {summary.totalPlays === 0 ? (
          <div className={`${cardClass} flex flex-col items-center justify-center py-14 text-center`}>
            <BarChart3 size={34} className="text-tertiary" />
            <h2 className="mt-3 type-title-2-emphasized text-primary">No listening data yet</h2>
            <p className="mt-1 max-w-[380px] type-body text-secondary">
              Play a few tracks in BitChord and your personal Top Songs, Top Artists, listening rhythm, and Wrapped card will build right here automatically.
            </p>
          </div>
        ) : (
          <>
            {/* Top Songs + Top Artists */}
            <div className="grid grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] gap-4 max-lg:grid-cols-1">
              <section className={cardClass} aria-label="Top Songs">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="type-title-3-emphasized text-primary">Top Songs</h2>
                  <span className="type-footnote text-tertiary">Click any track to play</span>
                </div>
                <ul className="flex flex-col gap-1.5">
                  {summary.topSongs.map((song, idx) => (
                    <li key={song.videoId}>
                      <button
                        type="button"
                        onClick={() => playTopSong(song)}
                        className="group flex w-full items-center gap-3 rounded-[8px] px-2 py-1.5 text-left transition-colors hover:bg-quinary"
                      >
                        <span className="w-5 text-center type-callout-emphasized tabular-nums text-tertiary group-hover:text-key">
                          {idx + 1}
                        </span>
                        <div className="relative size-10 flex-none overflow-hidden rounded-[6px] bg-joe">
                          {song.artworkUrl ? (
                            <img
                              src={sizedArtwork(song.artworkUrl, 48)}
                              alt=""
                              referrerPolicy="no-referrer"
                              className="size-full object-cover"
                            />
                          ) : (
                            <div className="grid size-full place-items-center text-tertiary">
                              <Disc3 size={18} />
                            </div>
                          )}
                          <span className="absolute inset-0 grid place-items-center bg-black/50 text-white opacity-0 transition-opacity group-hover:opacity-100">
                            <Play size={14} fill="currentColor" />
                          </span>
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate type-body-emphasized text-primary">{song.title}</p>
                          <p className="truncate type-footnote text-secondary">{song.artist}</p>
                          <div className="mt-1 h-[3px] w-full overflow-hidden rounded-full bg-quinary">
                            <div
                              className="h-full rounded-full bg-key"
                              style={{ width: `${Math.max(8, (song.plays / maxSongPlays) * 100)}%` }}
                            />
                          </div>
                        </div>
                        <div className="flex-none text-right tabular-nums">
                          <p className="type-callout-emphasized text-primary">{song.plays}×</p>
                          <p className="type-footnote text-tertiary">{formatDurationHuman(song.totalSec)}</p>
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>

              <section className={cardClass} aria-label="Top Artists">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="type-title-3-emphasized text-primary">Top Artists</h2>
                  <span className="type-footnote text-tertiary">By listening time</span>
                </div>
                <ul className="flex flex-col gap-2.5">
                  {summary.topArtists.map((artist, idx) => (
                    <li key={artist.name} className="flex items-center gap-3">
                      <span className="w-5 text-center type-callout-emphasized tabular-nums text-tertiary">{idx + 1}</span>
                      <div className="size-9 flex-none overflow-hidden rounded-full bg-joe">
                        {artist.artworkUrl ? (
                          <img
                            src={sizedArtwork(artist.artworkUrl, 40)}
                            alt=""
                            referrerPolicy="no-referrer"
                            className="size-full object-cover"
                          />
                        ) : (
                          <div className="grid size-full place-items-center type-callout-emphasized text-secondary">
                            {artist.name.slice(0, 1).toUpperCase()}
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="truncate type-body-emphasized text-primary">{artist.name}</span>
                          <span className="flex-none type-footnote tabular-nums text-secondary">
                            {formatDurationHuman(artist.totalSec)} · {artist.plays}×
                          </span>
                        </div>
                        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-quinary">
                          <div
                            className="h-full rounded-full bg-key transition-all duration-300"
                            style={{ width: `${Math.max(6, (artist.totalSec / maxArtistSec) * 100)}%` }}
                          />
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            </div>

            {/* Listening Rhythm (24h) + Last 14 Days */}
            <div className="grid grid-cols-2 gap-4 max-md:grid-cols-1">
              <section className={cardClass} aria-label="Listening Hours">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="type-title-3-emphasized text-primary">Listening Rhythm (24h)</h2>
                  <span className="type-footnote text-secondary">Peak: {formatHourRange(summary.peakHour)}</span>
                </div>
                <div className="flex h-[112px] items-end gap-1 pt-2">
                  {summary.hourlyMinutes.map((mins, hour) => {
                    const pct = mins > 0 ? Math.max(8, (mins / maxHourMin) * 100) : 3;
                    const isPeak = hour === summary.peakHour && mins > 0;
                    return (
                      <div
                        key={hour}
                        className="group relative flex h-full flex-1 flex-col items-center justify-end"
                        title={`${String(hour).padStart(2, '0')}:00 — ${mins} min`}
                      >
                        <div
                          className={`w-full rounded-t-[3px] transition-all ${
                            isPeak ? 'bg-key' : mins > 0 ? 'bg-key/55 group-hover:bg-key/85' : 'bg-quaternary'
                          }`}
                          style={{ height: `${pct}%` }}
                        />
                      </div>
                    );
                  })}
                </div>
                <div className="mt-1.5 flex justify-between type-[500_10px/13px] tabular-nums text-tertiary">
                  <span>00:00</span>
                  <span>06:00</span>
                  <span>12:00</span>
                  <span>18:00</span>
                  <span>23:00</span>
                </div>
              </section>

              <section className={cardClass} aria-label="Last 14 Days">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="type-title-3-emphasized text-primary">Last 14 Days</h2>
                  <span className="type-footnote text-secondary">Daily minutes</span>
                </div>
                <div className="flex h-[112px] items-end gap-1.5 pt-2">
                  {summary.dailyActivity.map((day) => {
                    const pct = day.minutes > 0 ? Math.max(8, (day.minutes / maxDayMin) * 100) : 3;
                    return (
                      <div
                        key={day.dateKey}
                        className="group flex h-full flex-1 flex-col items-center justify-end"
                        title={`${day.dateKey}: ${day.minutes} min (${day.plays} plays)`}
                      >
                        <div
                          className={`w-full rounded-t-[4px] transition-all ${
                            day.minutes > 0 ? 'bg-key/70 group-hover:bg-key' : 'bg-quaternary'
                          }`}
                          style={{ height: `${pct}%` }}
                        />
                      </div>
                    );
                  })}
                </div>
                <div className="mt-1.5 flex justify-between type-[500_10px/13px] tabular-nums text-tertiary">
                  <span>{summary.dailyActivity[0]?.label}</span>
                  <span>{summary.dailyActivity[6]?.label}</span>
                  <span>Today</span>
                </div>
              </section>
            </div>
          </>
        )}
      </div>

      {confirmClear && (
        <ConfirmDialog
          title="Clear Local Listening Stats?"
          confirmLabel="Clear Stats"
          onConfirm={() => {
            setConfirmClear(false);
            void clearListeningStats();
          }}
          onCancel={() => setConfirmClear(false)}
        >
          This erases your locally recorded play counts, streaks, and Wrapped history for this profile. Your YouTube Music history is untouched.
        </ConfirmDialog>
      )}
    </div>
  );
}
