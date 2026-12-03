'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { ApiError, fontUrl, toApiError, type FaceRef } from './api';

// Each face gets its own family name, so weights and styles never collide
// and a preview always shows exactly the file it claims to show.

export type FaceState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; family: string }
  | { status: 'error'; error: ApiError };

const IDLE: FaceState = { status: 'idle' };
const LOADING: FaceState = { status: 'loading' };

const states = new Map<string, FaceState>();
const pending = new Map<string, Promise<string>>();
const listeners = new Set<() => void>();

function setState(key: string, state: FaceState) {
  states.set(key, state);
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const MAX_PARALLEL = 6;
let active = 0;
const waiting: Array<() => void> = [];

async function slot<T>(work: () => Promise<T>): Promise<T> {
  if (active >= MAX_PARALLEL) await new Promise<void>((resolve) => waiting.push(resolve));
  active += 1;
  try {
    return await work();
  } finally {
    active -= 1;
    waiting.shift()?.();
  }
}

export function faceKey(face: Pick<FaceRef, 'src' | 'weightMin' | 'weightMax' | 'style'>): string {
  let hash = 0;
  const src = face.src.length > 4096 ? `${face.src.length}:${face.src.slice(0, 2048)}${face.src.slice(-2048)}` : face.src;
  const value = `${src}|${face.weightMin}|${face.weightMax}|${face.style}`;
  for (let i = 0; i < value.length; i += 1) hash = (Math.imul(31, hash) + value.charCodeAt(i)) | 0;
  return `aaf-${(hash >>> 0).toString(36)}`;
}

function descriptors(face: FaceRef): FontFaceDescriptors {
  return {
    weight: face.weightMin === face.weightMax ? String(face.weightMin) : `${face.weightMin} ${face.weightMax}`,
    style: face.style === 'oblique' ? 'oblique' : face.style,
    display: 'swap',
  };
}

async function fetchFaceBytes(face: FaceRef): Promise<ArrayBuffer | string> {
  if (face.src.startsWith('data:')) return `url("${face.src}")`;
  let response: Response;
  try {
    response = await fetch(fontUrl(face));
  } catch (error) {
    throw toApiError(error);
  }
  if (!response.ok) {
    let payload: ApiError['payload'] | undefined;
    try {
      payload = ((await response.json()) as { error?: ApiError['payload'] }).error;
    } catch {
      payload = undefined;
    }
    throw new ApiError(payload ?? { code: 'INTERNAL', message: 'The font couldn’t be loaded.', detail: `HTTP ${response.status}` });
  }
  return response.arrayBuffer();
}

/** Loads a face through the proxy and registers it with the document. Shared by every caller. */
export function loadFace(face: FaceRef): Promise<string> {
  const family = faceKey(face);
  const existing = pending.get(family);
  if (existing) return existing;
  if (states.get(family)?.status !== 'ready') setState(family, LOADING);

  const promise = slot(async () => {
    const source = await fetchFaceBytes(face);
    const fontFace = new FontFace(family, source, descriptors(face));
    try {
      await fontFace.load();
    } catch (error) {
      throw new ApiError({
        code: 'FONT_PARSE_FAILED',
        message: 'Your browser couldn’t display this font file.',
        hint: 'The file may be damaged or in a format browsers don’t support.',
        detail: error instanceof Error ? `${error.name}: ${error.message}` : String(error),
      });
    }
    document.fonts.add(fontFace);
    return family;
  });

  pending.set(family, promise);
  promise.then(
    () => setState(family, { status: 'ready', family }),
    (error: unknown) => {
      pending.delete(family);
      setState(family, { status: 'error', error: error instanceof ApiError ? error : toApiError(error) });
    },
  );
  return promise;
}

/** Loads a face once `enabled` is true and reports its state. */
export function useFace(face: FaceRef | undefined, enabled = true): { state: FaceState; retry: () => void } {
  const key = face ? faceKey(face) : '';
  const state = useSyncExternalStore(
    subscribe,
    () => (key ? (states.get(key) ?? IDLE) : IDLE),
    () => IDLE,
  );

  useEffect(() => {
    if (face && enabled) loadFace(face).catch(() => undefined);
  }, [face, enabled]);

  return {
    state,
    retry: () => {
      if (!face) return;
      pending.delete(key);
      loadFace(face).catch(() => undefined);
    },
  };
}

// Google Fonts
export type GoogleState = 'idle' | 'loading' | 'ready' | 'error';

const googleStates = new Map<string, GoogleState>();
const googlePending = new Map<string, Promise<void>>();

function setGoogle(family: string, state: GoogleState) {
  googleStates.set(family, state);
  for (const listener of listeners) listener();
}

export function googleCssUrl(family: string): string {
  return `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family).replace(/%20/g, '+')}&display=swap`;
}

/** Loads a Google Fonts family for previews of alternatives. */
export function loadGoogleFamily(family: string): Promise<void> {
  const existing = googlePending.get(family);
  if (existing) return existing;
  setGoogle(family, 'loading');
  const promise = new Promise<void>((resolve, reject) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = googleCssUrl(family);
    link.onload = () => {
      document.fonts.load(`400 24px "${family}"`).then(
        (faces) => (faces.length > 0 ? resolve() : reject(new Error(`No faces for ${family}`))),
        reject,
      );
    };
    link.onerror = () => {
      link.remove();
      reject(new Error(`Google Fonts didn’t return ${family}`));
    };
    document.head.appendChild(link);
  });
  googlePending.set(family, promise);
  promise.then(
    () => setGoogle(family, 'ready'),
    () => {
      googlePending.delete(family);
      setGoogle(family, 'error');
    },
  );
  return promise;
}

export function useGoogleFamily(family: string, enabled = true): GoogleState {
  const state = useSyncExternalStore(
    subscribe,
    () => googleStates.get(family) ?? 'idle',
    () => 'idle' as GoogleState,
  );
  useEffect(() => {
    if (enabled) loadGoogleFamily(family).catch(() => undefined);
  }, [family, enabled]);
  return state;
}
