'use client';

import { AnimatePresence, motion, useMotionValue, useTransform, type PanInfo } from 'motion/react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { displayUrl, hostOf } from '@/lib/shared/url';
import { libraryStore, type LibraryItem } from '@/lib/client/data';
import { copyText, haptic } from '@/lib/client/device';
import { cssFamilyValue, plural, timeAgo } from '@/lib/client/format';
import { exportLibrary, importLibrary, ImportError } from '@/lib/client/library-io';
import { useDefaultPreview, useNow } from '@/lib/client/ui-state';
import { Icon } from '@/components/icons';
import { Segmented } from '@/components/ui/controls';
import { Menu } from '@/components/ui/Menu';
import { Sheet, type Detent } from '@/components/ui/Sheet';
import { toast } from '@/components/ui/Toast';
import { PageHeader } from '@/components/shell/PageHeader';
import { FacePreview } from '@/components/fonts/FacePreview';
import { useAlternatives } from '@/components/fonts/family';
import { SimilarPane } from '@/components/detail/SimilarPane';
import { removeFromLibrary } from '@/components/analyze/save';
import { useStore } from '@/lib/client/store';

type Sort = 'recent' | 'name';
const SIMILAR_DETENTS: Detent[] = ['medium', 'large'];

function NoteField({ item }: { item: LibraryItem }) {
  const [note, setNote] = useState(item.note);
  useEffect(() => {
    if (note === item.note) return;
    const timer = setTimeout(() => {
      libraryStore.set((list) => list.map((entry) => (entry.id === item.id ? { ...entry, note, updatedAt: Date.now() } : entry)));
    }, 400);
    return () => clearTimeout(timer);
  }, [note, item.id, item.note]);

  return (
    <textarea
      value={note}
      onChange={(event) => setNote(event.target.value)}
      placeholder="Add a note"
      aria-label={`Note for ${item.name}`}
      rows={1}
      maxLength={2000}
      data-no-drag
      className="auto-grow sq r-md min-h-11 w-full bg-surface-2 px-3 py-2.5 text-[15px] leading-snug outline-none placeholder:text-ink-3 focus:bg-surface-3"
    />
  );
}

function LibraryCard({ item, onSimilar, index }: { item: LibraryItem; onSimilar: () => void; index: number }) {
  const x = useMotionValue(0);
  const revealOpacity = useTransform(x, [-120, -24, 0], [1, 0.5, 0]);
  const now = useNow();
  const sample = useDefaultPreview();
  const host = item.source ? (hostOf(item.source.url) ?? '').replace(/^www\./, '') : '';

  const onDragEnd = (_: unknown, info: PanInfo) => {
    if (info.offset.x < -110 || info.velocity.x < -700) removeFromLibrary(item);
  };

  return (
    <motion.li
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0, transition: { delay: Math.min(index, 8) * 0.03, duration: 0.3 } }}
      exit={{ opacity: 0, height: 0, transition: { duration: 0.22, ease: [0.32, 0.72, 0, 1] } }}
      className="relative min-w-0"
    >
      <motion.div aria-hidden className="sq r-lg absolute inset-0 flex items-center justify-end gap-2 bg-danger pr-6 font-semibold text-[oklch(0.99_0_0)]" style={{ opacity: revealOpacity }}>
        <Icon name="trash" size={20} />
        Remove
      </motion.div>
      <motion.article
        drag="x"
        dragDirectionLock
        dragConstraints={{ left: 0, right: 0 }}
        dragElastic={{ left: 0.85, right: 0.04 }}
        dragSnapToOrigin
        onDragEnd={onDragEnd}
        style={{ x }}
        className="card sq relative p-4"
      >
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-[16px] font-semibold">{item.name}</h2>
            <p className="mt-0.5 truncate text-[13px] text-ink-3">
              {item.provider.label}
              {host ? ` · ${host}` : ''}
              {now ? ` · ${timeAgo(item.savedAt, now)}` : ''}
            </p>
          </div>
          <Menu
            label={`Actions for ${item.name}`}
            items={[
              {
                label: 'Copy CSS',
                icon: 'code',
                onSelect: async () => {
                  const ok = await copyText(`font-family: ${cssFamilyValue({ cssNames: [item.name], name: item.name, googleFont: item.googleFont })};`);
                  toast(ok ? { message: 'CSS copied', tone: 'success' } : { message: 'Couldn’t copy.', tone: 'error' });
                },
              },
              ...(item.source ? [{ label: 'Open website', icon: 'external' as const, onSelect: () => window.open(item.source!.url, '_blank', 'noopener,noreferrer') }] : []),
              { label: 'Remove', icon: 'trash', danger: true, onSelect: () => removeFromLibrary(item) },
            ]}
          />
        </div>

        {item.face && item.kind === 'text' ? (
          <div className="mt-3">
            <FacePreview face={item.face} text={sample} size={30} lines={1} lineHeight={1.25} />
          </div>
        ) : null}

        {item.googleFont ? (
          <p className="mt-2">
            <span className="badge badge-accent sq">
              <Icon name="check" size={13} strokeWidth={2.25} />
              Free on Google Fonts
            </span>
          </p>
        ) : null}

        <div className="mt-3">
          <NoteField item={item} />
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          {item.kind === 'text' ? (
            <button type="button" className="btn btn-secondary btn-sm sq" onClick={onSimilar}>
              <Icon name="compare" size={16} />
              Similar fonts
            </button>
          ) : null}
          {item.source ? (
            <Link href={`/?url=${encodeURIComponent(item.source.url)}`} className="btn btn-ghost btn-sm sq">
              Analyze {displayUrl(item.source.url).split('/')[0]}
              <Icon name="arrowRight" size={16} />
            </Link>
          ) : null}
        </div>
      </motion.article>
    </motion.li>
  );
}

