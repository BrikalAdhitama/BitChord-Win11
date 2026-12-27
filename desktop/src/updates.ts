import { app, ipcMain, net, type BrowserWindow } from 'electron';
import { existsSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { openExternally } from './windows';
import { RELEASES_PAGE, tagNamesVersion, UPDATE_REPO, type AvailableUpdate, type InstallKind } from './updateRelease';

/**
 * Auto-updates are intentionally disabled in this custom BitChord Windows 11 Edition
 * build so upstream GitHub installers never overwrite custom appearance/offline storage.
 * Version notes ("What's new") and stale installer cleanup remain available.
 */

export type UpdateDownload =
  | { state: 'idle' }
  | { state: 'downloading'; fraction: number | null }
  | { state: 'ready' }
  | { state: 'failed'; message: string };

export interface UpdateSnapshot {
  currentVersion: string;
  available: AvailableUpdate | null;
  download: UpdateDownload;
  /** What Install does here, so the dialog can say so. */
  installKind: InstallKind;
}

type FromPage = (event: { sender: Electron.WebContents; senderFrame?: Electron.WebFrameMain | null }) => boolean;

const installKind: InstallKind =
  process.platform === 'win32' ? 'nsis' : process.platform === 'darwin' ? 'dmg' : process.env.APPIMAGE ? 'appimage' : 'deb';

const updatesDir = () => join(app.getPath('userData'), 'updates');

function snapshot(): UpdateSnapshot {
  return { currentVersion: app.getVersion(), available: null, download: { state: 'idle' }, installKind };
}

/** The running version's own release notes, for the version number's "What's new" popup. */
export interface VersionNotes {
  version: string;
  notes: string | null;
  releaseUrl: string | null;
}

let notesCache: { version: string; at: number; value: VersionNotes } | null = null;
const NOTES_TTL_MS = 10 * 60 * 1000;

async function versionNotes(): Promise<VersionNotes | null> {
  const version = app.getVersion();
  if (notesCache && notesCache.version === version && Date.now() - notesCache.at < NOTES_TTL_MS) return notesCache.value;
  try {
    const response = await net.fetch(`https://api.github.com/repos/${UPDATE_REPO}/releases?per_page=30`, {
      headers: { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
      cache: 'no-store',
    });
    if (!response.ok) return null;
    const releases = (await response.json()) as unknown;
    if (!Array.isArray(releases)) return null;
    const release = releases.find(
      (raw): raw is Record<string, unknown> =>
        !!raw &&
        typeof raw === 'object' &&
        typeof (raw as Record<string, unknown>).tag_name === 'string' &&
        tagNamesVersion((raw as Record<string, unknown>).tag_name as string, version),
    );
    if (!release) return null;
    const value: VersionNotes = {
      version,
      notes: typeof release.body === 'string' && release.body.trim() ? release.body : null,
      releaseUrl: typeof release.html_url === 'string' ? release.html_url : null,
    };
    notesCache = { version, at: Date.now(), value };
    return value;
  } catch {
    return null;
  }
}

/** Auto-update checks are disabled permanently in this custom build. */
export function checkForUpdate(): Promise<void> {
  return Promise.resolve();
}

/** Removes any stale downloaded installers from %APPDATA%\BitChord\updates. */
function clearUpdatesDir(): void {
  const dir = updatesDir();
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) rmSync(join(dir, name), { force: true, recursive: true });
}

/** IPC handlers kept intact for Settings version display, with auto-update checks/downloads disabled. */
export function serveUpdates(_window: () => BrowserWindow | null, fromPage: FromPage): void {
  ipcMain.handle('bitchord-update:snapshot', (event) => (fromPage(event) ? snapshot() : null));
  ipcMain.handle('bitchord-update:check', (event) => (fromPage(event) ? snapshot() : null));
  ipcMain.handle('bitchord-update:download', () => {});
  ipcMain.handle('bitchord-update:cancel', () => {});
  ipcMain.handle('bitchord-update:install', () => false);
  ipcMain.handle('bitchord-update:open-release', (event) => {
    if (fromPage(event)) openExternally(RELEASES_PAGE);
  });
  ipcMain.handle('bitchord-update:notes', (event) => (fromPage(event) ? versionNotes() : null));

  try {
    clearUpdatesDir();
  } catch {
    // Ignore locked files if any.
  }
}
