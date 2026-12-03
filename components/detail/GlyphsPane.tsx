'use client';

import { useState } from 'react';
import type { FontDetails } from '@/lib/shared/types';
import { UNICODE_BLOCKS } from '@/lib/shared/unicode-blocks';
import type { FaceRef } from '@/lib/client/api';
import { copyText } from '@/lib/client/device';
import { codepointLabel } from '@/lib/client/format';
import { useFace } from '@/lib/client/fonts';
import type { QueryState } from '@/lib/client/query';
import { Icon } from '@/components/icons';
import { ErrorPanel } from '@/components/ui/ErrorPanel';
import { toast } from '@/components/ui/Toast';
import { faceStyle } from '@/components/fonts/family';

const PAGE = 240;
const EMOJI_PRESENTATION = /\p{Emoji_Presentation}/u;

/** Code points worth drawing: no controls, spaces, or characters browsers show as color emoji. */
function* drawable(ranges: Array<[number, number]>, block?: { start: number; end: number }) {
  for (const [rangeStart, rangeEnd] of ranges) {
    const start = block ? Math.max(rangeStart, block.start) : rangeStart;
    const end = block ? Math.min(rangeEnd, block.end) : rangeEnd;
    for (let cp = start; cp <= end; cp += 1) {
      if (cp <= 0x20 || (cp >= 0x7f && cp <= 0xa0) || cp === 0xad) continue;
      if ((cp >= 0x2000 && cp <= 0x200f) || (cp >= 0x2028 && cp <= 0x202f) || (cp >= 0xfe00 && cp <= 0xfe0f)) continue;
      if (cp >= 0xd800 && cp <= 0xdfff) continue;
      if (EMOJI_PRESENTATION.test(String.fromCodePoint(cp))) continue;
      yield cp;
    }
  }
}

function take(iterator: Generator<number>, count: number): { items: number[]; more: boolean } {
  const items: number[] = [];
  for (const cp of iterator) {
    if (items.length === count) return { items, more: true };
    items.push(cp);
  }
  return { items, more: false };
}

export function GlyphsPane({ face, details, onRetry }: { face: FaceRef | undefined; details: QueryState<FontDetails>; onRetry: () => void }) {
  const { state } = useFace(face);
  const [blockId, setBlockId] = useState<string>('all');
  const [limit, setLimit] = useState(PAGE);
  const [selected, setSelected] = useState<number | null>(null);

  if (!face) return <p className="px-5 py-8 text-[15px] text-ink-2">There’s no font file, so there are no glyphs to show.</p>;
  if (details.status === 'error') {
    return (
      <div className="p-5">
        <ErrorPanel error={details.error.payload} onRetry={onRetry} compact />
      </div>
    );
  }
  if (details.status !== 'success' || state.status !== 'ready') {
    return (
      <div className="grid grid-cols-[repeat(auto-fill,minmax(56px,1fr))] gap-1.5 p-5" aria-label="Loading glyphs">
        {Array.from({ length: 24 }, (_, i) => (
          <div key={i} className="skeleton sq r-md aspect-square" />
        ))}
      </div>
    );
  }

  const info = details.data;
  const groups = info.coverage.filter((group) => group.id !== 'emoji');
  const block = UNICODE_BLOCKS.find((b) => b.id === blockId);
  const { items, more } = take(drawable(info.codepoints, block), limit);
  const style = faceStyle(face, state.family);
  const selectedChar = selected !== null ? String.fromCodePoint(selected) : null;

  return (
    <div className="flex flex-col gap-4 px-5 pb-8 pt-4">
      <p className="text-[14px] text-ink-2">
        {info.characterCount.toLocaleString()} characters, {info.glyphCount.toLocaleString()} glyphs
      </p>

      {groups.length > 1 ? (
        <div data-no-drag className="no-scrollbar scroll-fade-x -mx-5 overflow-x-auto px-5">
          <div role="radiogroup" aria-label="Character set" className="flex w-max gap-1.5 pr-5">
            {[{ id: 'all', name: 'All', count: info.characterCount }, ...groups].map((group) => (
              <button
                key={group.id}
                type="button"
                role="radio"
                aria-checked={blockId === group.id}
                className="chip sq"
                onClick={() => {
                  setBlockId(group.id);
                  setLimit(PAGE);
                }}
              >
                {group.name}
                <span className="tabular text-[12px] opacity-60">{group.count}</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {selectedChar !== null && selected !== null ? (
        <div className="card sq flex items-center gap-4 p-4">
          <div className="sq r-md grid h-28 w-28 shrink-0 place-items-center bg-surface-2 text-[72px] leading-none" style={style}>
            {selectedChar}
          </div>
          <div className="min-w-0 flex-1">
            <p className="font-mono text-[15px]">{codepointLabel(selected)}</p>
            <p className="mt-0.5 text-[13px] text-ink-3">Decimal {selected}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                className="btn btn-outline btn-sm sq"
                onClick={async () => {
                  const ok = await copyText(selectedChar);
                  toast(ok ? { message: 'Character copied', tone: 'success' } : { message: 'Couldn’t copy the character.', tone: 'error' });
                }}
              >
                <Icon name="copy" size={16} />
                Copy
              </button>
              <button type="button" className="btn btn-ghost btn-sm sq" onClick={() => setSelected(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {items.length === 0 ? (
        <p className="py-6 text-[15px] text-ink-2">No characters to show in this set.</p>
      ) : (
        <ul className="glyph-grid grid grid-cols-[repeat(auto-fill,minmax(56px,1fr))] gap-1.5" aria-label="Glyphs">
          {items.map((cp) => (
            <li key={cp}>
              <button
                type="button"
                onClick={() => setSelected(cp)}
                aria-label={codepointLabel(cp)}
                aria-pressed={selected === cp}
                className={`sq r-md grid aspect-square w-full place-items-center text-[26px] leading-none transition-colors ${
                  selected === cp ? 'bg-ink text-inverse' : 'bg-surface-2 hover:bg-surface-3'
                }`}
                style={style}
              >
                {String.fromCodePoint(cp)}
              </button>
            </li>
          ))}
        </ul>
      )}

      {more ? (
        <button type="button" className="btn btn-outline sq self-center" onClick={() => setLimit((n) => n + PAGE * 2)}>
          Show more
        </button>
      ) : null}
    </div>
  );
}
