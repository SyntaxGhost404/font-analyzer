'use client';

import { useEffect } from 'react';
import { ErrorPanel } from '@/components/ui/ErrorPanel';

export default function RouteError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="mx-auto w-full max-w-[680px] px-4 pt-[calc(var(--safe-top)+24px)] lg:px-8 lg:pt-16">
      <ErrorPanel
        error={{
          code: 'INTERNAL',
          message: 'This screen ran into a problem.',
          hint: 'Try again. Your saved fonts are safe.',
          detail: [error.name, error.message, error.digest ? `Digest ${error.digest}` : null].filter(Boolean).join(': '),
        }}
        onRetry={reset}
      />
    </div>
  );
}
