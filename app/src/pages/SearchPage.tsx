import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useSearchParams } from 'react-router';
import { searchAddons } from '@/addons/resolve';
import { addonName, ensureAddonsLoaded, useAddons } from '@/addons/store';
import { TrackList } from '@/components/music/TrackList';
import { CircleLockup, SquareLockup } from '@/components/music/Lockups';
import { config } from '@/config';
import type { MusicSearchFilter } from '@/data/music/api';
import type { Track } from '@/data/music/types';
import { PrefetchLink } from '@/components/PrefetchLink';
import { Artwork } from '@/components/music/Artwork';
import { CategoryTiles } from '@/components/music/CategoryTiles';
import { hrefFor } from '@/components/music/links';
import { playTrack, toTrack } from '@/components/music/play';
import { SearchField } from '@/components/music/SearchField';
import { Shelves } from '@/components/music/ShelfView';
import { TrackMenu } from '@/components/music/TrackMenu';
import { EmptyState, LoadError, NeedsExtension } from '@/components/music/States';
import { useCategories, useFilteredSearch, useSearch, useYouTubeReady } from '@/data/music/queries';
import type { MusicItem, SearchResults, Shelf } from '@/data/music/types';
import { isMusicItemCurrent, isTrackRowCurrent } from '@/components/music/nowPlayingMatch';
import { PlayingIndicator } from '@/components/music/PlayingIndicator';
import { SkeletonBlock, SkeletonLine } from '@/components/Skeleton';
import { ShelfSkeleton } from '@/skeletons/ShelfSkeleton';
import { usePlayer } from '@/state/player';
import { seeAllGrid } from './pageStyles';

const KIND_LABEL: Record<MusicItem['kind'], string> = {
  song: 'Song',
  video: 'Video',
  album: 'Album',
  playlist: 'Playlist',
  'spotify-playlist': 'Spotify Playlist',
  artist: 'Artist',
  episode: 'Episode',
  podcast: 'Podcast',
  unknown: '',
};

/** YouTube Music shelves — Songs lead right under Top Results, while Videos stay neatly at the bottom so no covers/MVs go missing. */
function shelvesFor(results: SearchResults): Shelf[] {
  const shelf = (title: string, items: MusicItem[], layout: Shelf['layout']): Shelf | null =>
    items.length ? { title, strapline: null, layout, items, seeAll: null } : null;
  return [
    shelf('Songs', results.songs, 'tracks'),
    shelf('Artists', results.artists, 'circle'),
    shelf('Albums', results.albums, 'square'),
    shelf('Playlists', results.playlists, 'square'),
    shelf('Videos', results.videos, 'video'),
  ].filter((s): s is Shelf => !!s);
}

const MUSIC_FILTERS: { value: MusicSearchFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'song', label: 'Songs' },
  { value: 'video', label: 'Videos' },
  { value: 'album', label: 'Albums' },
  { value: 'artist', label: 'Artists' },
  { value: 'playlist', label: 'Playlists' },
];

function parseFilter(raw: string | null): MusicSearchFilter {
  return raw === 'song' || raw === 'video' || raw === 'album' || raw === 'artist' || raw === 'playlist' ? raw : 'all';
}

const sectionTitle = 'mx-(--body-gutter) mt-3 type-title-2-emphasized';
// Top Results: 3 columns, gap 20px; 118px cards with 90px artwork.
const topGrid =
  'mx-(--body-gutter) mt-3 mb-8 grid grid-cols-3 gap-5 max-lg:grid-cols-2 max-[607px]:grid-cols-[minmax(0,1fr)] max-[607px]:gap-1';
// The card is a relative box and the play/link layer fills it: a playable
// item's track menu is a sibling over the card's bottom-right corner, because a
// button can't be nested inside the card's own link or button.
const topCard = 'bc-glass-card group/top relative rounded-[10px] border border-transparent bg-quinary hover:bg-quaternary';
const top =
  'grid min-h-[118px] w-full grid-cols-[90px_minmax(0,1fr)] items-center gap-x-3.5 px-3 py-3.5 text-left';
const topMenu =
  'absolute right-2 bottom-2 z-3 grid size-7 place-items-center rounded-full text-key opacity-0 transition-opacity duration-100 ease-in group-hover/top:opacity-100 focus-visible:opacity-100 hover:bg-quinary data-open:opacity-100';
const topText = 'flex min-w-0 flex-col gap-0.5';

