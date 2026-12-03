'use client';

import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { analysisStore } from '@/lib/client/analysis';
import { libraryStore, settingsStore } from '@/lib/client/data';
import { useOnline } from '@/lib/client/device';
import { BrandMark, Icon, type IconName } from '@/components/icons';
import { ConfirmHost } from '@/components/ui/Confirm';
import { Toaster } from '@/components/ui/Toast';
import { useStore } from '@/lib/client/store';

interface NavItem {
  href: string;
  label: string;
  icon: IconName;
  match: (path: string) => boolean;
}

function useNavItems(): NavItem[] {
  const analysis = useStore(analysisStore);
  const current = analysis.status === 'idle' ? null : analysis.url;
  return [
    {
      href: current ? `/?url=${encodeURIComponent(current)}` : '/',
      label: 'Analyze',
      icon: 'scan',
      match: (path) => path === '/',
    },
    { href: '/library', label: 'Library', icon: 'library', match: (path) => path.startsWith('/library') },
    { href: '/settings', label: 'Settings', icon: 'settings', match: (path) => path.startsWith('/settings') },
  ];
}

function useThemeSync() {
  const { theme } = useStore(settingsStore);
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'system') delete root.dataset.theme;
    else root.dataset.theme = theme;
    const metas = document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]');
    metas.forEach((meta) => {
      if (!meta.dataset.original) meta.dataset.original = meta.content;
      meta.content = theme === 'light' ? '#f7f7f7' : theme === 'dark' ? '#0a0a0a' : (meta.dataset.original ?? meta.content);
    });
  }, [theme]);
}

function OfflineBanner() {
  const online = useOnline();
  return (
    <AnimatePresence initial={false}>
      {!online ? (
        <motion.div
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: 'auto', opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={{ duration: 0.24, ease: [0.32, 0.72, 0, 1] }}
          className="overflow-hidden"
          role="status"
        >
          <div className="flex items-center justify-center gap-2 bg-ink px-4 py-2 text-[14px] font-medium text-inverse" style={{ paddingTop: 'calc(8px + var(--safe-top))' }}>
            <Icon name="offline" size={16} />
            You’re offline. Saved fonts still work.
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

function Sidebar({ items, path }: { items: NavItem[]; path: string }) {
  const saved = useStore(libraryStore).length;
  return (
    <aside className="sticky top-0 hidden h-dvh w-[248px] shrink-0 flex-col border-r border-line px-3 py-5 lg:flex">
      <Link href="/" className="sq r-md mb-6 flex items-center gap-2.5 px-2.5 py-1.5" aria-label="Analyze Any Font, start over">
        <BrandMark size={30} />
        <span className="text-[15px] font-semibold tracking-tight">Analyze Any Font</span>
      </Link>
      <nav aria-label="Main" className="flex flex-col gap-0.5">
        {items.map((item) => {
          const active = item.match(path);
          return (
            <Link
              key={item.label}
              href={item.href}
              aria-current={active ? 'page' : undefined}
              className={`sq r-md relative flex min-h-11 items-center gap-3 px-3 text-[15px] font-medium transition-colors ${
                active ? 'text-ink' : 'text-ink-2 hover:bg-surface-2 hover:text-ink'
              }`}
            >
              {active ? (
                <motion.span
                  layoutId="sidebar-active"
                  className="sq r-md absolute inset-0 bg-surface-3"
                  transition={{ type: 'spring', visualDuration: 0.3, bounce: 0.1 }}
                />
              ) : null}
              <span className="relative">
                <Icon name={item.icon} size={20} />
              </span>
              <span className="relative flex-1">{item.label}</span>
              {item.label === 'Library' && saved > 0 ? (
                <span className="tabular relative text-[13px] text-ink-3">{saved}</span>
              ) : null}
            </Link>
          );
        })}
      </nav>
      <p className="mt-auto px-3 text-[13px] leading-snug text-ink-3">Font files belong to their owners. Check each license before you use a font.</p>
    </aside>
  );
}

function TabBar({ items, path }: { items: NavItem[]; path: string }) {
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-bg lg:hidden"
      style={{ paddingBottom: 'var(--safe-bottom)', paddingLeft: 'var(--safe-left)', paddingRight: 'var(--safe-right)' }}
    >
      <ul className="mx-auto grid h-[var(--tab-bar)] max-w-[560px] grid-cols-3">
        {items.map((item) => {
          const active = item.match(path);
          return (
            <li key={item.label} className="flex">
              <Link
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={`flex flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-colors ${
                  active ? 'text-ink' : 'text-ink-3'
                }`}
              >
                <span className="relative grid h-8 w-14 place-items-center">
                  {active ? (
                    <motion.span
                      layoutId="tab-active"
                      className="sq absolute inset-0 bg-surface-3"
                      style={{ ['--r' as string]: '10px' }}
                      transition={{ type: 'spring', visualDuration: 0.3, bounce: 0.15 }}
                    />
                  ) : null}
                  <span className="relative">
                    <Icon name={item.icon} size={22} strokeWidth={active ? 2 : 1.75} />
                  </span>
                </span>
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const path = usePathname() ?? '/';
  const items = useNavItems();
  useThemeSync();

  return (
    <MotionConfig reducedMotion="user">
      <a
        href="#main"
        className="sq r-md fixed left-3 top-3 z-[60] -translate-y-20 bg-ink px-4 py-2.5 text-sm font-semibold text-inverse focus:translate-y-0"
      >
        Skip to content
      </a>
      <div className="flex min-h-dvh">
        <Sidebar items={items} path={path} />
        <div className="flex min-w-0 flex-1 flex-col">
          <OfflineBanner />
          <main id="main" className="app-main flex-1" style={{ paddingLeft: 'var(--safe-left)', paddingRight: 'var(--safe-right)' }}>
            {children}
          </main>
        </div>
      </div>
      <TabBar items={items} path={path} />
      <Toaster />
      <ConfirmHost />
    </MotionConfig>
  );
}
