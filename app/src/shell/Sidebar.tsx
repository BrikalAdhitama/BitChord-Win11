import { ArrowUpRight, BarChart3, CircleArrowDown, ListMusic, Search, Settings, X } from 'lucide-react';
import { useEffect, useState, type CSSProperties, type MouseEvent } from 'react';
import { MdOutlineExtension } from 'react-icons/md';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { PrefetchLink, PrefetchNavLink } from '@/components/PrefetchLink';
import { LogoMark } from '@/components/icons/LogoMark';
import {
  AlbumsIcon,
  AllPlaylistsIcon,
  ArtistsIcon,
  DownloadsNavIcon,
  HomeIcon,
  MadeForYouIcon,
  NewIcon,
  RecentlyAddedIcon,
  SearchIcon,
  SongsIcon,
  type NavIconProps,
} from '@/components/icons/NavIcons';
import { Artwork } from '@/components/music/Artwork';
import { hrefFor } from '@/components/music/links';
import { isQueueSourceCurrent } from '@/components/music/nowPlayingMatch';
import { PlayingIndicator } from '@/components/music/PlayingIndicator';
import { config } from '@/config';
import { desktop } from '@/desktop';
import { LIBRARY_SECTIONS, type LibrarySection } from '@/data/music/library';
import { useLibraryPlaylists, useSignedIn } from '@/data/music/queries';
import { useSpotifyPlaylists } from '@/data/spotify/queries';
import { useExtensionUpdate } from '@/extension/useExtensionUpdate';
import { useSpotifySignedIn } from '@/extension/useSpotifyAuth';
import { usePlayer } from '@/state/player';
import { useUi } from '@/state/ui';
import { AccountButton } from './AccountButton';
import { openUpdateDialog, useSoftwareUpdate } from './softwareUpdate';
import {
  getLastNonSettingsHref,
  getLastSearchHref,
  isSettingsPath,
  scrollPageToTop,
} from './navigationMemory';

interface NavItem {
  to: string;
  label: string;
  Icon: (props: NavIconProps) => React.ReactNode;
}

const PRIMARY: NavItem[] = [
  { to: '/search', label: 'Search', Icon: SearchIcon },
  { to: '/home', label: 'Home', Icon: HomeIcon },
  { to: '/new', label: 'New', Icon: NewIcon },
];

const LIBRARY_ICONS: Record<Exclude<LibrarySection, 'playlists'>, NavItem['Icon']> = {
  recent: RecentlyAddedIcon,
  artists: ArtistsIcon,
  albums: AlbumsIcon,
  songs: SongsIcon,
  'made-for-you': MadeForYouIcon,
};

function StatsNavIcon({ size = 18 }: NavIconProps) {
  return <BarChart3 size={size} strokeWidth={1.85} />;
}

const LIBRARY: NavItem[] = [
  ...(Object.keys(LIBRARY_ICONS) as (keyof typeof LIBRARY_ICONS)[]).map((section) => ({
    to: `/library/${section}`,
    label: LIBRARY_SECTIONS[section].title,
    Icon: LIBRARY_ICONS[section],
  })),
  { to: '/downloads', label: 'Downloads', Icon: DownloadsNavIcon },
  { to: '/stats', label: 'Stats', Icon: StatsNavIcon },
];

const DOWNLOADS_ONLY: NavItem[] = [
  { to: '/downloads', label: 'Downloads', Icon: DownloadsNavIcon },
  { to: '/stats', label: 'Stats', Icon: StatsNavIcon },
];

const isWinChrome = desktop?.platform === 'win32' || desktop?.platform === 'linux';

// A sidebar row; NavLink sets aria-current on the page's own row.
const item = isWinChrome
  ? "bc-sidebar-item group relative flex h-8 items-center gap-2.5 mb-0.5 px-2.5 py-1 rounded-[6px] type-body text-secondary transition-[background-color,color,box-shadow] duration-150 hover:bg-quinary hover:text-primary aria-[current=page]:bg-nav-selected aria-[current=page]:text-primary aria-[current=page]:font-semibold aria-[current=page]:before:content-[''] aria-[current=page]:before:absolute aria-[current=page]:before:left-0 aria-[current=page]:before:top-1.5 aria-[current=page]:before:bottom-1.5 aria-[current=page]:before:w-[3px] aria-[current=page]:before:rounded-full aria-[current=page]:before:bg-key"
  : 'bc-sidebar-item group flex h-9 items-center gap-2.5 mb-0.5 px-2.5 py-1 rounded-[11px] type-body-reduced text-primary transition-[background-color,box-shadow] duration-150 hover:bg-quinary aria-[current=page]:bg-[color-mix(in_srgb,var(--systemPrimary)_10%,transparent)]';
