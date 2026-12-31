import { app, ipcMain, session as electronSession, type Session } from 'electron';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export interface ProfileEntry {
  id: string;
  name: string;
  createdAt: number;
  isDefault?: boolean;
}

export interface ProfilesSnapshot {
  activeId: string;
  profiles: ProfileEntry[];
}

interface StoredProfiles {
  activeId: string;
  profiles: ProfileEntry[];
}

type FromPage = (event: { sender: Electron.WebContents; senderFrame?: Electron.WebFrameMain | null }) => boolean;

export const DEFAULT_PROFILE_ID = 'default';
const MAX_PROFILES = 8;

function defaultStore(): StoredProfiles {
  return {
    activeId: DEFAULT_PROFILE_ID,
    profiles: [{ id: DEFAULT_PROFILE_ID, name: 'Main', createdAt: 0, isDefault: true }],
  };
}

function storePath(): string {
  return join(app.getPath('userData'), 'profiles.json');
}

export function sanitizeProfileName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/\s+/g, ' ').trim().slice(0, 32);
}

export function makeProfileId(name: string, existingIds: Set<string>): string {
  const slug =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 18) || 'account';
  let candidate = `${slug}-${Date.now().toString(36).slice(-4)}`;
  let suffix = 2;
  while (existingIds.has(candidate) || candidate === DEFAULT_PROFILE_ID) {
    candidate = `${slug}-${suffix++}`;
  }
  return candidate;
}

function loadStore(): StoredProfiles {
  try {
    const file = storePath();
    if (!existsSync(file)) return defaultStore();
    const parsed = JSON.parse(readFileSync(file, 'utf8')) as Partial<StoredProfiles>;
    const list: ProfileEntry[] = [];
    const seen = new Set<string>();
    for (const raw of parsed.profiles ?? []) {
      if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || !raw.id || seen.has(raw.id)) continue;
      const name = sanitizeProfileName(raw.name) || (raw.id === DEFAULT_PROFILE_ID ? 'Main' : raw.id);
      seen.add(raw.id);
      list.push({
        id: raw.id,
        name,
        createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : 0,
        ...(raw.id === DEFAULT_PROFILE_ID && { isDefault: true }),
      });
    }
    if (!seen.has(DEFAULT_PROFILE_ID)) {
      list.unshift({ id: DEFAULT_PROFILE_ID, name: 'Main', createdAt: 0, isDefault: true });
    }
    const activeId = typeof parsed.activeId === 'string' && list.some((p) => p.id === parsed.activeId)
      ? parsed.activeId
      : DEFAULT_PROFILE_ID;
    return { activeId, profiles: list };
  } catch {
    return defaultStore();
  }
}

function saveStore(data: StoredProfiles): void {
  try {
    const dir = app.getPath('userData');
    mkdirSync(dir, { recursive: true });
    writeFileSync(storePath(), JSON.stringify(data, null, 2), 'utf8');
  } catch (error) {
    console.warn('BitChord: failed saving profiles.json', error);
  }
}

let bootProfile: ProfileEntry | null = null;
let cachedStore: StoredProfiles | null = null;

function ensureStore(): StoredProfiles {
  cachedStore ??= loadStore();
  return cachedStore;
}

/** The profile active for this running process (fixed at startup so sessions never mix). */
export function getActiveProfile(): ProfileEntry {
  if (!bootProfile) {
    const store = ensureStore();
    bootProfile = store.profiles.find((p) => p.id === store.activeId) ?? store.profiles[0]!;
  }
  return bootProfile;
}

/** Isolated Electron Session for the active profile (`defaultSession` for Main, `persist:profile-<id>` for others). */
export function getActiveSession(): Session {
  const active = getActiveProfile();
  if (active.id === DEFAULT_PROFILE_ID) return electronSession.defaultSession;
  return electronSession.fromPartition(`persist:profile-${active.id}`);
}

/** Directory where per-profile files (`bitchord-extension.json`, `listening-stats.json`) live. */
export function getActiveProfileDir(): string {
  const active = getActiveProfile();
  const base = app.getPath('userData');
  if (active.id === DEFAULT_PROFILE_ID) return base;
  const dir = join(base, 'profiles', active.id);
  mkdirSync(dir, { recursive: true });
  return dir;
}

/** Per-profile playback filename inside the config directory. */
export function getActivePlaybackFileName(): string {
  const active = getActiveProfile();
  return active.id === DEFAULT_PROFILE_ID ? 'playback.json' : `playback-${active.id}.json`;
}

function snapshot(): ProfilesSnapshot {
  const store = ensureStore();
  return {
    activeId: getActiveProfile().id,
    profiles: store.profiles.map((p) => ({ ...p })),
  };
}

export function serveProfiles(fromPage: FromPage, onBeforeRelaunch: () => void): void {
  ipcMain.handle('bitchord-profiles:list', (event) => (fromPage(event) ? snapshot() : null));

  ipcMain.handle('bitchord-profiles:create', (event, rawName: unknown) => {
    if (!fromPage(event)) return null;
    const store = ensureStore();
    if (store.profiles.length >= MAX_PROFILES) return snapshot();
    const name = sanitizeProfileName(rawName);
    if (!name) return snapshot();
    const id = makeProfileId(name, new Set(store.profiles.map((p) => p.id)));
    store.profiles.push({ id, name, createdAt: Date.now() });
    saveStore(store);
    return snapshot();
  });

  ipcMain.handle('bitchord-profiles:rename', (event, id: unknown, rawName: unknown) => {
    if (!fromPage(event) || typeof id !== 'string') return null;
    const name = sanitizeProfileName(rawName);
    if (!name) return snapshot();
    const store = ensureStore();
    const target = store.profiles.find((p) => p.id === id);
    if (target) {
      target.name = name;
      if (bootProfile?.id === id) bootProfile = { ...bootProfile, name };
      saveStore(store);
    }
    return snapshot();
  });

  ipcMain.handle('bitchord-profiles:remove', async (event, id: unknown) => {
    if (!fromPage(event) || typeof id !== 'string') return null;
    if (id === DEFAULT_PROFILE_ID || id === getActiveProfile().id) return snapshot();
    const store = ensureStore();
    const idx = store.profiles.findIndex((p) => p.id === id);
    if (idx < 0) return snapshot();
    store.profiles.splice(idx, 1);
    saveStore(store);
    try {
      const part = electronSession.fromPartition(`persist:profile-${id}`);
      await part.clearStorageData().catch(() => {});
      const dir = join(app.getPath('userData'), 'profiles', id);
      if (existsSync(dir)) rmSync(dir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup errors.
    }
    return snapshot();
  });

  ipcMain.handle('bitchord-profiles:switch', (event, id: unknown) => {
    if (!fromPage(event) || typeof id !== 'string') return false;
    const store = ensureStore();
    if (!store.profiles.some((p) => p.id === id)) return false;
    if (id === getActiveProfile().id) return true;
    store.activeId = id;
    saveStore(store);
    onBeforeRelaunch();
    // Release the single-instance lock so the relaunched process takes ownership immediately.
    app.releaseSingleInstanceLock();
    // On Linux AppImage, process.execPath points inside a temporary FUSE mount that
    // disappears on exit; relaunch the outer AppImage binary instead.
    if (process.platform === 'linux' && process.env.APPIMAGE) {
      app.relaunch({ execPath: process.env.APPIMAGE, args: process.argv.slice(1) });
    } else {
      app.relaunch();
    }
    app.exit(0);
    return true;
  });
}
