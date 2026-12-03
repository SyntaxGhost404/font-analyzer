'use client';

import { useRef, type ReactNode } from 'react';
import { DEFAULT_PREVIEW, libraryStore, recentsStore, setTheme, settingsStore, type ThemeSetting } from '@/lib/client/data';
import { canVibrate, haptic, isTouchDevice, storageAvailable, useHydrated } from '@/lib/client/device';
import { plural } from '@/lib/client/format';
import { exportLibrary, importLibrary, ImportError } from '@/lib/client/library-io';
import { previewTextStore } from '@/lib/client/ui-state';
import { Icon } from '@/components/icons';
import { confirmAction } from '@/components/ui/Confirm';
import { Notice, Segmented, Switch } from '@/components/ui/controls';
import { toast } from '@/components/ui/Toast';
import { PageHeader } from '@/components/shell/PageHeader';
import { useStore } from '@/lib/client/store';

function Group({ title, children, footer }: { title: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <section className="mt-7 first:mt-2">
      <h2 className="eyebrow mb-2 px-1">{title}</h2>
      <div className="card sq px-4 py-1">{children}</div>
      {footer ? <p className="mt-2 px-1 text-[13px] leading-snug text-ink-3">{footer}</p> : null}
    </section>
  );
}

function Row({ label, description, children }: { label: string; description?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 border-b border-line py-3.5 last:border-0 sm:flex-row sm:items-center">
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-medium">{label}</p>
        {description ? <p className="text-[14px] leading-snug text-ink-3">{description}</p> : null}
      </div>
      <div className="flex shrink-0 flex-wrap gap-2">{children}</div>
    </div>
  );
}

export function SettingsScreen() {
  const settings = useStore(settingsStore);
  const saved = useStore(libraryStore).length;
  const recents = useStore(recentsStore).length;
  const hydrated = useHydrated();
  const fileRef = useRef<HTMLInputElement>(null);
  const storageOk = !hydrated || storageAvailable();
  const vibrate = hydrated && canVibrate() && isTouchDevice();

  const eraseAll = async () => {
    const ok = await confirmAction({
      title: 'Erase all data?',
      message: `This removes ${plural(saved, 'saved font')}, your recent sites and your settings from this browser. It can’t be undone.`,
      confirmLabel: 'Erase',
      danger: true,
    });
    if (!ok) return;
    libraryStore.set([]);
    recentsStore.set([]);
    previewTextStore.set('');
    settingsStore.set({ theme: 'system', previewText: '', haptics: true });
    setTheme('system');
    try {
      window.localStorage.removeItem('saved-fonts');
    } catch {
      // Storage may be blocked. Nothing to erase then.
    }
    toast({ message: 'All data erased', tone: 'success' });
  };

  return (
    <div>
      <PageHeader title="Settings" narrow />
      <div className="mx-auto w-full max-w-[680px] px-4 pb-6 lg:px-8">
        {!storageOk ? (
          <Notice tone="warn" title="Your browser is blocking storage" className="mb-2 mt-2">
            Saved fonts and settings will clear when you close this tab. Private windows and some privacy settings do this.
          </Notice>
        ) : null}

        <Group title="Appearance">
          <Row label="Theme">
            <Segmented<ThemeSetting>
              label="Theme"
              value={settings.theme}
              onChange={(value) => {
                setTheme(value);
                haptic(6);
              }}
              options={[
                { value: 'system', label: 'Auto', icon: 'monitor' },
                { value: 'light', label: 'Light', icon: 'sun' },
                { value: 'dark', label: 'Dark', icon: 'moon' },
              ]}
              className="w-full sm:w-[300px]"
            />
          </Row>
        </Group>

        <Group title="Previews">
          <div className="py-3.5">
            <label htmlFor="default-preview" className="text-[15px] font-medium">
              Default preview text
            </label>
            <div className="field sq sq-focus-within mt-2 !min-h-11">
              <input
                id="default-preview"
                value={settings.previewText}
                maxLength={200}
                placeholder={DEFAULT_PREVIEW}
                aria-describedby="default-preview-hint"
                onChange={(event) => settingsStore.set((s) => ({ ...s, previewText: event.target.value }))}
                className="text-[15px]"
              />
              {settings.previewText ? (
                <button
                  type="button"
                  className="btn btn-ghost btn-icon btn-sm sq"
                  aria-label="Clear default preview text"
                  onClick={() => settingsStore.set((s) => ({ ...s, previewText: '' }))}
                >
                  <Icon name="close" size={16} />
                </button>
              ) : null}
            </div>
            <p id="default-preview-hint" className="mt-2 text-[13px] leading-snug text-ink-3">
              Leave it empty to show each site’s own headline, or a pangram when there isn’t one.
            </p>
          </div>
        </Group>

        {vibrate ? (
          <Group title="Touch">
            <Switch
              label="Vibration"
              description="A short buzz when you save or remove a font."
              checked={settings.haptics}
              onChange={(haptics) => settingsStore.set((s) => ({ ...s, haptics }))}
            />
          </Group>
        ) : null}

        <Group title="Your data" footer="Saved fonts, recent sites and settings stay in this browser. Our server only sees the links you analyze and the font files you open.">
          <Row label="Saved fonts" description={plural(saved, 'font')}>
            <button
              type="button"
              className="btn btn-outline btn-sm sq"
              disabled={saved === 0}
              onClick={() => {
                const count = exportLibrary();
                toast({ message: `Exported ${plural(count, 'font')}`, tone: 'success' });
              }}
            >
              <Icon name="download" size={16} />
              Export
            </button>
            <button type="button" className="btn btn-outline btn-sm sq" onClick={() => fileRef.current?.click()}>
              <Icon name="upload" size={16} />
              Import
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              className="sr-only"
              tabIndex={-1}
              onChange={async (event) => {
                const file = event.target.files?.[0];
                if (!file) return;
                try {
                  const { added, updated } = await importLibrary(file);
                  toast({ message: added || updated ? `Imported ${plural(added, 'font')}${updated ? `, updated ${updated}` : ''}` : 'Everything in that file is already here.', tone: 'success' });
                } catch (error) {
                  toast({ message: error instanceof ImportError ? error.message : 'Couldn’t read that file.', tone: 'error' });
                } finally {
                  event.target.value = '';
                }
              }}
            />
          </Row>
          <Row label="Recent sites" description={plural(recents, 'site')}>
            <button
              type="button"
              className="btn btn-outline btn-sm sq"
              disabled={recents === 0}
              onClick={() => {
                recentsStore.set([]);
                toast({ message: 'Recent sites cleared', tone: 'success' });
              }}
            >
              Clear
            </button>
          </Row>
          <Row label="Erase everything" description="Saved fonts, recent sites and settings.">
            <button type="button" className="btn btn-sm sq bg-danger-soft text-danger" onClick={eraseAll}>
              <Icon name="trash" size={16} />
              Erase
            </button>
          </Row>
        </Group>

        <Group title="About">
          <div className="flex flex-col gap-3 py-4 text-[14px] leading-relaxed text-ink-2">
            <p>
              Analyze Any Font reads a page and its stylesheets to list the fonts it loads, then compares each one with about 1,600 free Google Fonts by measuring
              its letters.
            </p>
            <p>Pages are fetched by our server and kept in memory for up to 10 minutes so repeat visits are quick. Font files are shown for reference and can’t be downloaded here.</p>
            <p>Font files belong to their owners. Check each license before you use a font.</p>
          </div>
        </Group>
      </div>
    </div>
  );
}
