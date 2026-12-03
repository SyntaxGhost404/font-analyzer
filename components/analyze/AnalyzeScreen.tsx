'use client';

import { useSearchParams } from 'next/navigation';
import { useEffect } from 'react';
import { canRetry, describeError } from '@/lib/shared/errors';
import { displayUrl, extractUrlFromText, normalizeInputUrl } from '@/lib/shared/url';
import { analysisStore, cancelAnalysis, runAnalysis } from '@/lib/client/analysis';
import { ErrorPanel } from '@/components/ui/ErrorPanel';
import { Home } from './Home';
import { Progress } from './Progress';
import { Results } from './Results';
import { useStore } from '@/lib/client/store';

// The address bar holds the site being analyzed (?url=...), so links can be
// shared and Back returns to the previous result. Shared text from the system
// share sheet arrives as ?text= or ?title= and is turned into ?url=.

function targetFrom(params: URLSearchParams): { url?: string; raw?: string; invalid?: string } {
  const raw = params.get('url') ?? extractUrlFromText(params.get('text') ?? '') ?? '';
  const candidate = raw || extractUrlFromText(params.get('title') ?? '');
  if (!candidate) return {};
  const result = normalizeInputUrl(candidate);
  if (!result.ok) {
    const { message, hint } = describeError(result.code);
    return { raw: candidate, invalid: hint ? `${message} ${hint}` : message };
  }
  return { url: result.url, raw: candidate };
}

function go(url: string | null, replace = false) {
  const href = url ? `/?url=${encodeURIComponent(url)}` : '/';
  if (replace) window.history.replaceState(null, '', href);
  else window.history.pushState(null, '', href);
  window.scrollTo({ top: 0 });
}

export function AnalyzeScreen() {
  const params = useSearchParams();
  const { url: target, raw, invalid } = targetFrom(new URLSearchParams(params.toString()));
  const state = useStore(analysisStore);

  useEffect(() => {
    if (target) runAnalysis(target);
  }, [target]);

  // Rewrite shared links (?text=...) and non canonical addresses into ?url=.
  useEffect(() => {
    if (!target) return;
    const current = new URLSearchParams(window.location.search).get('url');
    if (current !== target) go(target, true);
  }, [target]);

  useEffect(() => {
    if (state.status === 'done' && state.url === target) {
      document.title = `${displayUrl(state.result.page.finalUrl)} · Analyze Any Font`;
    } else if (!target) {
      document.title = 'Analyze Any Font';
    }
  }, [state, target]);

  const analyze = (url: string) => {
    if (url === target) runAnalysis(url, { fresh: state.status === 'error' });
    else go(url);
  };

  if (!target) return <Home onAnalyze={analyze} initialValue={raw} initialError={invalid} />;

  if (state.status === 'done' && state.url === target) {
    return (
      <Results
        key={state.result.id}
        result={state.result}
        url={target}
        onAnalyze={analyze}
        onRefresh={() => runAnalysis(target, { fresh: true })}
        onHome={() => go(null)}
      />
    );
  }

  if (state.status === 'error' && state.url === target) {
    return (
      <div className="mx-auto w-full max-w-[680px] px-4 pt-[calc(var(--safe-top)+16px)] lg:px-8 lg:pt-12">
        <p className="text-[13px] font-medium text-ink-3">Couldn’t analyze</p>
        <h1 className="mb-4 mt-0.5 truncate text-[20px] font-semibold tracking-tight">{displayUrl(target)}</h1>
        <ErrorPanel
          error={state.error}
          onRetry={() => runAnalysis(target, { fresh: true })}
          actions={
            <button type="button" className={`btn btn-sm sq ${canRetry(state.error.code) ? 'btn-outline' : 'btn-primary'}`} onClick={() => go(null)}>
              Try another link
            </button>
          }
        />
      </div>
    );
  }

  if (state.status === 'running' && state.url === target) {
    return (
      <Progress
        state={state}
        onCancel={() => {
          cancelAnalysis();
          window.history.replaceState(null, '', '/');
        }}
      />
    );
  }

  return <Progress state={{ status: 'running', url: target, stage: 'page', startedAt: Number.POSITIVE_INFINITY }} onCancel={() => go(null, true)} />;
}
