'use client';

import { AnimatePresence, motion } from 'motion/react';
import { useRef, useState, type DragEvent } from 'react';
import type { FontDetails, FontFamilyRecord, FontFormat } from '@/lib/shared/types';
import { inspectFile, toApiError, type FaceRef } from '@/lib/client/api';
import { recentsStore, simpleHash } from '@/lib/client/data';
import { faceKey } from '@/lib/client/fonts';
import { seedQuery } from '@/lib/client/query';
import { timeAgo, plural } from '@/lib/client/format';
import { useNow } from '@/lib/client/ui-state';
import { BrandMark, Icon } from '@/components/icons';
import { toast } from '@/components/ui/Toast';
import { FamilySheet } from './FamilySheet';
import { UrlForm } from './UrlForm';
import { useStore } from '@/lib/client/store';

const EXAMPLES = ['stripe.com', 'linear.app', 'vercel.com', 'github.com'];
const MAX_FILE_BYTES = 4 * 1024 * 1024;
const FONT_EXTENSIONS = /\.(woff2?|ttf|otf|ttc)$/i;

interface HomeProps {
  onAnalyze: (url: string) => void;
  initialValue?: string;
  initialError?: string;
}

function Recents({ onAnalyze }: { onAnalyze: (url: string) => void }) {
  const recents = useStore(recentsStore);
  const now = useNow();
  if (recents.length === 0) return null;
  return (
    <section aria-labelledby="recent-title" className="mt-10">
      <div className="flex min-h-9 items-center justify-between">
        <h2 id="recent-title" className="eyebrow">
          Recent
        </h2>
        <button type="button" className="btn btn-ghost btn-sm sq -mr-2" onClick={() => recentsStore.set([])}>
          Clear
        </button>
      </div>
      <ul className="card sq mt-1 divide-y divide-line overflow-hidden">
        <AnimatePresence initial={false}>
          {recents.map((entry) => (
            <motion.li
              key={entry.url}
              layout
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.2, ease: [0.32, 0.72, 0, 1] }}
              className="flex items-center"
            >
              <button
                type="button"
                onClick={() => onAnalyze(entry.url)}
                className="flex min-h-[60px] min-w-0 flex-1 items-center gap-3 py-2.5 pl-4 pr-2 text-left transition-colors hover:bg-surface-2 active:bg-surface-2"
              >
                <span className="sq r-sm grid h-9 w-9 shrink-0 place-items-center bg-surface-2 text-[15px] font-semibold uppercase text-ink-2">
                  {entry.host.charAt(0)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-semibold">{entry.host}</span>
                  <span className="block truncate text-[13px] text-ink-3">
                    {plural(entry.families, 'font')}
                    {now ? ` · ${timeAgo(entry.at, now)}` : ''}
                    {entry.title ? ` · ${entry.title}` : ''}
                  </span>
                </span>
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-icon btn-sm sq mr-2 shrink-0"
                aria-label={`Remove ${entry.host} from recent`}
                onClick={() => recentsStore.set((list) => list.filter((item) => item.url !== entry.url))}
              >
                <Icon name="close" size={16} />
              </button>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </section>
  );
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('Couldn’t read the file'));
    reader.readAsDataURL(file);
  });
}

function formatOf(file: File, details: FontDetails): FontFormat {
  const container = details.file.container.toLowerCase();
  if (container.includes('woff2')) return 'woff2';
  if (container.includes('woff')) return 'woff';
  if (/\.otf$/i.test(file.name) || details.file.outlines === 'CFF' || details.file.outlines === 'CFF2') return 'opentype';
  return 'truetype';
}

function familyFromFile(file: File, details: FontDetails, src: string): FontFamilyRecord {
  const name = details.names.family?.trim() || file.name.replace(/\.[^.]+$/, '');
  const wght = details.axes.find((axis) => axis.tag === 'wght');
  const weight = details.classification.weightClass ?? 400;
  const weightMin = wght ? Math.round(wght.min) : weight;
  const weightMax = wght ? Math.round(wght.max) : weight;
  const style = details.classification.italic ? 'italic' : 'normal';
  const format = formatOf(file, details);
  const faceId = `file-${simpleHash(`${file.name}:${file.size}:${file.lastModified}`)}`;
  const iconOnly = details.coverage.some((g) => g.id === 'pua') && !details.coverage.some((g) => g.id === 'latin');
  return {
    id: faceId,
    name,
    nameQuality: 'clean',
    cssNames: [name],
    provider: {
      id: 'other',
      label: 'Your file',
      licenseNote: details.names.license ? 'The file includes its license. It’s shown under License below.' : 'The file doesn’t say how it’s licensed.',
      openLicense: false,
    },
    kind: iconOnly ? 'icon' : 'text',
    faces: [
      {
        id: faceId,
        cssFamily: name,
        weightMin,
        weightMax,
        style,
        styleRaw: style,
        coversLatin: details.coverage.some((g) => g.id === 'latin'),
        format,
        src,
        referer: '',
        origin: 'direct',
      },
    ],
    styles: [{ key: `${weightMin}-${weightMax}-${style}`, weightMin, weightMax, style, faceIds: [faceId], primaryFaceId: faceId }],
    isVariable: details.axes.length > 0,
    formats: [format],
    usage: { roles: [], selectors: [], declarations: 0 },
    preloaded: false,
  };
}