function TopResult({ item }: { item: MusicItem }) {
  const href = hrefFor(item);
  const playable = item.kind === 'song' || item.kind === 'video';
  const current = usePlayer((s) => {
    const activeSource = s.nowPlaying ? (s.queue[s.index]?.source ?? null) : null;
    if (isMusicItemCurrent(s.nowPlaying?.videoId, activeSource, item, s.nowPlaying?.aliasVideoIds)) return true;
    return playable
      ? isTrackRowCurrent(s.nowPlaying, activeSource, {
          videoId: item.id,
          title: item.title,
          artists: item.artists,
          durationSec: item.durationSec,
        })
      : false;
  });
  const playing = usePlayer((s) => current && (s.status === 'playing' || s.status === 'buffering'));
  const body = (
    <>
      <div className="relative w-[90px]">
        <Artwork
          src={item.thumbnail}
          displayWidth={90}
          aspect={item.wide ? 16 / 9 : 1}
          radius={item.kind === 'artist' ? '50%' : 'var(--radius-artwork-small)'}
        />
        {current && (
          <PlayingIndicator
            playing={playing}
            className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2"
          />
        )}
      </div>
      <div className={playable ? `${topText} pr-9` : topText}>
        <span className="line-clamp-2 type-title-3">{item.title}</span>
        <span className="truncate type-callout text-secondary">
          {[KIND_LABEL[item.kind], item.kind === 'artist' ? null : item.artists.map((a) => a.name).join(', ')].filter(Boolean).join(' · ')}
        </span>
      </div>
    </>
  );
  return (
    <div className={topCard}>
      {href ? (
        <PrefetchLink to={href} className={top}>
          {body}
        </PrefetchLink>
      ) : (
        <button className={top} onClick={() => playTrack(item)}>
          {body}
        </button>
      )}
      {playable && <TrackMenu track={toTrack(item)} className={topMenu} />}
    </div>
  );
}

function ResultsSkeleton() {
  return (
    <div aria-busy="true">
      <div className={sectionTitle}>
        <SkeletonLine lineHeight={22} fontSize={17} width={130} />
      </div>
      <div className={topGrid} aria-hidden="true">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className={`${topCard} ${top}`}>
            <SkeletonBlock width={90} height={90} radius="var(--radius-artwork-small)" />
            <div className={topText}>
              <SkeletonLine lineHeight={20} fontSize={15} width="70%" />
              <SkeletonLine lineHeight={15} fontSize={12} width="40%" />
            </div>
          </div>
        ))}
      </div>
      <ShelfSkeleton kind="circle" />
      <ShelfSkeleton kind="square" />
    </div>
  );
}

function FilteredResults({ query, filter }: { query: string; filter: Exclude<MusicSearchFilter, 'all'> }) {
  const search = useFilteredSearch(query, filter);
  if (search.isError) return <LoadError error={search.error} onRetry={() => void search.refetch()} />;
  if (!search.data) return <ResultsSkeleton />;
  const items = search.data;
  if (!items.length) {
    return <EmptyState title="No Results" detail={`No YouTube Music ${filter}s found for “${query}”.`} />;
  }
  if (filter === 'song' || filter === 'video') {
    const tracks = items.map((item) => toTrack(item));
    return (
      <section aria-label={filter === 'song' ? 'Songs' : 'Videos'} className="mt-3">
        <TrackList tracks={tracks} variant="playlist" source={{ title: `Search: ${query}`, type: 'search' }} />
      </section>
    );
  }
  return (
    <section aria-label={filter} className="mt-4">
      <ul className={seeAllGrid}>
        {items.map((item) => (
          <li key={item.id}>
            {filter === 'artist' ? <CircleLockup item={item} /> : <SquareLockup item={item} frame={1} />}
          </li>
        ))}
      </ul>
    </section>
  );
}

function AllResults({ query }: { query: string }) {
  const search = useSearch(query);
  if (search.isError) return <LoadError error={search.error} onRetry={() => void search.refetch()} />;
  if (!search.data) return <ResultsSkeleton />;
  const results = search.data;
  const shelves = shelvesFor(results);
  if (!results.top.length && !shelves.length) {
    return <EmptyState title="No Results" detail={`Try a new search for something other than “${query}”.`} />;
  }
  return (
    <>
      {results.top.length > 0 && (
        <section aria-label="Top Results">
          <h2 className={sectionTitle}>Top Results</h2>
          <div className={topGrid}>
            {results.top.map((item) => (
              <TopResult key={item.id} item={item} />
            ))}
          </div>
        </section>
      )}
      <Shelves shelves={shelves} />
    </>
  );
}

function Results({ query, filter }: { query: string; filter: MusicSearchFilter }) {
  return filter === 'all' ? <AllResults query={query} /> : <FilteredResults query={query} filter={filter} />;
}

function Landing() {
  const categories = useCategories();
  if (categories.isError) return <LoadError error={categories.error} onRetry={() => void categories.refetch()} />;
  if (!categories.data) {
    return (
      <div className="mx-(--body-gutter) mt-[46px] mb-8 grid grid-cols-4 gap-5" aria-busy="true">
        {Array.from({ length: 12 }, (_, i) => (
          <SkeletonBlock key={i} aspectRatio="16 / 9" radius="var(--radius-artwork-large)" />
        ))}
      </div>
    );
  }
  return <CategoryTiles groups={categories.data.map((g) => ({ ...g, title: g.title || 'Browse Categories' }))} />;
}

/**
 * The enabled addons' rows for [query], played as they are (the phone's Addons
 * search). Each addon's rows in its own order, addons in theirs.
 */
