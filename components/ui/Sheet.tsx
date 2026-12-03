'use client';

import { animate, motion, useMotionValue, useTransform } from 'motion/react';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useMediaQuery } from '@/lib/client/device';
import { Icon } from '@/components/icons';

// A modal bottom sheet on phones and a centered dialog on wider screens.
// Built on <dialog> for focus trapping, Escape and an inert background.
// Drag the grabber or pull down from the top of the content to dismiss;
// the close button and the grabber button do the same without dragging.

export type Detent = 'fit' | 'medium' | 'large';

export interface SheetProps {
  open: boolean;
  onClose: () => void;
  /** Accessible name. Shown as the heading unless a custom header is given. */
  title: string;
  children: ReactNode;
  /** Replaces the default heading row. The close button stays. */
  header?: ReactNode;
  footer?: ReactNode;
  detents?: Detent[];
  /** 'auto' becomes a centered dialog from 640px wide; 'sheet' stays a sheet on tablets. */
  presentation?: 'auto' | 'sheet';
  /** Width of the dialog or sheet on larger screens. */
  maxWidth?: number;
  /** Lets the parent scroll the content back to the top when it changes. */
  contentKey?: string;
}

const SPRING = { type: 'spring' as const, visualDuration: 0.42, bounce: 0.08 };
const CLOSE = { type: 'tween' as const, duration: 0.28, ease: [0.32, 0.72, 0, 1] as const };
const VELOCITY_THRESHOLD = 0.4; // px per ms
const DISMISS_FRACTION = 0.25;
const MEDIUM_FRACTION = 0.6;
const DEFAULT_DETENTS: Detent[] = ['large'];

let lockCount = 0;
function lockScroll() {
  lockCount += 1;
  if (lockCount === 1) document.documentElement.style.overflow = 'hidden';
}
function unlockScroll() {
  lockCount = Math.max(0, lockCount - 1);
  if (lockCount === 0) document.documentElement.style.overflow = '';
}

const openSheets = new Set<string>();

/**
 * Closes the sheet when someone presses Back, as Android users expect.
 * The history entry is removed when the sheet closes another way. Removal
 * waits a tick, so a remount (React Strict Mode) keeps the same entry.
 */
function useBackToClose(open: boolean, onClose: () => void) {
  const id = useId();
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  useEffect(() => {
    if (!open) return;
    const marker = `sheet${id}`;
    openSheets.add(marker);
    const state = window.history.state as { aafSheet?: string; aafDepth?: number } | null;
    let depth: number;
    if (state?.aafSheet === marker) {
      depth = state.aafDepth ?? 1;
    } else {
      depth = (state?.aafDepth ?? 0) + 1;
      window.history.pushState({ ...window.history.state, aafSheet: marker, aafDepth: depth }, '');
    }
    const onPop = () => {
      const current = (window.history.state?.aafDepth as number | undefined) ?? 0;
      if (current < depth) onCloseRef.current();
    };
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      openSheets.delete(marker);
      setTimeout(() => {
        if (!openSheets.has(marker) && window.history.state?.aafSheet === marker) window.history.back();
      }, 0);
    };
  }, [open, id]);
}