function FontFileOpener() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [opened, setOpened] = useState<FontFamilyRecord | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);

  const openFile = async (file: File | undefined) => {
    if (!file) return;
    if (!FONT_EXTENSIONS.test(file.name) && !/font|octet-stream/.test(file.type)) {
      toast({ message: 'That isn’t a font file. Pick a WOFF2, WOFF, TTF or OTF file.', tone: 'error' });
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      toast({ message: `That file is ${Math.round(file.size / 1024 / 1024)} MB. Files up to 4 MB can be opened.`, tone: 'error' });
      return;
    }
    setBusy(true);
    try {
      const details = await inspectFile(file);
      const src = await readAsDataUrl(file);
      const family = familyFromFile(file, details, src);
      const face = family.faces[0]!;
      const ref: FaceRef = { src: face.src, referer: '', format: face.format, weightMin: face.weightMin, weightMax: face.weightMax, style: face.style };
      seedQuery(`inspect:${faceKey(ref)}`, details);
      setOpened(family);
      setSheetOpen(true);
    } catch (error) {
      const payload = toApiError(error).payload;
      toast({ message: payload.hint ? `${payload.message} ${payload.hint}` : payload.message, tone: 'error', duration: 7000 });
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    openFile(event.dataTransfer.files[0]);
  };

  return (
    <section aria-labelledby="file-title" className="mt-10">
      <div
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={`sq r-lg flex flex-col gap-4 border border-dashed p-5 transition-colors sm:flex-row sm:items-center ${
          dragging ? 'border-ink bg-surface-2' : 'border-line-strong'
        }`}
      >
        <span className="sq r-md grid h-11 w-11 shrink-0 place-items-center bg-surface-2 text-ink-2">
          <Icon name="file" size={22} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="file-title" className="text-[15px] font-semibold">
            Have a font file?
          </h2>
          <p className="text-[14px] leading-snug text-ink-2">Open it to see what’s inside and find free fonts that look like it.</p>
        </div>
        <button type="button" className="btn btn-outline sq shrink-0" onClick={() => inputRef.current?.click()} disabled={busy} aria-busy={busy}>
          {busy ? 'Reading the file' : 'Open font file'}
        </button>
        <input
          ref={inputRef}
          type="file"
          accept=".woff2,.woff,.ttf,.otf,.ttc,font/woff2,font/woff,font/ttf,font/otf"
          className="sr-only"
          tabIndex={-1}
          onChange={(event) => openFile(event.target.files?.[0])}
        />
      </div>
      {opened ? <FamilySheet open={sheetOpen} onClose={() => setSheetOpen(false)} family={opened} /> : null}
    </section>
  );
}

export function Home({ onAnalyze, initialValue, initialError }: HomeProps) {
  return (
    <div className="mx-auto w-full max-w-[680px] px-4 pb-8 pt-[calc(var(--safe-top)+20px)] lg:px-8 lg:pt-[14vh]">
      <div className="mb-10 flex items-center gap-2.5 lg:hidden">
        <BrandMark size={30} />
        <span className="text-[15px] font-semibold tracking-tight">Analyze Any Font</span>
      </div>
      <h1 className="text-[34px] font-semibold leading-[1.08] tracking-[-0.03em] sm:text-[44px]">Find the fonts on any website</h1>
      <p className="mt-3 max-w-[34em] text-[17px] leading-relaxed text-ink-2">
        Paste a link to see each font, where it comes from, and free fonts that look alike.
      </p>
      <div className="mt-7">
        <UrlForm onSubmit={onAnalyze} initial={initialValue} key={initialValue} />
        {initialError ? (
          <p role="alert" className="mt-2 px-1 text-[14px] text-danger">
            {initialError}
          </p>
        ) : null}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <span className="mr-1 text-[14px] text-ink-3">Try</span>
        {EXAMPLES.map((example) => (
          <button key={example} type="button" className="chip sq" onClick={() => onAnalyze(`https://${example}/`)}>
            {example}
          </button>
        ))}
      </div>
      <Recents onAnalyze={onAnalyze} />
      <FontFileOpener />
    </div>
  );
}
