'use client';

import { useState } from 'react';
import type { Alternative, AlternativesResponse, MatchLabel } from '@/lib/shared/types';
import type { FaceRef } from '@/lib/client/api';
import { useNearViewport } from '@/lib/client/device';
import { categoryLabel } from '@/lib/client/format';
import { useFace, useGoogleFamily } from '@/lib/client/fonts';
import type { QueryState } from '@/lib/client/query';
import { Icon } from '@/components/icons';
import { ErrorPanel } from '@/components/ui/ErrorPanel';
import { Notice } from '@/components/ui/controls';
import { faceStyle } from '@/components/fonts/family';

const BADGE: Record<MatchLabel, string> = {
  'Same font': 'badge badge-accent',
  'Very close': 'badge badge-accent',
  'Close match': 'badge',
  Similar: 'badge badge-outline',
  'Rough match': 'badge badge-outline',
};

function AlternativeRow({ alternative, text, original, overlay }: { alternative: Alternative; text: string; original?: { face: FaceRef; family: string }; overlay: boolean }) {
  const [ref, near] = useNearViewport<HTMLDivElement>('200px');
  const state = useGoogleFamily(alternative.family, near);
  const sample = text.length > 48 ? `${text.slice(0, 46).trimEnd()}…` : text;
  const showOverlay = overlay && original && state === 'ready';

  return (
    <li className="card sq p-4">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h4 className="text-[16px] font-semibold tracking-tight">{alternative.family}</h4>
            <span className={`${BADGE[alternative.label]} sq`}>{alternative.label}</span>
          </div>
          <p className="mt-0.5 text-[13px] text-ink-3">{categoryLabel(alternative.category)}</p>
        </div>
        <a
          href={alternative.url}
          target="_blank"
          rel="noopener noreferrer"
          className="btn btn-ghost btn-icon btn-sm sq -mr-1.5 -mt-1 shrink-0"
          aria-label={`Open ${alternative.family} on Google Fonts`}
        >
          <Icon name="arrowUpRight" size={18} />
        </a>
      </div>

      <div ref={ref} className="relative mt-3 min-h-[40px] overflow-hidden" aria-hidden={state !== 'ready'}>
        {state === 'ready' ? (
          <>
            {showOverlay ? (
              <p
                className="pointer-events-none absolute inset-x-0 top-0 whitespace-nowrap text-[30px] leading-[1.25] text-accent opacity-70"
                style={faceStyle(original.face, original.family)}
                aria-hidden
              >
                {sample}
              </p>
            ) : null}
            <p
              className={`relative text-[30px] leading-[1.25] ${showOverlay ? 'whitespace-nowrap' : ''}`}
              style={{ fontFamily: `"${alternative.family}", var(--font-sans)`, fontWeight: 400, opacity: showOverlay ? 0.85 : 1 }}
            >
              {showOverlay ? sample : text}
            </p>
          </>
        ) : state === 'error' ? (
          <p className="py-2 text-[14px] text-ink-3">Preview unavailable. Google Fonts didn’t respond.</p>
        ) : (
          <div className="skeleton sq r-xs mt-1 h-7 w-[72%]" />
        )}
      </div>

      <p className="mt-2 text-[14px] leading-snug text-ink-2">{alternative.reason}</p>
    </li>
  );
}

interface SimilarPaneProps {
  query: QueryState<AlternativesResponse>;
  onRetry: () => void;
  face: FaceRef | undefined;
  text: string;
  isIcon: boolean;
}

export function SimilarPane({ query, onRetry, face, text, isIcon }: SimilarPaneProps) {
  const [overlay, setOverlay] = useState(false);
  const { state } = useFace(face, !!face && !isIcon);
  const original = face && state.status === 'ready' ? { face, family: state.family } : undefined;

  if (query.status === 'error') {
    return (
      <div className="p-5">
        <ErrorPanel error={query.error.payload} onRetry={onRetry} compact />
      </div>
    );
  }

  if (query.status !== 'success') {
    return (
      <div className="flex flex-col gap-3 px-5 pb-8 pt-4" aria-label="Finding similar fonts">
        <p className="text-[14px] text-ink-3">Measuring the letters and comparing them with 1,600 Google Fonts.</p>
        {[0, 1, 2].map((i) => (
          <div key={i} className="card sq p-4">
            <div className="skeleton sq r-xs h-4 w-36" />
            <div className="skeleton sq r-xs mt-4 h-7 w-[78%]" />
            <div className="skeleton sq r-xs mt-3 h-3.5 w-[60%]" />
          </div>
        ))}
      </div>
    );
  }

  const data = query.data;

  return (
    <div className="flex flex-col gap-4 px-5 pb-8 pt-4">
      {data.note ? <Notice tone="info">{data.note}</Notice> : null}

      {data.alternatives.length > 0 ? (
        <>
          <div className="flex items-center justify-between gap-3">
            <p className="text-[14px] text-ink-2">
              Free fonts on Google Fonts{data.looksLike ? `. This one reads as ${data.looksLike}.` : '.'}
            </p>
            {original ? (
              <button type="button" aria-pressed={overlay} className="chip sq shrink-0" onClick={() => setOverlay((v) => !v)}>
                <Icon name="compare" size={16} />
                Overlay
              </button>
            ) : null}
          </div>
          {overlay ? (
            <p className="flex items-center gap-2 text-[13px] text-ink-3">
              <span className="sq inline-block h-3 w-3 bg-accent" style={{ ['--r' as string]: '3px' }} />
              Original font
              <span className="sq ml-3 inline-block h-3 w-3 bg-ink" style={{ ['--r' as string]: '3px' }} />
              Alternative
            </p>
          ) : null}
          <ul className="flex flex-col gap-3">
            {data.alternatives.map((alternative) => (
              <AlternativeRow key={alternative.family} alternative={alternative} text={text} original={original} overlay={overlay} />
            ))}
          </ul>
          <p className="text-[13px] text-ink-3">Matches compare letter shapes such as width, x-height, weight, contrast and serifs. Check them with your own text.</p>
        </>
      ) : !data.note ? (
        <p className="py-6 text-[15px] text-ink-2">No close matches found.</p>
      ) : null}
    </div>
  );
}
