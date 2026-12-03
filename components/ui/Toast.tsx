'use client';

import { AnimatePresence, motion, type PanInfo } from 'motion/react';
import { useEffect, useState } from 'react';
import { createMemoryStore } from '@/lib/client/store';
import { Icon, type IconName } from '@/components/icons';
import { useStore } from '@/lib/client/store';

export interface ToastInput {
  message: string;
  tone?: 'neutral' | 'success' | 'error';
  icon?: IconName;
  action?: { label: string; onClick: () => void };
  /** Milliseconds before it hides. Toasts with an action stay a little longer. */
  duration?: number;
}

interface ToastItem extends ToastInput {
  id: number;
}

const toasts = createMemoryStore<ToastItem[]>([]);
let nextId = 1;

export function toast(input: ToastInput | string): number {
  const item: ToastItem = typeof input === 'string' ? { id: nextId++, message: input } : { id: nextId++, ...input };
  toasts.set((list) => [...list.filter((t) => t.message !== item.message), item].slice(-3));
  return item.id;
}

export function dismissToast(id: number) {
  toasts.set((list) => list.filter((t) => t.id !== id));
}

function ToastCard({ item }: { item: ToastItem }) {
  const [paused, setPaused] = useState(false);
  const duration = item.duration ?? (item.action ? 6000 : 3600);

  useEffect(() => {
    if (paused) return;
    const timer = setTimeout(() => dismissToast(item.id), duration);
    return () => clearTimeout(timer);
  }, [paused, duration, item.id]);

  const icon: IconName | undefined = item.icon ?? (item.tone === 'success' ? 'check' : item.tone === 'error' ? 'warning' : undefined);

  const onDragEnd = (_: unknown, info: PanInfo) => {
    if (Math.abs(info.offset.x) > 80 || Math.abs(info.velocity.x) > 500) dismissToast(item.id);
  };

  return (
    <motion.li
      layout
      initial={{ opacity: 0, y: 16, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, scale: 0.98, transition: { duration: 0.16 } }}
      transition={{ type: 'spring', visualDuration: 0.32, bounce: 0.1 }}
      drag="x"
      dragConstraints={{ left: 0, right: 0 }}
      dragElastic={0.6}
      onDragEnd={onDragEnd}
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      role={item.tone === 'error' ? 'alert' : undefined}
      className="sq r-lg pointer-events-auto flex min-h-[52px] w-full items-center gap-3 bg-ink py-2 pl-4 pr-2 text-inverse shadow-[var(--shadow-pop)]"
    >
      {icon ? (
        <span className={item.tone === 'error' ? 'text-[var(--danger-on-ink)]' : item.tone === 'success' ? 'text-[var(--accent-on-ink)]' : ''}>
          <Icon name={icon} size={18} />
        </span>
      ) : null}
      <p className="min-w-0 flex-1 py-1.5 text-[15px] leading-snug">{item.message}</p>
      {item.action ? (
        <button
          type="button"
          className="btn btn-sm sq shrink-0 bg-[color-mix(in_oklch,var(--inverse)_14%,transparent)] text-inverse"
          onClick={() => {
            item.action?.onClick();
            dismissToast(item.id);
          }}
        >
          {item.action.label}
        </button>
      ) : (
        <button
          type="button"
          className="btn btn-icon btn-sm sq shrink-0 text-[color-mix(in_oklch,var(--inverse)_70%,transparent)]"
          aria-label="Dismiss"
          onClick={() => dismissToast(item.id)}
        >
          <Icon name="close" size={16} />
        </button>
      )}
    </motion.li>
  );
}

export function Toaster() {
  const list = useStore(toasts);
  return (
    <div
      aria-live="polite"
      aria-relevant="additions"
      className="pointer-events-none fixed inset-x-0 z-50 flex justify-center px-3 lg:inset-x-auto lg:right-6 lg:justify-end"
      style={{ bottom: 'calc(var(--toast-offset, 0px) + 12px)' }}
    >
      <ol className="flex w-full max-w-[440px] flex-col gap-2">
        <AnimatePresence initial={false}>
          {list.map((item) => (
            <ToastCard key={item.id} item={item} />
          ))}
        </AnimatePresence>
      </ol>
    </div>
  );
}
