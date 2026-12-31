import { useQueryClient } from '@tanstack/react-query';
import { Activity, Monitor, PictureInPicture2, Pin } from 'lucide-react';
import { useEffect, useState } from 'react';
import { PageHeader } from '@/components/PageHeader';
import { desktop, desktopSettingsKey, useDesktopSettings, useSetDesktopSettings } from '@/desktop';
import { Toggle } from './IntegrationSettings';
import { settingsUi } from './settingsStyles';

/** Desktop app window, floating mini player, and tray/menu bar behaviour. */
export default function DesktopSettingsPage() {
  const queryClient = useQueryClient();
  const settings = useDesktopSettings();
  const set = useSetDesktopSettings();
  const mac = desktop?.platform === 'darwin';
  const supportsTaskbarProgress = desktop?.platform === 'win32' || desktop?.platform === 'linux';
  const isLinux = desktop?.platform === 'linux';
  const [miniOpen, setMiniOpen] = useState(false);

  useEffect(() => {
    const api = desktop?.miniPlayer;
    if (!api) return;
    let alive = true;
    void api.state().then((vis) => {
      if (alive && vis) setMiniOpen(vis.open);
    });
    const off = api.onVisibilityChange((vis) => {
      setMiniOpen(vis.open);
      void queryClient.invalidateQueries({ queryKey: desktopSettingsKey });
    });
    return () => {
      alive = false;
      off();
    };
  }, [queryClient]);

  return (
    <div className={settingsUi.centered}>
      <PageHeader title="Desktop" back fallback="/settings" />
      <div className={settingsUi.body}>
        <section className={settingsUi.group}>
          <Toggle
            label={mac ? 'Keep in Menu Bar When Closed' : 'Keep in System Tray When Closed'}
            detail={
              mac
                ? 'Closing the window keeps the music playing. Quit from the menu bar icon or with ⌘Q.'
                : 'Closing the window keeps the music playing. Quit from the tray icon.'
            }
            icon={<Monitor size={18} />}
            checked={settings.data?.closeToTray ?? true}
            onChange={(on) => set.mutate({ closeToTray: on })}
          />
          {supportsTaskbarProgress && (
            <Toggle
              label="Taskbar Playback Progress"
              detail={
                isLinux
                  ? 'Shows live song progress directly on the BitChord icon in the desktop taskbar (supported on KDE Plasma & Unity-compatible panels).'
                  : 'Shows live song progress directly on the BitChord icon in the Windows taskbar (amber when paused).'
              }
              icon={<Activity size={18} />}
              checked={settings.data?.taskbarProgress ?? true}
              onChange={(on) => set.mutate({ taskbarProgress: on })}
            />
          )}
        </section>

        {desktop?.miniPlayer && (
          <>
            <h2 className={settingsUi.sectionHeader}>Floating Mini Player</h2>
            <section className={settingsUi.group}>
              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <div className="flex min-w-0 items-center gap-3.5">
                  <span className="grid size-8 flex-none place-items-center rounded-[8px] bg-quinary text-secondary">
                    <PictureInPicture2 size={18} />
                  </span>
                  <div className="min-w-0">
                    <div className="type-title-3-emphasized text-primary">Mini Player Window</div>
                    <div className="type-callout text-secondary">
                      Compact matte card for multitasking with live seek, vertical volume, and theme sync. Shortcut:{' '}
                      <code>{mac ? '⌘⇧M' : 'Ctrl+Shift+M'}</code>.
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void desktop?.miniPlayer?.toggle()}
                  className="bc-glass-btn flex-none rounded-pill bg-quinary px-3.5 py-1.5 type-callout-emphasized text-primary transition-colors hover:bg-quaternary"
                >
                  {miniOpen ? 'Close' : 'Open'}
                </button>
              </div>
              <Toggle
                label="Always on Top"
                detail="Keep the floating Mini Player pinned above BitChord and other desktop apps (including maximized & borderless full-screen windows)."
                icon={<Pin size={18} />}
                checked={settings.data?.miniPlayerAlwaysOnTop ?? true}
                onChange={(on) => set.mutate({ miniPlayerAlwaysOnTop: on })}
              />
              <Toggle
                label="Auto-show When Minimized"
                detail="Automatically pop up the floating Mini Player when you minimize BitChord, and hide it again when you return."
                icon={<PictureInPicture2 size={18} />}
                checked={settings.data?.miniPlayerAutoShow ?? false}
                onChange={(on) => set.mutate({ miniPlayerAutoShow: on })}
              />
            </section>
          </>
        )}
      </div>
    </div>
  );
}
