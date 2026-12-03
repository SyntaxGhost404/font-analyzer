'use client';

import type { CSSProperties } from 'react';
import type { FaceRef } from '@/lib/client/api';
import { useNearViewport } from '@/lib/client/device';
import { useFace } from '@/lib/client/fonts';
import { Icon } from '@/components/icons';
import { faceStyle } from './family';

interface FacePreviewProps {
  face: FaceRef | undefined;
  text: string;
  size: number;
  /** Clamp to this many lines. 0 shows everything. */
  lines?: number;
  lineHeight?: number;
  /** Load only when near the viewport. */
  lazy?: boolean;
  variation?: string;
  features?: string;
  className?: string;
  /** Extra styles, such as a color for overlays. */
  style?: CSSProperties;
}

/** Text rendered in a face from the analyzed site, with loading and error states. */
export function FacePreview({ face, text, size, lines = 2, lineHeight = 1.18, lazy = true, variation, features, className = '', style }: FacePreviewProps) {
  const [ref, near] = useNearViewport<HTMLDivElement>();
  const { state, retry } = useFace(face, !lazy || near);
  const minHeight = lines > 0 ? `${size * lineHeight * Math.min(lines, 2)}px` : undefined;

  if (!face) {
    return (
      <div ref={ref} className={`flex items-center text-sm text-ink-3 ${className}`} style={{ minHeight: minHeight ? `min(${minHeight}, 48px)` : undefined }}>
        No preview. The site doesn’t load a file for this font.
      </div>
    );
  }

  if (state.status === 'error') {
    return (
      <div ref={ref} className={`flex items-center gap-2 text-sm text-ink-3 ${className}`} style={{ minHeight: minHeight ? `min(${minHeight}, 56px)` : undefined }}>
        <Icon name="warning" size={16} className="shrink-0" />
        <span className="min-w-0 flex-1">{state.error.payload.message}</span>
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            retry();
          }}
          className="btn btn-ghost btn-sm sq relative z-10 shrink-0"
        >
          Retry
        </button>
      </div>
    );
  }

  const ready = state.status === 'ready';
  const clamp: CSSProperties =
    lines > 0 ? { display: '-webkit-box', WebkitLineClamp: lines, WebkitBoxOrient: 'vertical', overflow: 'hidden' } : {};

  return (
    <div ref={ref} className={`relative ${className}`} style={{ minHeight }}>
      {!ready ? (
        <div className="absolute inset-0 flex flex-col justify-center gap-2" aria-hidden>
          <div className="skeleton sq r-xs" style={{ height: Math.max(10, size * 0.5), width: '82%' }} />
          {lines !== 1 ? <div className="skeleton sq r-xs" style={{ height: Math.max(10, size * 0.5), width: '54%' }} /> : null}
        </div>
      ) : null}
      <p
        className="preview-text transition-opacity duration-300"
        style={{
          ...faceStyle(face, ready ? state.family : undefined),
          fontSize: size,
          lineHeight,
          opacity: ready ? 1 : 0,
          fontVariationSettings: variation || undefined,
          fontFeatureSettings: features || undefined,
          ...clamp,
          ...style,
        }}
      >
        {text}
      </p>
    </div>
  );
}