function AddonResults({ query }: { query: string }) {
  const results = useQuery({
    queryKey: ['addons', 'search', query],
    queryFn: () => searchAddons(query),
    staleTime: 5 * 60_000,
  });
  if (results.isError) return <LoadError error={results.error} onRetry={() => void results.refetch()} />;
  if (!results.data) return <ResultsSkeleton />;
  if (!results.data.length) {
    return <EmptyState title="No Results" detail={`None of your addons has anything for “${query}”.`} />;
  }
  const tracks: Track[] = results.data.map(({ key, row, source }) => ({
    videoId: key,
    title: row.title,
    artists: row.artist ? [{ name: row.artist, id: null }] : [{ name: addonName(source), id: null }],
    album: row.album ? { name: row.album, id: null } : null,
    durationSec: row.durationSec,
    explicit: false,
    thumbnail: row.artwork,
    index: null,
    plays: [addonName(source), row.isHiRes ? 'Hi-Res' : row.audioQuality].filter(Boolean).join(' · ') || null,
  }));
  return (
    <section aria-label="Addon results" className="mt-3">
      <TrackList tracks={tracks} variant="playlist" source={{ title: `Addons: ${query}`, type: 'search' }} />
    </section>
  );
}

const scopeButton =
  'rounded-[7px] px-3 py-[3px] type-callout-emphasized text-secondary aria-pressed:bg-segmented-selected aria-pressed:text-primary aria-pressed:shadow-[0_1px_3px_rgb(0_0_0/0.12)]';

/** YouTube Music vs Addons scope + pure YT Music category filter pills (All / Songs / Albums / Artists / Playlists). */
function SearchControls({
  scope,
  filter,
  showFilters,
  onScopeChange,
  onFilterChange,
}: {
  scope: 'music' | 'addons';
  filter: MusicSearchFilter;
  showFilters: boolean;
  onScopeChange: (scope: 'music' | 'addons') => void;
  onFilterChange: (filter: MusicSearchFilter) => void;
}) {
  const anyAddon = useAddons((s) => s.sources.some((x) => x.enabled));
  useEffect(() => void ensureAddonsLoaded(), []);
  const showScope = config.desktop && anyAddon;
  if (!showScope && !showFilters) return null;
  return (
    <div className="mx-(--body-gutter) mt-1 flex flex-wrap items-center gap-2.5">
      {showScope && (
        <div className="inline-flex gap-0.5 rounded-[9px] bg-segmented p-0.5" role="group" aria-label="Search in">
          <button className={scopeButton} aria-pressed={scope === 'music'} onClick={() => onScopeChange('music')}>
            YouTube Music
          </button>
          <button className={scopeButton} aria-pressed={scope === 'addons'} onClick={() => onScopeChange('addons')}>
            Addons
          </button>
        </div>
      )}
      {scope === 'music' && showFilters && (
        <div className="inline-flex flex-wrap gap-1 rounded-[9px] bg-segmented p-0.5" role="group" aria-label="Filter music results">
          {MUSIC_FILTERS.map((opt) => (
            <button
              key={opt.value}
              className={scopeButton}
              aria-pressed={filter === opt.value}
              onClick={() => onFilterChange(opt.value)}
            >
              {opt.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Search (report §6): a sticky bar with the field, then categories or pure YouTube Music results. */
export default function SearchPage() {
  const { missing } = useYouTubeReady();
  const [params, setParams] = useSearchParams();
  const query = params.get('q') ?? '';
  const scope = config.desktop && params.get('in') === 'addons' ? 'addons' : 'music';
  const filter = parseFilter(params.get('filter'));
  const setSearch = (q: string, nextScope = scope, nextFilter = filter) =>
    setParams({
      ...(q ? { q } : {}),
      ...(nextScope === 'addons' ? { in: 'addons' } : {}),
      ...(nextScope === 'music' && nextFilter !== 'all' ? { filter: nextFilter } : {}),
    });

  return (
    <>
      {/*
        The sticky scope bar holding the field (report §6: 62px, padding 12px 0). Its glass sits on
        a layer behind it, not on the bar: an element with a backdrop-filter is a backdrop root, so
        the suggestions inside it could only blur the bar itself and showed the page underneath unblurred.
      */}
      <div className="sticky top-0 z-[calc(var(--z-default)+5)] flex justify-center px-(--body-gutter) py-3 before:absolute before:inset-0 before:-z-1 before:bg-header-material before:[backdrop-filter:saturate(180%)_blur(20px)]">
        <SearchField initial={query} onSearch={(q) => setSearch(q)} />
      </div>
      <SearchControls
        scope={scope}
        filter={filter}
        showFilters={query.trim().length > 0}
        onScopeChange={(next) => setSearch(query, next, filter)}
        onFilterChange={(next) => setSearch(query, scope, next)}
      />
      {scope === 'addons' ? (
        query ? (
          <AddonResults query={query} />
        ) : (
          <EmptyState title="Search Your Addons" detail="Songs straight from your addons, in the quality they offer." />
        )
      ) : missing ? (
        <NeedsExtension what="and search YouTube Music" />
      ) : query ? (
        <Results query={query} filter={filter} />
      ) : (
        <Landing />
      )}
    </>
  );
}
