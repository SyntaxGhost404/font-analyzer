'use client';

import { motion } from 'motion/react';
import type { FontFamilyRecord } from '@/lib/shared/types';
import { ROLE_LABELS, plural } from '@/lib/client/format';
import { Icon } from '@/components/icons';
import { FacePreview } from '@/components/fonts/FacePreview';
import { defaultStyle, faceForStyle, toFaceRef } from '@/components/fonts/family';

interface FamilyCardProps {
  family: FontFamilyRecord;
  text: string;
  size: number;
  selected?: boolean;
  saved: boolean;
  index: number;
  onOpen: () => void;
  onToggleSave: () => void;
}

export function familySummary(family: FontFamilyRecord): string {
  const parts: string[] = [];
  if (family.kind === 'icon') parts.push('Icon font');
  else if (family.usage.roles.length) parts.push(family.usage.roles.map((r) => ROLE_LABELS[r]).join(', '));
  if (family.isVariable) parts.push('Variable');
  else if (family.styles.length) parts.push(plural(family.styles.length, 'style'));
  return parts.join(' · ');
}

export function FamilyCard({ family, text, size, selected, saved, index, onOpen, onToggleSave }: FamilyCardProps) {
  const face = toFaceRef(faceForStyle(family, defaultStyle(family)));
  const isIcon = family.kind === 'icon';

  return (
    <motion.article
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.32, delay: Math.min(index, 8) * 0.035, ease: [0.32, 0.72, 0, 1] }}
      className={`card sq group relative transition-[border-color,background-color] duration-150 ${
        selected ? 'border-ink' : 'hover:border-line-strong'
      } active:bg-surface-2`}
      aria-current={selected ? 'true' : undefined}
    >
      <button
        type="button"
        onClick={onOpen}
        className="sq absolute inset-0 z-0 outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--focus)]"
        aria-label={`Open ${family.name}`}
      />
      <div className="pointer-events-none relative p-4 pb-3.5">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-[16px] font-semibold tracking-tight">{family.name}</h3>
            <p className="truncate text-[13px] text-ink-3">
              {family.provider.label}
              {familySummary(family) ? ` · ${familySummary(family)}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onToggleSave}
            aria-pressed={saved}
            aria-label={saved ? `Remove ${family.name} from Library` : `Save ${family.name} to Library`}
            className={`btn btn-icon btn-sm sq pointer-events-auto relative z-10 -mr-1.5 -mt-1 ${saved ? 'text-ink' : 'btn-ghost'}`}
          >
            <motion.span key={saved ? 'on' : 'off'} initial={{ scale: 0.7 }} animate={{ scale: 1 }} transition={{ type: 'spring', visualDuration: 0.25, bounce: 0.5 }}>
              <Icon name={saved ? 'bookmarkFilled' : 'bookmark'} size={20} />
            </motion.span>
          </button>
        </div>

        <div className="mt-3">
          {isIcon ? (
            <p className="text-[14px] text-ink-3">Symbols and icons. Open it to see every glyph.</p>
          ) : (
            <FacePreview face={face} text={text} size={size} lines={2} />
          )}
        </div>

        {family.googleFont || family.provider.openLicense ? (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {family.googleFont ? (
              <span className="badge badge-accent sq">
                <Icon name="check" size={13} strokeWidth={2.25} />
                Free on Google Fonts
              </span>
            ) : family.provider.openLicense ? (
              <span className="badge badge-accent sq">Open license</span>
            ) : null}
          </div>
        ) : null}
      </div>
    </motion.article>
  );
}
