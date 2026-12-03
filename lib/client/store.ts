'use client';

import { useSyncExternalStore } from 'react';

/** localStorage that never throws. Private windows and blocked storage fall back to memory. */
export const storage = {
  read<T>(key: string, fallback: T): T {
    try {
      const raw = window.localStorage.getItem(key);
      return raw === null ? fallback : (JSON.parse(raw) as T);
    } catch {
      return fallback;
    }
  },
  write(key: string, value: unknown): boolean {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  },
  readRaw(key: string): string | null {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  writeRaw(key: string, value: string): boolean {
    try {
      window.localStorage.setItem(key, value);
      return true;
    } catch {
      return false;
    }
  },
};

export interface Store<T> {
  get(): T;
  set(next: T | ((previous: T) => T)): void;
  subscribe(listener: () => void): () => void;
  /** Value used during server rendering and hydration. */
  initial: T;
}

export interface PersistentStore<T> extends Store<T> {
  /** False when the last write failed, for example because storage is full or blocked. */
  persisted(): boolean;
}

/** Reads a store and re-renders when it changes. */
export function useStore<T>(store: Store<T>): T {
  return useSyncExternalStore(store.subscribe, store.get, () => store.initial);
}

/**
 * A small external store kept in localStorage and synced across tabs.
 * Components read it with useSyncExternalStore, so server rendering and
 * hydration see the fallback and update once the browser value is known.
 */
export function createPersistentStore<T>(key: string, fallback: T, load?: () => T): PersistentStore<T> {
  let state: T | undefined;
  let ok = true;
  const listeners = new Set<() => void>();
  let listening = false;

  const get = (): T => {
    if (typeof window === 'undefined') return fallback;
    if (state === undefined) state = load ? load() : storage.read(key, fallback);
    return state;
  };

  const emit = () => {
    for (const listener of listeners) listener();
  };

  const onStorage = (event: StorageEvent) => {
    if (event.key !== key) return;
    state = storage.read(key, fallback);
    emit();
  };

  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    if (!listening && typeof window !== 'undefined') {
      window.addEventListener('storage', onStorage);
      listening = true;
    }
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0 && listening) {
        window.removeEventListener('storage', onStorage);
        listening = false;
      }
    };
  };

  const set = (next: T | ((previous: T) => T)) => {
    state = typeof next === 'function' ? (next as (previous: T) => T)(get()) : next;
    ok = storage.write(key, state);
    emit();
  };

  return {
    get,
    set,
    subscribe,
    initial: fallback,
    persisted: () => ok,
  };
}

/** A store that only lives in memory, shared by every component that uses it. */
export function createMemoryStore<T>(initial: T): Store<T> {
  let state = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => state,
    set(next: T | ((previous: T) => T)) {
      state = typeof next === 'function' ? (next as (previous: T) => T)(state) : next;
      for (const listener of listeners) listener();
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    initial,
  };
}
