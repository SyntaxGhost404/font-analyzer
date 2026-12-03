'use client';

import { useState } from 'react';
import type { AnalysisResult, AnalysisWarning, FontFamilyRecord, SystemFamily } from '@/lib/shared/types';
import { displayUrl, hostOf } from '@/lib/shared/url';
import { copyText, shareLink, useMediaQuery } from '@/lib/client/device';
import { ROLE_LABELS, plural } from '@/lib/client/format';
import { previewSizeStore, previewTextStore, selectionStore, useDefaultPreview } from '@/lib/client/ui-state';
import { libraryIdFor } from '@/lib/client/data';
import { Icon } from '@/components/icons';
import { Notice, Slider } from '@/components/ui/controls';
import { Menu } from '@/components/ui/Menu';
import { toast } from '@/components/ui/Toast';
import { PageHeader } from '@/components/shell/PageHeader';
import { FamilyDetail, FamilyHeader } from '@/components/detail/FamilyDetail';
import { FamilyCard } from './FamilyCard';
import { FamilySheet } from './FamilySheet';
import { toggleSaveFamily, useSavedIds } from './save';
import { UrlForm } from './UrlForm';
import { useStore } from '@/lib/client/store';

interface ResultsProps {
  result: AnalysisResult;
  url: string;
  onAnalyze: (url: string) => void;
  onRefresh: () => void;
  onHome: () => void;
}

function WarningNotice({ warning }: { warning: AnalysisWarning }) {
  const [open, setOpen] = useState(false);
  const lines = warning.detail?.split('\n').filter(Boolean) ?? [];
  return (
    <Notice
      tone="warn"
      action={
        lines.length ? (
          <button type="button" className="text-[14px] font-semibold underline underline-offset-2" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
            {open ? 'Hide details' : 'Show details'}
          </button>
        ) : undefined
      }
    >
      <p>{warning.message}</p>
      {open ? (
        <ul className="mt-2 flex flex-col gap-1">
          {lines.slice(0, 12).map((line) => (
            <li key={line} className="break-all font-mono text-[12.5px] leading-5 text-ink-2">
              {line}
            </li>
          ))}
        </ul>
      ) : null}
    </Notice>
  );
}

