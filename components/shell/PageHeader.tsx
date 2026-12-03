import type { ReactNode } from 'react';

/** A sticky header for phones. On large screens it becomes a page title row. */
export function PageHeader({
  title,
  actions,
  leading,
  subtitle,
  narrow,
}: {
  title: ReactNode;
  actions?: ReactNode;
  leading?: ReactNode;
  subtitle?: ReactNode;
  /** Matches pages that use a single reading column. */
  narrow?: boolean;
}) {
  return (
    <header className="page-header sticky top-0 z-30 border-b border-transparent bg-bg lg:static lg:border-0" style={{ paddingTop: 'var(--safe-top)' }}>
      <div className={`mx-auto flex min-h-[var(--top-bar)] w-full items-center gap-2 px-4 lg:min-h-[76px] lg:px-8 lg:pt-4 ${narrow ? 'max-w-[680px]' : 'max-w-[1200px]'}`}>
        {leading}
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[17px] font-semibold tracking-tight lg:text-[26px] lg:tracking-[-0.02em]">{title}</h1>
          {subtitle ? <div className="truncate text-[13px] text-ink-3 lg:text-[15px]">{subtitle}</div> : null}
        </div>
        {actions ? <div className="flex shrink-0 items-center gap-1">{actions}</div> : null}
      </div>
    </header>
  );
}
