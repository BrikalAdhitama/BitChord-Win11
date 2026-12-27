import { useMutation, useQuery } from '@tanstack/react-query';
import { Check, Pencil, Plus, Trash2, UserRound, Users } from 'lucide-react';
import { useState } from 'react';
import { Dialog, DialogButton } from '@/components/Dialog';
import { desktop, type ProfilesSnapshot } from '@/desktop';
import { queryClient } from '@/lib/queryClient';
import { settingsUi } from '@/pages/settingsStyles';

export const profilesKey = ['desktop', 'profiles'] as const;

export function useProfiles() {
  return useQuery({
    queryKey: profilesKey,
    queryFn: () => desktop!.profiles!.list(),
    enabled: Boolean(desktop?.profiles),
    staleTime: Infinity,
  });
}

export function useProfileMutations() {
  const create = useMutation({
    mutationFn: (name: string) => desktop!.profiles!.create(name),
    onSuccess: (snap) => snap && queryClient.setQueryData<ProfilesSnapshot>(profilesKey, snap),
  });
  const rename = useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) => desktop!.profiles!.rename(id, name),
    onSuccess: (snap) => snap && queryClient.setQueryData<ProfilesSnapshot>(profilesKey, snap),
  });
  const remove = useMutation({
    mutationFn: (id: string) => desktop!.profiles!.remove(id),
    onSuccess: (snap) => snap && queryClient.setQueryData<ProfilesSnapshot>(profilesKey, snap),
  });
  const switchProfile = useMutation({
    mutationFn: (id: string) => desktop!.profiles!.switch(id),
  });
  return { create, rename, remove, switchProfile };
}

/** Modal prompt to create a new isolated profile (and optionally switch to it immediately). */
export function CreateProfileDialog({
  onClose,
  switchAfterCreate = true,
}: {
  onClose: () => void;
  switchAfterCreate?: boolean;
}) {
  const [name, setName] = useState('');
  const { create, switchProfile } = useProfileMutations();

  const submit = async () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const snap = await create.mutateAsync(trimmed);
    onClose();
    if (switchAfterCreate && snap) {
      const created = snap.profiles[snap.profiles.length - 1];
      if (created && created.id !== snap.activeId) {
        void switchProfile.mutateAsync(created.id);
      }
    }
  };

  return (
    <Dialog
      title="New Profile"
      description="Each profile keeps its own isolated Google / YouTube Music, Spotify, Discord session and listening stats while sharing offline downloads."
      onClose={onClose}
      onSubmit={() => void submit()}
      actions={
        <>
          <DialogButton onClick={onClose}>Cancel</DialogButton>
          <DialogButton tone="primary" type="submit" disabled={!name.trim() || create.isPending}>
            {switchAfterCreate ? 'Create & Switch' : 'Create'}
          </DialogButton>
        </>
      }
    >
      <input
        type="text"
        autoFocus
        maxLength={32}
        value={name}
        onChange={(e) => setName(e.currentTarget.value)}
        placeholder="e.g. Second Account, Chill, Work…"
        aria-label="Profile name"
        className="h-9 w-full appearance-none rounded-[8px] border border-search-border bg-[var(--win-input-bg,rgba(255,255,255,0.06))] px-3 type-body text-primary outline-none focus:border-key"
      />
    </Dialog>
  );
}

/** Full Multi-Account Profiles management card inside Settings → Account & Integrations. */
export function ProfilesSettingsSection() {
  const query = useProfiles();
  const { rename, remove, switchProfile } = useProfileMutations();
  const [creating, setCreating] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');

  if (!desktop?.profiles || !query.data) return null;
  const { activeId, profiles } = query.data;

  const commitRename = async () => {
    if (!editingId || !draftName.trim()) {
      setEditingId(null);
      return;
    }
    await rename.mutateAsync({ id: editingId, name: draftName.trim() });
    setEditingId(null);
  };

  return (
    <>
      <section className={`${settingsUi.group} mt-3`}>
        <div className={`${settingsUi.controlRow} justify-between gap-3`}>
          <div className="flex min-w-0 items-center gap-3">
            <span className={settingsUi.rowIcon} aria-hidden="true">
              <Users size={18} />
            </span>
            <span className={settingsUi.rowText}>
              <span>App Profiles (Multi-Account)</span>
              <span className={settingsUi.rowDetail}>
                Switch between completely separate Google, Spotify &amp; Discord sessions without signing out.
              </span>
            </span>
          </div>
          <button
            type="button"
            onClick={() => setCreating(true)}
            disabled={profiles.length >= 8}
            className="inline-flex h-8 flex-none items-center gap-1.5 rounded-pill bg-key px-3 type-callout-emphasized text-[var(--button-pill-color,#fff)] transition-opacity hover:opacity-90 disabled:opacity-40"
          >
            <Plus size={14} />
            <span>Add Profile</span>
          </button>
        </div>

        {profiles.map((profile) => {
          const active = profile.id === activeId;
          const editing = editingId === profile.id;
          return (
            <div key={profile.id} className={`${settingsUi.row} justify-between gap-3`}>
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <span
                  className={`grid size-7 flex-none place-items-center rounded-full ${
                    active ? 'bg-key/20 text-key' : 'bg-quinary text-secondary'
                  }`}
                  aria-hidden="true"
                >
                  <UserRound size={14} />
                </span>
                {editing ? (
                  <form
                    className="flex min-w-0 flex-1 items-center gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void commitRename();
                    }}
                  >
                    <input
                      type="text"
                      autoFocus
                      maxLength={32}
                      value={draftName}
                      onChange={(e) => setDraftName(e.currentTarget.value)}
                      onBlur={() => void commitRename()}
                      className={settingsUi.inputWide}
                    />
                  </form>
                ) : (
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate type-body-emphasized text-primary">{profile.name}</span>
                      {active && (
                        <span className="rounded-pill bg-key/18 px-2 py-0.5 type-[600_10px/13px] text-key">Active</span>
                      )}
                      {profile.isDefault && (
                        <span className="rounded-pill bg-quinary px-2 py-0.5 type-[500_10px/13px] text-secondary">Primary</span>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex flex-none items-center gap-1.5">
                {!active && (
                  <button
                    type="button"
                    disabled={switchProfile.isPending}
                    onClick={() => void switchProfile.mutateAsync(profile.id)}
                    className={settingsUi.secondaryButton}
                  >
                    Switch
                  </button>
                )}
                {active && (
                  <span className="grid size-7 place-items-center text-key" aria-label="Current active profile">
                    <Check size={15} />
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(profile.id);
                    setDraftName(profile.name);
                  }}
                  className="grid size-7 place-items-center rounded-[6px] text-secondary transition-colors hover:bg-quinary hover:text-primary"
                  title="Rename profile"
                  aria-label={`Rename ${profile.name}`}
                >
                  <Pencil size={13} />
                </button>
                {!active && !profile.isDefault && (
                  <button
                    type="button"
                    onClick={() => void remove.mutateAsync(profile.id)}
                    className="grid size-7 place-items-center rounded-[6px] text-secondary transition-colors hover:bg-quinary hover:text-destructive"
                    title="Delete profile"
                    aria-label={`Delete ${profile.name}`}
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </section>
      {creating && <CreateProfileDialog onClose={() => setCreating(false)} />}
    </>
  );
}
