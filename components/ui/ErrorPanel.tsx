'use client';

import { useId, useState, type ReactNode } from 'react';
import type { ApiErrorPayload } from '@/lib/shared/types';
import { canRetry } from '@/lib/shared/errors';
import { copyText } from '@/lib/client/device';
import { Icon } from '@/components/icons';
import { toast } from './Toast';

interface ErrorPanelProps {
  error: ApiErrorPayload;
  onRetry?: () => void;
  retryLabel?: string;
  actions?: ReactNode;
  compact?: boolean;
  className?: string;
}

export function diagnosticText(error: ApiErrorPayload, at?: Date): string {
  return [
    `Error: ${error.code}`,
    error.status ? `Status: ${error.status}` : null,
    error.host ? `Host: ${error.host}` : null,
    error.requestId ? `Request ID: ${error.requestId}` : null,
    error.detail ? `Detail: ${error.detail}` : null,
    `Message: ${error.message}`,
    at ? `Time: ${at.toISOString()}` : null,
  ]
    .filter(Boolean)
    .join('\n');
}

/** A clear message first, with the technical detail one tap away. */
export function ErrorPanel({ error, onRetry, retryLabel = 'Try again', actions, compact, className = '' }: ErrorPanelProps) {
  const [open, setOpen] = useState(false);
  const detailsId = useId();
  const hasDetail = !!(error.detail || error.status || error.requestId || error.code);

  return (
    <div role="alert" className={`card sq ${compact ? 'p-4' : 'p-5'} ${className}`}>
      <div className="flex gap-3">
        <span className="sq grid h-8 w-8 shrink-0 place-items-center bg-danger-soft text-danger" style={{ ['--r' as string]: '9px' }}>
          <Icon name="warning" size={18} strokeWidth={2} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="pt-1 text-[16px] font-semibold leading-snug">{error.message}</p>
          {error.hint ? <p className="mt-1 text-[15px] leading-snug text-ink-2">{error.hint}</p> : null}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {onRetry && canRetry(error.code) ? (
          <button type="button" className="btn btn-primary btn-sm sq" onClick={onRetry}>
            <Icon name="refresh" size={16} />
            {retryLabel}
          </button>
        ) : null}
        {actions}
        {hasDetail ? (
          <button
            type="button"
            className="btn btn-ghost btn-sm sq"
            aria-expanded={open}
            aria-controls={detailsId}
            onClick={() => setOpen((value) => !value)}
          >
            {open ? 'Hide details' : 'Details'}
            <Icon name={open ? 'chevronUp' : 'chevronDown'} size={16} />
          </button>
        ) : null}
      </div>

      {open ? (
        <div id={detailsId} className="sq r-md mt-3 bg-surface-2 p-3">
          <pre className="whitespace-pre-wrap break-words font-mono text-[12.5px] leading-5 text-ink-2">{diagnosticText(error)}</pre>
          <button
            type="button"
            className="btn btn-outline btn-sm sq mt-3"
            onClick={async () => {
              const ok = await copyText(diagnosticText(error, new Date()));
              toast(ok ? { message: 'Details copied', tone: 'success' } : { message: 'Couldn’t copy. Select the text instead.', tone: 'error' });
            }}
          >
            <Icon name="copy" size={16} />
            Copy details
          </button>
        </div>
      ) : null}
    </div>
  );
}
