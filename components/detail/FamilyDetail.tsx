'use client';

import { AnimatePresence, motion } from 'motion/react';
import { useId, useState } from 'react';
import type { FontFamilyRecord } from '@/lib/shared/types';
import { usePreviewText } from '@/lib/client/ui-state';
import { Icon } from '@/components/icons';
import { Segmented } from '@/components/ui/controls';
import { defaultStyle, faceForStyle, toFaceRef, useAlternatives, useDetails } from '@/components/fonts/family';
import { familySummary } from '@/components/analyze/FamilyCard';
import { toggleSaveFamily, useSavedIds } from '@/components/analyze/save';
import { libraryIdFor } from '@/lib/client/data';
import { GlyphsPane } from './GlyphsPane';
import { InfoPane } from './InfoPane';
import { PreviewPane } from './PreviewPane';
import { SimilarPane } from './SimilarPane';

export type DetailTab = 'preview' | 'glyphs' | 'details' | 'similar';

export interface DetailPage {
  url: string;
  title?: string;
  headline?: string;
}

const TABS: Array<{ value: DetailTab; label: string }> = [
  { value: 'preview', label: 'Preview' },
  { value: 'glyphs', label: 'Glyphs' },
  { value: 'details', label: 'Details' },
  { value: 'similar', label: 'Similar' },
];

export function FamilyHeader({ family, page }: { family: FontFamilyRecord; page?: DetailPage }) {
  const saved = useSavedIds();
  const isSaved = page ? saved.has(libraryIdFor(family, page.url)) : false;
  return (
    <div className="flex min-w-0 items-center gap-2">
      <div className="min-w-0 flex-1">
        <h2 className="truncate text-[18px] font-semibold tracking-tight">{family.name}</h2>
        <p className="truncate text-[13px] text-ink-3">
          {family.provider.label}
          {familySummary(family) ? ` · ${familySummary(family)}` : ''}
        </p>
      </div>
      {page ? (
        <button
          type="button"
          onClick={() => toggleSaveFamily(family, page)}
          aria-pressed={isSaved}
          className={`btn btn-sm sq shrink-0 ${isSaved ? 'btn-secondary' : 'btn-outline'}`}
        >
          <Icon name={isSaved ? 'bookmarkFilled' : 'bookmark'} size={17} />
          {isSaved ? 'Saved' : 'Save'}
        </button>
      ) : null}
    </div>
  );
}

interface FamilyDetailProps {
  family: FontFamilyRecord;
  page?: DetailPage;
  /** Sticky offset for the tab row inside the scrolling container. */
  stickyTop?: number;
}

export function FamilyDetail({ family, page, stickyTop = 0 }: FamilyDetailProps) {
  const isIcon = family.kind === 'icon';
  const [tab, setTab] = useState<DetailTab>(isIcon ? 'glyphs' : 'preview');
  const [styleKey, setStyleKey] = useState<string | undefined>(undefined);
  const panelId = useId();
  const style = family.styles.find((s) => s.key === styleKey) ?? defaultStyle(family);
  const face = toFaceRef(faceForStyle(family, style));
  // Details and alternatives always describe the family's main style, so they load once.
  const mainFace = toFaceRef(faceForStyle(family, defaultStyle(family)));
  const details = useDetails(face);
  const alternatives = useAlternatives(family.name, mainFace, isIcon, tab === 'similar' || !isIcon);
  const text = usePreviewText(page?.headline);

  return (
    <div className="flex flex-col">
      <div className="sticky z-10 bg-surface px-5 pb-3 pt-1" style={{ top: stickyTop }}>
        <Segmented label="Font views" role="tab" panelId={panelId} value={tab} onChange={setTab} options={TABS} />
      </div>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={tab}
          role="tabpanel"
          id={`${panelId}-panel-${tab}`}
          aria-labelledby={`${panelId}-tab-${tab}`}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, transition: { duration: 0.08 } }}
          transition={{ duration: 0.2, ease: [0.32, 0.72, 0, 1] }}
        >
          {tab === 'preview' ? (
            <PreviewPane family={family} face={face} style={style} onStyleChange={setStyleKey} details={details.state} headline={page?.headline} />
          ) : tab === 'glyphs' ? (
            <GlyphsPane face={face} details={details.state} onRetry={details.retry} />
          ) : tab === 'details' ? (
            <InfoPane family={family} face={face} details={details.state} onRetry={details.retry} onPage={!!page} />
          ) : (
            <SimilarPane query={alternatives.state} onRetry={alternatives.retry} face={mainFace} text={text} isIcon={isIcon} />
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