// Apple's glyphs, drawn at 24px (their 24-unit box), or crisp 20px in Windows 11 Edition.
const icon = isWinChrome
  ? 'inline-grid size-5 flex-none place-items-center transition-colors duration-150 [color:var(--artist-icon,var(--systemSecondary))] group-hover:text-primary group-aria-[current=page]:[color:var(--artist-icon,var(--keyColor))]'
  : 'inline-grid size-6 flex-none place-items-center transition-colors duration-200 [color:var(--artist-icon,var(--systemPrimary))] group-aria-[current=page]:[color:var(--artist-icon,var(--keyColor))]';
const navLabel = 'min-w-0 truncate';
// Section headers ("LIBRARY", "PLAYLISTS", "SPOTIFY").
const sectionHeader = isWinChrome
  ? 'mt-4 mb-1 px-2.5 text-[10.5px] font-semibold tracking-[0.06em] uppercase text-tertiary'
  : 'mt-4 px-2 py-1 type-callout-emphasized text-secondary';
const list = 'flex flex-col';

/** Windows 11 Edition quick search input pinned at the top of the sidebar (Ctrl+F). */
function SidebarSearchInput({ onNavigate }: { onNavigate: () => void }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const urlQuery = location.pathname === '/search' ? (params.get('q') ?? '') : '';
  const [draft, setDraft] = useState(urlQuery);

  useEffect(() => {
    setDraft(urlQuery);
  }, [urlQuery]);

  const submit = (value: string) => {
    const trimmed = value.trim();
    navigate(trimmed ? `/search?q=${encodeURIComponent(trimmed)}` : '/search');
    onNavigate();
  };

  return (
    <form
      role="search"
      className="px-2.5 pt-1 pb-2.5"
      onSubmit={(e) => {
        e.preventDefault();
        submit(draft);
      }}
    >
      <div className="bc-glass-input relative flex h-8 items-center gap-2 rounded-[8px] border border-[var(--win-stroke,rgba(255,255,255,0.1))] bg-[var(--win-input-bg,rgba(255,255,255,0.055))] px-2.5 transition-colors focus-within:border-key/70">
        <Search size={13} className="flex-none text-tertiary" aria-hidden="true" />
        <input
          type="search"
          value={draft}
          onChange={(e) => {
            const next = e.currentTarget.value;
            setDraft(next);
            if (location.pathname === '/search') {
              navigate(next.trim() ? `/search?q=${encodeURIComponent(next.trim())}` : '/search', { replace: true });
            }
          }}
          placeholder="Search"
          aria-label="Search music"
          spellCheck={false}
          className="min-w-0 flex-1 appearance-none border-0 bg-transparent p-0 outline-none type-callout text-primary placeholder:text-tertiary [&::-webkit-search-cancel-button]:hidden"
        />
        {draft ? (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => {
              setDraft('');
              if (location.pathname === '/search') navigate('/search', { replace: true });
            }}
            className="grid size-4 flex-none place-items-center rounded-full text-tertiary hover:text-primary"
          >
            <X size={11} />
          </button>
        ) : (
          <kbd className="flex-none rounded-[4px] border border-white/10 bg-white/[0.06] px-1.5 py-0.5 font-sans text-[10px] leading-none text-tertiary">
            Ctrl F
          </kbd>
        )}
      </div>
    </form>
  );
}

