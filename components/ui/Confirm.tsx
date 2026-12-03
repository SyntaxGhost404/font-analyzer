'use client';

import { createMemoryStore } from '@/lib/client/store';
import { Sheet, type Detent } from './Sheet';
import { useStore } from '@/lib/client/store';

const FIT: Detent[] = ['fit'];

interface ConfirmRequest {
  title: string;
  message?: string;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
  resolve: (ok: boolean) => void;
}

const requests = createMemoryStore<ConfirmRequest | null>(null);
const closing = createMemoryStore(false);

/** Asks for confirmation. Resolves to true only when the person confirms. */
export function confirmAction(options: Omit<ConfirmRequest, 'resolve'>): Promise<boolean> {
  requests.get()?.resolve(false);
  return new Promise((resolve) => {
    closing.set(false);
    requests.set({ ...options, resolve });
  });
}

function settle(ok: boolean) {
  const request = requests.get();
  if (!request || closing.get()) return;
  closing.set(true);
  request.resolve(ok);
  // Keep the content while the sheet animates out.
  setTimeout(() => {
    if (requests.get() === request) requests.set(null);
  }, 400);
}

export function ConfirmHost() {
  const request = useStore(requests);
  const isClosing = useStore(closing);
  const open = !!request && !isClosing;
  return (
    <Sheet
      open={open}
      onClose={() => settle(false)}
      title={request?.title ?? ''}
      detents={FIT}
      maxWidth={420}
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" className="btn btn-secondary sq" onClick={() => settle(false)}>
            {request?.cancelLabel ?? 'Cancel'}
          </button>
          <button type="button" className={`btn sq ${request?.danger ? 'btn-danger' : 'btn-primary'}`} onClick={() => settle(true)}>
            {request?.confirmLabel ?? 'OK'}
          </button>
        </div>
      }
    >
      {request?.message ? <p className="px-5 pb-4 text-[15px] leading-relaxed text-ink-2">{request.message}</p> : <div className="h-2" />}
    </Sheet>
  );
}
