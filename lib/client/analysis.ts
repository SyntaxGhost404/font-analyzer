'use client';

import type { AnalysisResult, AnalysisStage, ApiErrorPayload } from '@/lib/shared/types';
import { hostOf } from '@/lib/shared/url';
import { analyze, toApiError } from './api';
import { addRecent } from './data';
import { createMemoryStore } from './store';

export type AnalysisState =
  | { status: 'idle' }
  | {
      status: 'running';
      url: string;
      stage: AnalysisStage;
      done?: number;
      total?: number;
      faces?: number;
      startedAt: number;
    }
  | { status: 'done'; url: string; result: AnalysisResult }
  | { status: 'error'; url: string; error: ApiErrorPayload };

/** The analysis on screen. Lives in memory so it survives switching tabs. */
export const analysisStore = createMemoryStore<AnalysisState>({ status: 'idle' });

const results = new Map<string, AnalysisResult>();
const MAX_RESULTS = 8;
let controller: AbortController | null = null;

function remember(url: string, result: AnalysisResult) {
  results.delete(url);
  results.set(url, result);
  while (results.size > MAX_RESULTS) {
    const oldest = results.keys().next().value;
    if (oldest === undefined) break;
    results.delete(oldest);
  }
}

/**
 * Shows the analysis for a URL, starting one when needed. Calling it again
 * for the URL already on screen does nothing unless `fresh` is set.
 */
export function runAnalysis(url: string, options: { fresh?: boolean } = {}) {
  const current = analysisStore.get();
  if (!options.fresh) {
    if ((current.status === 'running' || current.status === 'done') && current.url === url) return;
    const cached = results.get(url);
    if (cached) {
      controller?.abort();
      controller = null;
      analysisStore.set({ status: 'done', url, result: cached });
      return;
    }
  }

  controller?.abort();
  const own = new AbortController();
  controller = own;
  let requestId: string | undefined;
  analysisStore.set({ status: 'running', url, stage: 'page', startedAt: Date.now() });

  analyze(url, {
    fresh: options.fresh,
    signal: own.signal,
    onEvent(event) {
      if (controller !== own) return;
      if (event.type === 'start') requestId = event.requestId;
      if (event.type === 'progress') {
        analysisStore.set((state) =>
          state.status === 'running' && state.url === url
            ? {
                ...state,
                stage: event.stage,
                done: event.done ?? state.done,
                total: event.total ?? state.total,
                faces: event.faces ?? state.faces,
              }
            : state,
        );
      }
    },
  }).then(
    (result) => {
      if (controller !== own) return;
      controller = null;
      remember(url, result);
      analysisStore.set({ status: 'done', url, result });
      addRecent({
        url,
        host: (hostOf(result.page.finalUrl) ?? hostOf(url) ?? url).replace(/^www\./, ''),
        title: result.page.title,
        families: result.families.filter((family) => family.kind === 'text').length,
        at: Date.now(),
      });
    },
    (error: unknown) => {
      if (controller !== own) return;
      controller = null;
      const payload = toApiError(error).payload;
      if (payload.code === 'ABORTED') {
        analysisStore.set({ status: 'idle' });
        return;
      }
      analysisStore.set({ status: 'error', url, error: { ...payload, requestId: payload.requestId ?? requestId } });
    },
  );
}

export function cancelAnalysis() {
  controller?.abort();
  controller = null;
  analysisStore.set({ status: 'idle' });
}

export function clearAnalysis() {
  if (analysisStore.get().status === 'running') return;
  analysisStore.set({ status: 'idle' });
}