function SectionNavLink({
  to,
  end,
  className,
  onNavigate,
  children,
}: {
  to: string;
  end?: boolean;
  className: string;
  onNavigate: () => void;
  children: React.ReactNode;
}) {
  const location = useLocation();
  const target = to === '/search' && location.pathname !== '/search' ? getLastSearchHref() : to;
  const targetPath = target.split(/[?#]/)[0] ?? target;
  const sameHref = `${location.pathname}${location.search}` === target;

  return (
    <PrefetchNavLink
      to={target}
      end={end}
      state={{ restoreScroll: true }}
      className={className}
      onClick={(e: MouseEvent<HTMLAnchorElement>) => {
        if (sameHref) {
          e.preventDefault();
          scrollPageToTop();
          if (targetPath === '/search') {
            document.querySelector<HTMLInputElement>('main input[type="search"]')?.focus();
          }
        }
        onNavigate();
      }}
    >
      {children}
    </PrefetchNavLink>
  );
}

function NavList({ items, onNavigate }: { items: NavItem[]; onNavigate: () => void }) {
  return (
    <ul className={list}>
      {items.map(({ to, label, Icon }) => (
        <li key={to}>
          <SectionNavLink to={to} className={item} onNavigate={onNavigate}>
            <Icon size={isWinChrome ? 20 : 24} className={icon} />
            <span className={navLabel}>{label}</span>
          </SectionNavLink>
        </li>
      ))}
    </ul>
  );
}

/** Library and Playlists (report §1), once YouTube requests are made as the user. */
function LibraryNav({ onNavigate }: { onNavigate: () => void }) {
  const playlists = useLibraryPlaylists();
  const activeSource = usePlayer((s) => (s.nowPlaying ? (s.queue[s.index]?.source ?? null) : null));
  const playing = usePlayer((s) => s.status === 'playing' || s.status === 'buffering');
  return (
    <>
      <h2 className={sectionHeader}>Library</h2>
      <NavList items={LIBRARY} onNavigate={onNavigate} />
      <h2 className={sectionHeader}>Playlists</h2>
      <ul className={list}>
        <li>
          <SectionNavLink to="/library/playlists" className={item} onNavigate={onNavigate}>
            <AllPlaylistsIcon size={24} className={icon} />
            <span className={navLabel}>{LIBRARY_SECTIONS.playlists.title}</span>
          </SectionNavLink>
        </li>
        {playlists.data?.map((playlist) => {
          const isCurrent = isQueueSourceCurrent(activeSource, 'playlist', playlist.id);
          return (
            <li key={playlist.id}>
              <SectionNavLink to={hrefFor(playlist) ?? '/library/playlists'} className={item} onNavigate={onNavigate}>
                <span className={playlist.thumbnail ? 'size-6 flex-none overflow-hidden rounded-[6px]' : icon}>
                  {playlist.thumbnail ? (
                    <Artwork src={playlist.thumbnail} displayWidth={48} radius="6px" />
                  ) : (
                    <ListMusic size={17} strokeWidth={1.8} />
                  )}
                </span>
                <span className={navLabel}>{playlist.title}</span>
                {isCurrent && (
                  <PlayingIndicator
                    playing={playing}
                    plate={false}
                    className="ml-auto shrink-0 [color:var(--artist-icon,var(--keyColor))]"
                  />
                )}
              </SectionNavLink>
            </li>
          );
        })}
      </ul>
    </>
  );
}

/** Spotify's playlists, once the extension can read them as the user (prompt §7.1). */
function SpotifyNav({ onNavigate }: { onNavigate: () => void }) {
  const playlists = useSpotifyPlaylists();
  const activeSource = usePlayer((s) => (s.nowPlaying ? (s.queue[s.index]?.source ?? null) : null));
  const playing = usePlayer((s) => s.status === 'playing' || s.status === 'buffering');
  return (
    <>
      <h2 className={sectionHeader}>Spotify</h2>
      <ul className={list}>
        <li>
          <SectionNavLink to="/spotify" end className={item} onNavigate={onNavigate}>
            <AllPlaylistsIcon size={24} className={icon} />
            <span className={navLabel}>All Spotify Playlists</span>
          </SectionNavLink>
        </li>
        {playlists.data?.map((playlist) => {
          const isCurrent = isQueueSourceCurrent(activeSource, 'spotify-playlist', playlist.id);
          return (
            <li key={playlist.id}>
              <SectionNavLink to={`/spotify/playlist/${encodeURIComponent(playlist.id)}`} className={item} onNavigate={onNavigate}>
                <span className={icon}>
                  <ListMusic size={17} strokeWidth={1.8} />
                </span>
                <span className={navLabel}>{playlist.name}</span>
                {isCurrent && (
                  <PlayingIndicator
                    playing={playing}
                    plate={false}
                    className="ml-auto shrink-0 [color:var(--artist-icon,var(--keyColor))]"
                  />
                )}
              </SectionNavLink>
            </li>
          );
        })}
      </ul>
    </>
  );
}

/**
 * macOS draws its own window buttons (the traffic lights) at the top-left of
 * the window, at desktop/src/main.ts's trafficLightPosition; the sidebar
 * keeps that strip clear, and draggable, so the logo sits below them.
 */
const MAC_TRAFFIC_LIGHTS = desktop?.platform === 'darwin';

/** The left glass sidebar (report §1). */
export function Sidebar() {
  const location = useLocation();
  const navigate = useNavigate();
  const drawerOpen = useUi((s) => s.drawerOpen);
  const setDrawerOpen = useUi((s) => s.setDrawerOpen);
  const glassy = useUi((s) => s.fullScreenTheme === 'glassy');
  const update = useExtensionUpdate();
  const softwareUpdate = useSoftwareUpdate();
  const signedIn = useSignedIn();
  const spotifySignedIn = useSpotifySignedIn();
  const close = () => setDrawerOpen(false);
  const inSettings = isSettingsPath(location.pathname);

  return (
    <>
      {/* Below 484px the sidebar is a drawer opened from the top bar's menu button. */}
      <nav
        className={
          isWinChrome
            ? glassy
              ? 'absolute top-(--win-topbar-height,52px) bottom-0 left-0 z-[calc(var(--z-web-chrome)-2)] flex w-(--web-navigation-width) flex-col overflow-hidden border-r border-white/14 bg-[color-mix(in_srgb,var(--win-chrome-bg,var(--pageBG))_42%,transparent)] shadow-[inset_-1px_0_0_rgba(255,255,255,0.08)] [backdrop-filter:blur(28px)_saturate(185%)] [contain:layout_style]'
              : 'absolute top-(--win-topbar-height,52px) bottom-0 left-0 z-[calc(var(--z-web-chrome)-2)] flex w-(--web-navigation-width) flex-col overflow-hidden bg-[var(--win-chrome-bg,var(--pageBG))] [contain:layout_style]'
            : 'glass-pill absolute inset-y-0 left-0 z-(--z-web-chrome) flex w-(--web-navigation-width) flex-col overflow-hidden rounded-none shadow-none! [contain:layout_style] after:shadow-[inset_-1px_0_0_var(--glassMaterialInnerStroke)]! max-sm:w-[min(280px,100vw)] max-sm:-translate-x-full max-sm:transition-transform max-sm:duration-(--duration-panel) max-sm:ease-panel max-sm:will-change-transform max-sm:data-[open=true]:translate-none'
        }
        data-open={drawerOpen}
        aria-label="Main"
      >
        {!isWinChrome && MAC_TRAFFIC_LIGHTS && (
          <div className="relative z-1 h-10 flex-none" style={{ WebkitAppRegion: 'drag' } as CSSProperties} aria-hidden="true" />
        )}
        {isWinChrome ? (
          <SidebarSearchInput onNavigate={close} />
        ) : (
          <div className={`relative z-1 flex items-center px-4.5 ${MAC_TRAFFIC_LIGHTS ? 'h-12' : 'mt-1 h-15'}`}>
            <PrefetchLink
              to="/home"
              state={{ restoreScroll: true }}
              className="inline-flex items-center gap-2 rounded-[6px]"
              aria-label="BitChord, Home"
              onClick={(e) => {
                if (location.pathname === '/home') {
                  e.preventDefault();
                  scrollPageToTop();
                }
                close();
              }}
            >
              {/* White on dark, as Apple's own wordmark; tints to the artist's colour on artist pages while leaving the text primary. */}
              <LogoMark size={22} className="transition-colors duration-200 [color:var(--artist-icon,var(--systemPrimary))]" />
              <span className="type-[700_19px/24px] tracking-[-0.01em]">BitChord</span>
            </PrefetchLink>
          </div>
        )}
        <div
          data-win-sidebar-scroll={isWinChrome ? '' : undefined}
          className={
            isWinChrome
              ? 'relative z-1 min-h-0 flex-1 overflow-y-auto overscroll-contain px-2.5 pb-2'
              : 'relative z-1 min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-1 [mask-image:linear-gradient(180deg,transparent_0%,#000_10px,#000_calc(100%-12px),transparent_100%)] [scrollbar-width:none]'
          }
        >
          <NavList items={isWinChrome ? PRIMARY.filter((p) => p.to !== '/search') : PRIMARY} onNavigate={close} />
          {signedIn ? (
            <LibraryNav onNavigate={close} />
          ) : (
            <>
              <h2 className={sectionHeader}>Library</h2>
              <NavList items={DOWNLOADS_ONLY} onNavigate={close} />
            </>
          )}
          {spotifySignedIn && <SpotifyNav onNavigate={close} />}
        </div>
        <div
          className={
            isWinChrome
              ? 'relative z-1 flex flex-col gap-1 border-t border-[var(--win-divider,var(--labelDivider))] px-2.5 py-2'
              : 'relative z-1 flex flex-col gap-2 px-3 pt-2.5 pb-4'
          }
        >
          {!config.desktop && (
            <SectionNavLink to="/extension" className={item} onNavigate={close}>
              {/* Chrome's own toolbar glyph for extensions (Material "extension"). */}
              <span className={icon}>
                <MdOutlineExtension size={18} />
              </span>
              <span className={navLabel}>BitChord Extension</span>
              {update.state === 'available' && (
                <span className="ml-auto rounded-[10px] bg-key px-[7px] py-0.5 type-subhead-emphasized text-white" title={`Version ${update.latest.version} is available`}>
                  Update
                </span>
              )}
            </SectionNavLink>
          )}
          {config.desktop && softwareUpdate?.available && (
            <button type="button" className={`${item} w-full text-left`} onClick={openUpdateDialog}>
              <span className={icon}>
                <CircleArrowDown size={18} />
              </span>
              <span className={navLabel}>
                {softwareUpdate.download.state === 'ready'
                  ? 'Install Update'
                  : softwareUpdate.download.state === 'downloading'
                    ? 'Downloading Update…'
                    : 'Software Update'}
              </span>
              <span className="ml-auto rounded-[10px] bg-key px-[7px] py-0.5 type-subhead-emphasized text-[var(--button-pill-color,#fff)]" title={`BitChord ${softwareUpdate.available.version} is available`}>
                {softwareUpdate.available.version}
              </span>
            </button>
          )}
          {isWinChrome ? (
            <PrefetchNavLink
              to="/settings"
              className={item}
              aria-label={inSettings ? 'Close Settings' : 'Settings'}
              onClick={(e) => {
                if (inSettings) {
                  e.preventDefault();
                  navigate(getLastNonSettingsHref(), { state: { restoreScroll: true } });
                }
                close();
              }}
            >
              <span className={icon}>
                <Settings size={16} strokeWidth={1.8} />
              </span>
              <span className={navLabel}>Settings</span>
            </PrefetchNavLink>
          ) : (
            <>
              {!config.desktop && <AccountButton />}
              <div className="flex items-center justify-between gap-2">
                {config.desktop ? (
                  <div className="min-w-0 flex-1">
                    <AccountButton />
                  </div>
                ) : (
                  <a className="inline-flex items-center gap-1 ps-1 type-callout text-primary hover:underline" href={config.androidAppUrl} target="_blank" rel="noreferrer">
                    <span>Get the Android app</span>
                    <ArrowUpRight size={14} strokeWidth={2} className="transition-colors duration-200 [color:var(--artist-icon,currentColor)]" />
                  </a>
                )}
                <PrefetchNavLink
                  to="/settings"
                  className="grid size-7 flex-none place-items-center rounded-nav text-secondary hover:bg-quinary hover:text-primary aria-[current=page]:bg-quinary aria-[current=page]:text-primary"
                  aria-label={inSettings ? 'Close Settings' : 'Settings'}
                  title={inSettings ? 'Back to previous page' : 'Settings'}
                  onClick={(e) => {
                    if (inSettings) {
                      e.preventDefault();
                      navigate(getLastNonSettingsHref(), { state: { restoreScroll: true } });
                    }
                    close();
                  }}
                >
                  <Settings size={17} strokeWidth={1.9} className="transition-colors duration-200 [color:var(--artist-icon,currentColor)]" />
                </PrefetchNavLink>
              </div>
            </>
          )}
        </div>
      </nav>
      {drawerOpen && <div className="absolute inset-0 z-[calc(var(--z-web-chrome)-1)] hidden bg-scrim max-sm:block" onClick={close} aria-hidden="true" />}
    </>
  );
}