export function Sheet({
  open,
  onClose,
  title,
  children,
  header,
  footer,
  detents = DEFAULT_DETENTS,
  presentation = 'auto',
  maxWidth,
  contentKey,
}: SheetProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const wide = useMediaQuery('(min-width: 640px)');
  const asDialog = presentation === 'auto' && wide;
  const [mounted, setMounted] = useState(open);
  const [detent, setDetent] = useState<Detent>(detents[0] ?? 'large');

  if (open && !mounted) {
    setMounted(true);
    setDetent(detents[0] ?? 'large');
  }

  const y = useMotionValue(10000);
  const height = useMotionValue(1);
  const restY = useMotionValue(0);
  const scrim = useTransform(() => {
    const h = height.get();
    const rest = restY.get();
    const span = Math.max(1, h - rest);
    return Math.min(1, Math.max(0, (h - y.get()) / span));
  });
  const dialogOpacity = useMotionValue(0);
  const dialogScale = useMotionValue(0.96);

  const fitOnly = detents.length === 1 && detents[0] === 'fit';

  const positionFor = useCallback(
    (which: Detent): number => {
      const h = height.get();
      if (which === 'medium') return Math.max(0, h - Math.round(window.innerHeight * MEDIUM_FRACTION));
      return 0;
    },
    [height],
  );

  const lowestRest = useCallback(() => Math.max(0, ...detents.map((d) => positionFor(d))), [detents, positionFor]);

  const goTo = useCallback(
    (which: Detent, velocity = 0) => {
      setDetent(which);
      restY.set(lowestRest());
      animate(y, positionFor(which), { ...SPRING, velocity: velocity * 1000 });
    },
    [lowestRest, positionFor, restY, y],
  );

  // Open: show the dialog, measure and slide in.
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    const panel = panelRef.current;
    if (!open || !dialog || !panel) return;
    if (!dialog.open) {
      try {
        dialog.showModal();
      } catch {
        dialog.setAttribute('open', '');
      }
    }
    lockScroll();
    if (asDialog) {
      dialogOpacity.set(0);
      dialogScale.set(0.96);
      animate(dialogOpacity, 1, { duration: 0.18, ease: 'easeOut' });
      animate(dialogScale, 1, { ...SPRING, visualDuration: 0.3 });
    } else {
      const h = panel.offsetHeight;
      height.set(h);
      const first = detents[0] ?? 'large';
      restY.set(lowestRest());
      y.set(h + 24);
      animate(y, positionFor(first), { type: 'tween', duration: 0.5, ease: [0.32, 0.72, 0, 1] });
    }
    return () => unlockScroll();
    // Opening is driven by `open` alone; the other values are stable motion values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, asDialog]);

  // Close: slide out, then close the dialog.
  useEffect(() => {
    if (open || !mounted) return;
    const dialog = dialogRef.current;
    const finish = () => {
      if (dialog?.open) dialog.close();
      setMounted(false);
    };
    if (asDialog) {
      animate(dialogOpacity, 0, { duration: 0.14 });
      const controls = animate(dialogScale, 0.97, { duration: 0.14 });
      controls.then(finish);
      return () => controls.stop();
    }
    const controls = animate(y, height.get() + 24, CLOSE);
    controls.then(finish);
    return () => controls.stop();
  }, [open, mounted, asDialog, dialogOpacity, dialogScale, height, y]);

  // Keep measurements right when the viewport changes, such as when the keyboard opens.
  useEffect(() => {
    if (!open || asDialog) return;
    const panel = panelRef.current;
    if (!panel || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      height.set(panel.offsetHeight);
      restY.set(lowestRest());
    });
    observer.observe(panel);
    return () => observer.disconnect();
  }, [open, asDialog, height, lowestRest, restY]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [contentKey]);

  useBackToClose(open, onClose);

  const settle = useCallback(
    (velocity: number) => {
      const current = y.get();
      const points = detents.map((d) => ({ detent: d, y: positionFor(d) })).sort((a, b) => a.y - b.y);
      const lowest = points[points.length - 1]!;
      const visible = height.get() - lowest.y;
      if (current > lowest.y + visible * DISMISS_FRACTION || (velocity > VELOCITY_THRESHOLD && current >= lowest.y - 8)) {
        onClose();
        return;
      }
      let target = points[0]!;
      if (Math.abs(velocity) > VELOCITY_THRESHOLD) {
        target =
          velocity > 0
            ? (points.find((p) => p.y > current + 4) ?? lowest)
            : ([...points].reverse().find((p) => p.y < current - 4) ?? points[0]!);
      } else {
        target = points.reduce((best, p) => (Math.abs(p.y - current) < Math.abs(best.y - current) ? p : best), points[0]!);
      }
      goTo(target.detent, velocity);
    },
    [detents, goTo, height, onClose, positionFor, y],
  );

  // Drag from the grabber and header, with mouse, pen or touch. Capture starts
  // only after the pointer moves, so a tap on the grabber still counts as a click.
  const drag = useRef<{ startY: number; startSheet: number; active: boolean; samples: Array<[number, number]> } | null>(null);
  const suppressClick = useRef(false);

  const rubber = (value: number) => (value < 0 ? -Math.min(28, Math.sqrt(-value) * 2.2) : value);

  const velocityOf = (samples: Array<[number, number]>) => {
    if (samples.length < 2) return 0;
    const last = samples[samples.length - 1]!;
    const first = samples.find((s) => last[0] - s[0] < 100) ?? samples[0]!;
    const dt = last[0] - first[0];
    return dt > 0 ? (last[1] - first[1]) / dt : 0;
  };

  const onHandlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (asDialog || event.button !== 0) return;
    if ((event.target as Element).closest('button:not([data-grabber]), a, input, textarea, select, [data-no-drag]')) return;
    drag.current = { startY: event.clientY, startSheet: y.get(), active: false, samples: [[event.timeStamp, event.clientY]] };
  };
  const onHandlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const state = drag.current;
    if (!state) return;
    const dy = event.clientY - state.startY;
    if (!state.active) {
      if (Math.abs(dy) < 4) return;
      state.active = true;
      y.stop();
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // The pointer may already be gone.
      }
    }
    state.samples.push([event.timeStamp, event.clientY]);
    if (state.samples.length > 8) state.samples.shift();
    y.set(rubber(state.startSheet + dy));
  };
  const onHandlePointerUp = () => {
    const state = drag.current;
    drag.current = null;
    if (!state?.active) return;
    suppressClick.current = true;
    setTimeout(() => {
      suppressClick.current = false;
    }, 0);
    settle(velocityOf(state.samples));
  };

  // Pull down from the top of the content, or pull up to expand from the medium detent.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || !open || asDialog) return;
    let startX = 0;
    let startY = 0;
    let startSheet = 0;
    let decided = false;
    let dragging = false;
    let ignore = false;
    let samples: Array<[number, number]> = [];

    const onStart = (event: TouchEvent) => {
      const touch = event.touches[0];
      ignore = event.touches.length !== 1 || !!(event.target as Element).closest('input[type="range"], textarea, [data-no-drag]');
      if (!touch || ignore) return;
      startX = touch.clientX;
      startY = touch.clientY;
      startSheet = y.get();
      decided = false;
      dragging = false;
      samples = [[event.timeStamp, touch.clientY]];
    };
    const onMove = (event: TouchEvent) => {
      const touch = event.touches[0];
      if (!touch || ignore) return;
      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;
      if (!decided) {
        if (Math.abs(dy) < 6 && Math.abs(dx) < 6) return;
        decided = true;
        if (Math.abs(dx) > Math.abs(dy)) return;
        const atTop = el.scrollTop <= 0;
        const expandable = detents.includes('large') && y.get() > 1;
        dragging = (dy > 0 && atTop) || (dy < 0 && expandable);
        if (dragging) y.stop();
      }
      if (!dragging) return;
      event.preventDefault();
      samples.push([event.timeStamp, touch.clientY]);
      if (samples.length > 8) samples.shift();
      y.set(rubber(startSheet + dy));
    };
    const onEnd = () => {
      if (dragging) settle(velocityOf(samples));
      dragging = false;
      decided = false;
    };
    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: false });
    el.addEventListener('touchend', onEnd);
    el.addEventListener('touchcancel', onEnd);
    return () => {
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onEnd);
    };
  }, [open, asDialog, detents, settle, y]);

  if (!mounted) return null;

  const canResize = !fitOnly && detents.length > 1;
  const toggleDetent = () => {
    if (!canResize || suppressClick.current) return;
    goTo(detent === 'large' ? (detents.find((d) => d !== 'large') ?? 'large') : 'large');
  };

  const headerRow = (
    <div className="flex min-h-[52px] items-center gap-2 pl-5 pr-2.5">
      <div className="min-w-0 flex-1">
        {header ?? (
          <h2 id={titleId} className="truncate text-[17px] font-semibold tracking-tight">
            {title}
          </h2>
        )}
      </div>
      <button type="button" className="btn btn-secondary btn-icon btn-sm sq" onClick={onClose} aria-label="Close">
        <Icon name="close" size={18} />
      </button>
    </div>
  );

  return (
    <dialog
      ref={dialogRef}
      className="sheet-dialog"
      aria-labelledby={header ? undefined : titleId}
      aria-label={header ? title : undefined}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      {asDialog ? (
        <>
          <motion.div className="absolute inset-0 bg-[var(--scrim)]" style={{ opacity: dialogOpacity }} onClick={onClose} aria-hidden />
          <div className="pointer-events-none absolute inset-0 grid place-items-center p-6">
            <motion.div
              ref={panelRef}
              tabIndex={-1}
              autoFocus
              data-sheet-panel
              className="sq r-xl pointer-events-auto flex max-h-[min(86dvh,860px)] w-full flex-col overflow-hidden border border-line bg-surface shadow-[var(--shadow-pop)]"
              style={{ maxWidth: maxWidth ?? 520, opacity: dialogOpacity, scale: dialogScale }}
            >
              <div className="pt-2">{headerRow}</div>
              <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
                {children}
              </div>
              {footer ? <div className="border-t border-line px-5 py-3">{footer}</div> : null}
            </motion.div>
          </div>
        </>
      ) : (
        <>
          <motion.div className="absolute inset-0 bg-[var(--scrim)]" style={{ opacity: scrim }} onClick={onClose} aria-hidden />
          <motion.div
            ref={panelRef}
            tabIndex={-1}
            autoFocus
            data-sheet-panel
            className="sq-top r-xl absolute inset-x-0 bottom-0 mx-auto flex flex-col overflow-hidden bg-surface shadow-[var(--shadow-pop)]"
            style={{
              y,
              maxWidth: maxWidth ?? 680,
              height: fitOnly ? 'auto' : 'calc(100dvh - var(--safe-top) - 10px)',
              maxHeight: 'calc(100dvh - var(--safe-top) - 10px)',
            }}
          >
            <div
              className="shrink-0 touch-none select-none"
              onPointerDown={onHandlePointerDown}
              onPointerMove={onHandlePointerMove}
              onPointerUp={onHandlePointerUp}
              onPointerCancel={onHandlePointerUp}
            >
              <div className="flex h-5 items-end justify-center">
                <button
                  type="button"
                  data-grabber
                  tabIndex={canResize ? 0 : -1}
                  aria-label={canResize ? (detent === 'large' ? 'Make smaller' : 'Expand') : undefined}
                  aria-hidden={canResize ? undefined : true}
                  onClick={toggleDetent}
                  className="grid h-5 w-16 place-items-center"
                >
                  <span className="block h-[5px] w-9 rounded-[3px] bg-line-strong" />
                </button>
              </div>
              {headerRow}
            </div>
            <div
              ref={scrollRef}
              className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
              style={{ paddingBottom: footer ? undefined : 'var(--safe-bottom)' }}
            >
              {children}
            </div>
            {footer ? (
              <div className="shrink-0 border-t border-line px-5 pt-3" style={{ paddingBottom: 'calc(12px + var(--safe-bottom))' }}>
                {footer}
              </div>
            ) : null}
          </motion.div>
        </>
      )}
    </dialog>
  );
}
