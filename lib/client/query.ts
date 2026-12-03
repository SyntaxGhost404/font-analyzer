'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { ApiError, toApiError } from './api';

// A tiny cache for GET style requests: one request per key, results kept for
// the session, failures retried when asked or when the component mounts again.

export type QueryState<T> =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'success'; data: T }
  | { status: 'error'; error: ApiError };

const IDLE = { status: 'idle' } as const;
const LOADING = { status: 'loading' } as const;
const MAX_ENTRIES = 160;

const entries = new Map<string, QueryState<unknown>>();
const inflight = new Map<string, Promise<unknown>>();
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function setEntry(key: string, state: QueryState<unknown>) {
  entries.delete(key);
  entries.set(key, state);
  while (entries.size > MAX_ENTRIES) {
    const oldest = entries.keys().next().value;
    if (oldest === undefined) break;
    entries.delete(oldest);
  }
  emit();
}

export function seedQuery<T>(key: string, data: T) {
  setEntry(key, { status: 'success', data });
}

export function fetchQuery<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
  const existing = entries.get(key);
  if (existing?.status === 'success') return Promise.resolve(existing.data as T);
  const running = inflight.get(key);
  if (running) return running as Promise<T>;
  setEntry(key, LOADING);
  const promise = fetcher();
  inflight.set(key, promise);
  promise.then(
    (data) => {
      inflight.delete(key);
      setEntry(key, { status: 'success', data });
    },
    (error: unknown) => {
      inflight.delete(key);
      setEntry(key, { status: 'error', error: error instanceof ApiError ? error : toApiError(error) });
    },
  );
  return promise;
}

export function useQuery<T>(key: string | null, fetcher: () => Promise<T>): { state: QueryState<T>; retry: () => void } {
  const state = useSyncExternalStore(
    subscribe,
    () => (key ? (entries.get(key) ?? IDLE) : IDLE) as QueryState<T>,
    () => IDLE as QueryState<T>,
  );

  useEffect(() => {
    if (!key) return;
    const current = entries.get(key);
    if (current?.status === 'error') return;
    fetchQuery(key, fetcher).catch(() => undefined);
    // The fetcher depends only on what the key describes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return {
    state,
    retry: () => {
      if (!key) return;
      entries.delete(key);
      fetchQuery(key, fetcher).catch(() => undefined);
    },
  };
}
