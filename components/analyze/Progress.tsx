'use client';

import { motion } from 'motion/react';
import type { AnalysisStage } from '@/lib/shared/types';
import { displayUrl } from '@/lib/shared/url';
import type { AnalysisState } from '@/lib/client/analysis';
import { useNow } from '@/lib/client/ui-state';
import { Icon } from '@/components/icons';

const STEPS: Array<{ stage: AnalysisStage; label: string }> = [
  { stage: 'page', label: 'Loading the page' },
  { stage: 'styles', label: 'Reading stylesheets' },
  { stage: 'fonts', label: 'Sorting fonts' },
];
const ORDER: AnalysisStage[] = ['page', 'styles', 'fonts', 'done'];

function StepMark({ status }: { status: 'done' | 'active' | 'waiting' }) {
  if (status === 'done') {
    return (
      <span className="sq grid h-6 w-6 place-items-center bg-ink text-inverse" style={{ ['--r' as string]: '7px' }}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <motion.path d="M5 12.5l4.5 4.5L19 7.5" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.3, ease: 'easeOut' }} />
        </svg>
      </span>
    );
  }
  if (status === 'active') {
    return (
      <span className="sq relative grid h-6 w-6 place-items-center overflow-hidden bg-surface-3" style={{ ['--r' as string]: '7px' }}>
        <span className="progress-sweep absolute inset-y-0 w-1/2 bg-ink-3/40" />
      </span>
    );
  }
  return <span className="sq block h-6 w-6 border border-line-strong" style={{ ['--r' as string]: '7px' }} />;
}

export function Progress({ state, onCancel }: { state: Extract<AnalysisState, { status: 'running' }>; onCancel: () => void }) {
  const now = useNow();
  const elapsed = now ? Math.max(0, Math.round((now - state.startedAt) / 1000)) : 0;
  const current = ORDER.indexOf(state.stage);
  const fraction =
    state.stage === 'page'
      ? 0.12
      : state.stage === 'styles'
        ? 0.15 + 0.7 * (state.total ? Math.min(1, (state.done ?? 0) / state.total) : 0.3)
        : 0.92;

  return (
    <div className="mx-auto w-full max-w-[680px] px-4 pt-[calc(var(--safe-top)+16px)] lg:px-8 lg:pt-12">
      <section aria-live="polite" aria-busy="true" className="card sq overflow-hidden">
        <div className="h-1 bg-surface-2" aria-hidden>
          <motion.div className="h-full bg-ink" initial={{ width: '4%' }} animate={{ width: `${Math.round(fraction * 100)}%` }} transition={{ duration: 0.5, ease: [0.32, 0.72, 0, 1] }} />
        </div>
        <div className="p-5">
          <p className="text-[13px] font-medium text-ink-3">Analyzing</p>
          <h1 className="mt-0.5 truncate text-[20px] font-semibold tracking-tight">{displayUrl(state.url)}</h1>
          <ol className="mt-5 flex flex-col gap-3.5">
            {STEPS.map((step, index) => {
              const status = index < current ? 'done' : index === current ? 'active' : 'waiting';
              let extra = '';
              if (step.stage === 'styles' && state.total && index <= current) extra = `${Math.min(state.done ?? 0, state.total)} of ${state.total}`;
              if (step.stage === 'fonts' && state.faces && index <= current) extra = `${state.faces} found`;
              return (
                <li key={step.stage} className="flex items-center gap-3">
                  <StepMark status={status} />
                  <span className={`flex-1 text-[15px] ${status === 'waiting' ? 'text-ink-3' : 'font-medium'}`}>{step.label}</span>
                  {extra ? <span className="tabular font-mono text-[13px] text-ink-3">{extra}</span> : null}
                </li>
              );
            })}
          </ol>
          <div className="mt-6 flex items-center justify-between gap-3">
            <p className="text-[13px] text-ink-3">{elapsed >= 8 ? 'Big sites can take up to a minute.' : ' '}</p>
            <button type="button" className="btn btn-secondary btn-sm sq" onClick={onCancel}>
              <Icon name="stop" size={16} />
              Stop
            </button>
          </div>
        </div>
      </section>
      <div className="mt-6 flex flex-col gap-3" aria-hidden>
        {[0, 1, 2].map((i) => (
          <div key={i} className="card sq p-4" style={{ opacity: 1 - i * 0.25 }}>
            <div className="skeleton sq r-xs h-4 w-32" />
            <div className="skeleton sq r-xs mt-4 h-8 w-[85%]" />
            <div className="skeleton sq r-xs mt-2 h-8 w-[55%]" />
          </div>
        ))}
      </div>
    </div>
  );
}