function SystemFonts({ families, text }: { families: SystemFamily[]; text: string }) {
  if (families.length === 0) return null;
  return (
    <section aria-labelledby="system-title" className="mt-8">
      <h2 id="system-title" className="eyebrow">
        From the device
      </h2>
      <p className="mt-1 text-[14px] leading-snug text-ink-2">The site asks for these without loading a file, so each device shows its own version. This is how they look on yours.</p>
      <ul className="card sq mt-3 divide-y divide-line">
        {families.map((family) => (
          <li key={family.stack} className="p-4">
            <div className="flex items-baseline justify-between gap-3">
              <h3 className="text-[15px] font-semibold">{family.name}</h3>
              <span className="text-[13px] text-ink-3">{family.roles.map((r) => ROLE_LABELS[r]).join(', ')}</span>
            </div>
            <p className="mt-2 truncate text-[22px] leading-tight" style={{ fontFamily: family.stack }}>
              {text}
            </p>
            <p className="mt-2 truncate font-mono text-[12px] text-ink-3" title={family.stack}>
              {family.stack}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}

function summaryLine(result: AnalysisResult): string {
  const text = result.families.filter((f) => f.kind === 'text');
  const icons = result.families.length - text.length;
  const styles = text.reduce((sum, f) => sum + f.styles.length, 0);
  const parts = [plural(text.length, 'font')];
  if (icons) parts.push(plural(icons, 'icon font'));
  if (styles) parts.push(plural(styles, 'style'));
  parts.push(`${plural(result.stats.stylesheets, 'stylesheet')} read`);
  return parts.join(' · ');
}

export function Results({ result, url, onAnalyze, onRefresh, onHome }: ResultsProps) {
  const wide = useMediaQuery('(min-width: 1024px)');
  const saved = useSavedIds();
  const typed = useStore(previewTextStore);
  const fallbackText = useDefaultPreview(result.page.headline);
  const text = typed.trim() ? typed : fallbackText;
  const size = useStore(previewSizeStore);
  const selection = useStore(selectionStore);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [filter, setFilter] = useState<'all' | 'text' | 'icon'>('all');

  const host = (hostOf(result.page.finalUrl) ?? hostOf(url) ?? url).replace(/^www\./, '');
  const page = { url: result.page.finalUrl, title: result.page.title, headline: result.page.headline };
  const textFamilies = result.families.filter((f) => f.kind === 'text');
  const iconFamilies = result.families.filter((f) => f.kind === 'icon');
  const visible = filter === 'all' ? result.families : filter === 'text' ? textFamilies : iconFamilies;
  const selectedId = selection?.analysisId === result.id ? selection.familyId : undefined;
  const selected: FontFamilyRecord | undefined =
    result.families.find((f) => f.id === selectedId) ?? (wide ? (textFamilies[0] ?? result.families[0]) : undefined);

  const shareUrl = typeof window === 'undefined' ? url : `${window.location.origin}/?url=${encodeURIComponent(url)}`;

  const open = (family: FontFamilyRecord) => {
    selectionStore.set({ analysisId: result.id, familyId: family.id });
    if (!wide) setSheetOpen(true);
  };

  const share = async () => {
    const outcome = await shareLink({ title: `Fonts on ${host}`, url: shareUrl });
    if (outcome === 'copied') toast({ message: 'Link copied', tone: 'success' });
    if (outcome === 'failed') toast({ message: 'Couldn’t share or copy the link.', tone: 'error' });
  };

  const actions = (
    <>
      <button type="button" className="btn btn-ghost btn-icon sq" aria-label="Share" onClick={share}>
        <Icon name="share" size={21} />
      </button>
      <Menu
        label="More actions"
        triggerClassName="btn btn-ghost btn-icon sq"
        items={[
          { label: 'Analyze again', icon: 'refresh', onSelect: onRefresh },
          {
            label: 'Copy link',
            icon: 'copy',
            onSelect: async () => {
              const ok = await copyText(shareUrl);
              toast(ok ? { message: 'Link copied', tone: 'success' } : { message: 'Couldn’t copy the link.', tone: 'error' });
            },
          },
          { label: 'Open website', icon: 'external', onSelect: () => window.open(result.page.finalUrl, '_blank', 'noopener,noreferrer') },
        ]}
      />
    </>
  );

  return (
    <div>
      <PageHeader
        title={host}
        subtitle={result.page.title ?? displayUrl(result.page.finalUrl)}
        leading={
          <button type="button" className="btn btn-ghost btn-icon sq -ml-2 lg:hidden" aria-label="New search" onClick={onHome}>
            <Icon name="arrowLeft" size={22} />
          </button>
        }
        actions={actions}
      />

      <div className="mx-auto w-full max-w-[1200px] px-4 lg:px-8">
        <div className="hidden pb-5 lg:block lg:max-w-[560px]">
          <UrlForm key={url} compact onSubmit={onAnalyze} />
        </div>

        <div className={`lg:grid lg:items-start lg:gap-6 ${result.families.length ? 'lg:grid-cols-[minmax(340px,430px)_minmax(0,1fr)]' : ''}`}>
          <div className="min-w-0">
            <p className="pt-2 text-[14px] text-ink-3 lg:pt-0">{summaryLine(result)}</p>

            {result.warnings.length ? (
              <div className="mt-4 flex flex-col gap-2">
                {result.warnings.map((warning) => (
                  <WarningNotice key={warning.code} warning={warning} />
                ))}
              </div>
            ) : null}

            {result.families.length === 0 ? (
              <div className="mt-6">
                <Notice tone="info" title="No web fonts on this page">
                  It only uses fonts already on each device{result.systemFamilies.length ? ', listed below' : ''}. Pages that load fonts with JavaScript after they open may also show up empty.
                </Notice>
              </div>
            ) : (
              <>
                <div className="card sq mt-4 flex flex-col gap-1 p-3">
                  <div className="field sq !min-h-11 !border-transparent !bg-surface-2">
                    <Icon name="type" size={18} className="shrink-0 text-ink-3" />
                    <label htmlFor="preview-text" className="sr-only">
                      Preview text
                    </label>
                    <input
                      id="preview-text"
                      value={typed}
                      placeholder={fallbackText}
                      onChange={(event) => previewTextStore.set(event.target.value)}
                      className="px-1.5 text-[15px]"
                      enterKeyHint="done"
                    />
                    {typed ? (
                      <button type="button" className="btn btn-ghost btn-icon btn-sm sq" aria-label="Reset preview text" onClick={() => previewTextStore.set('')}>
                        <Icon name="close" size={16} />
                      </button>
                    ) : null}
                  </div>
                  <div className="px-1">
                    <Slider label="Size" value={size} min={16} max={96} onChange={(value) => previewSizeStore.set(value)} format={(v) => `${v}px`} />
                  </div>
                </div>

                {iconFamilies.length > 0 && textFamilies.length > 0 ? (
                  <div role="radiogroup" aria-label="Show" className="mt-4 flex gap-1.5">
                    {(
                      [
                        ['all', 'All', result.families.length],
                        ['text', 'Text', textFamilies.length],
                        ['icon', 'Icons', iconFamilies.length],
                      ] as const
                    ).map(([value, label, count]) => (
                      <button key={value} type="button" role="radio" aria-checked={filter === value} className="chip sq" onClick={() => setFilter(value)}>
                        {label}
                        <span className="tabular text-[12px] opacity-60">{count}</span>
                      </button>
                    ))}
                  </div>
                ) : null}

                <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-1" aria-label="Fonts on this page">
                  {visible.map((family, index) => (
                    <li key={family.id} className="min-w-0">
                      <FamilyCard
                        family={family}
                        index={index}
                        text={text}
                        size={size}
                        selected={wide && selected?.id === family.id}
                        saved={saved.has(libraryIdFor(family, page.url))}
                        onOpen={() => open(family)}
                        onToggleSave={() => toggleSaveFamily(family, page)}
                      />
                    </li>
                  ))}
                </ul>
              </>
            )}

            <SystemFonts families={result.systemFamilies} text={text} />
          </div>

          {wide && selected ? (
            <aside className="card sq sticky top-6 hidden max-h-[calc(100dvh-48px)] min-w-0 flex-col overflow-hidden lg:flex" aria-label={`${selected.name} details`}>
              <div className="shrink-0 px-5 pb-3 pt-4">
                <FamilyHeader family={selected} page={page} />
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
                <FamilyDetail key={selected.id} family={selected} page={page} />
              </div>
            </aside>
          ) : null}
        </div>
      </div>

      {!wide && selected ? <FamilySheet open={sheetOpen} onClose={() => setSheetOpen(false)} family={selected} page={page} /> : null}
    </div>
  );
}