function SimilarSheet({ item, open, onClose }: { item: LibraryItem; open: boolean; onClose: () => void }) {
  const alternatives = useAlternatives(item.name, item.face, item.kind === 'icon', open);
  return (
    <Sheet open={open} onClose={onClose} title={`Similar to ${item.name}`} detents={SIMILAR_DETENTS} maxWidth={640} contentKey={item.id}>
      <SimilarPane query={alternatives.state} onRetry={alternatives.retry} face={item.face} text={item.name} isIcon={item.kind === 'icon'} />
    </Sheet>
  );
}

function EmptyLibrary() {
  return (
    <div className="mx-auto flex max-w-[360px] flex-col items-center px-4 py-16 text-center">
      <span className="sq r-lg grid h-16 w-16 place-items-center bg-surface-2 text-ink-2">
        <Icon name="library" size={30} strokeWidth={1.5} />
      </span>
      <h2 className="mt-5 text-[19px] font-semibold tracking-tight">Nothing saved yet</h2>
      <p className="mt-1.5 text-[15px] leading-relaxed text-ink-2">Use the bookmark on any font to keep it here, with room for a note.</p>
      <Link href="/" className="btn btn-primary sq mt-6">
        Analyze a website
      </Link>
    </div>
  );
}

export function LibraryScreen() {
  const items = useStore(libraryStore);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<Sort>('recent');
  const [similar, setSimilar] = useState<LibraryItem | null>(null);
  const [similarOpen, setSimilarOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const q = query.trim().toLowerCase();
  const visible = items
    .filter((item) => !q || `${item.name} ${item.provider.label} ${item.source?.url ?? ''} ${item.note}`.toLowerCase().includes(q))
    .sort((a, b) => (sort === 'name' ? a.name.localeCompare(b.name) : b.savedAt - a.savedAt));

  const onImport = async (file: File | undefined) => {
    if (!file) return;
    try {
      const { added, updated } = await importLibrary(file);
      haptic(10);
      toast({
        message: added || updated ? `Imported ${plural(added, 'font')}${updated ? `, updated ${updated}` : ''}` : 'Everything in that file is already here.',
        tone: 'success',
      });
    } catch (error) {
      toast({ message: error instanceof ImportError ? error.message : 'Couldn’t read that file.', tone: 'error' });
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <div>
      <PageHeader
        title="Library"
        subtitle={items.length ? plural(items.length, 'saved font') : undefined}
        actions={
          <Menu
            label="Library options"
            triggerClassName="btn btn-ghost btn-icon sq"
            items={[
              {
                label: 'Export',
                icon: 'download',
                disabled: items.length === 0,
                onSelect: () => {
                  const count = exportLibrary();
                  toast({ message: `Exported ${plural(count, 'font')}`, tone: 'success' });
                },
              },
              { label: 'Import', icon: 'upload', onSelect: () => fileRef.current?.click() },
            ]}
          />
        }
      />
      <input ref={fileRef} type="file" accept="application/json,.json" className="sr-only" tabIndex={-1} onChange={(event) => onImport(event.target.files?.[0])} />

      <div className="mx-auto w-full max-w-[1200px] px-4 lg:px-8">
        {items.length === 0 ? (
          <EmptyLibrary />
        ) : (
          <>
            <div className="flex flex-col gap-3 pt-2 sm:flex-row sm:items-center">
              <div className="field sq sq-focus-within !min-h-11 flex-1">
                <Icon name="search" size={18} className="shrink-0 text-ink-3" />
                <label htmlFor="library-search" className="sr-only">
                  Search saved fonts
                </label>
                <input
                  id="library-search"
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search names, sites and notes"
                  className="px-1.5 text-[15px]"
                  enterKeyHint="search"
                />
              </div>
              <Segmented
                label="Sort"
                value={sort}
                onChange={setSort}
                options={[
                  { value: 'recent', label: 'Newest' },
                  { value: 'name', label: 'A to Z' },
                ]}
                className="sm:w-56"
              />
            </div>

            {visible.length === 0 ? (
              <p className="py-12 text-center text-[15px] text-ink-2">No saved fonts match “{query}”.</p>
            ) : (
              <ul className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3" aria-label="Saved fonts">
                <AnimatePresence initial={false}>
                  {visible.map((item, index) => (
                    <LibraryCard
                      key={item.id}
                      item={item}
                      index={index}
                      onSimilar={() => {
                        setSimilar(item);
                        setSimilarOpen(true);
                      }}
                    />
                  ))}
                </AnimatePresence>
              </ul>
            )}
            <p className="mt-6 text-center text-[13px] text-ink-3 lg:hidden">Swipe a card left to remove it.</p>
          </>
        )}
      </div>

      {similar ? <SimilarSheet item={similar} open={similarOpen} onClose={() => setSimilarOpen(false)} /> : null}
    </div>
  );
}
