'use client';

import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { Icon, type IconName } from '@/components/icons';

export interface MenuItem {
  label: string;
  icon?: IconName;
  onSelect: () => void;
  danger?: boolean;
  disabled?: boolean;
}

interface MenuProps {
  /** Accessible name of the trigger button. */
  label: string;
  items: MenuItem[];
  trigger?: ReactNode;
  triggerClassName?: string;
  align?: 'start' | 'end';
}

// A pull-down menu in the top layer (popover API), so it also works inside
// sheets. Light dismiss and Escape come from the browser.

export function Menu({ label, items, trigger, triggerClassName = 'btn btn-ghost btn-icon btn-sm sq', align = 'end' }: MenuProps) {
  const id = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  // Positioned before it shows, from an estimate, then corrected once measured.
  const place = (measured: boolean) => {
    const button = triggerRef.current;
    const menu = menuRef.current;
    if (!button || !menu) return;
    const rect = button.getBoundingClientRect();
    const width = measured ? menu.offsetWidth : 240;
    const height = measured ? menu.offsetHeight : items.length * 44 + 14;
    const margin = 8;
    let left = align === 'end' ? rect.right - width : rect.left;
    left = Math.min(Math.max(margin, left), window.innerWidth - width - margin);
    let top = rect.bottom + 6;
    if (top + height > window.innerHeight - margin) top = Math.max(margin, rect.top - height - 6);
    menu.style.left = `${Math.round(left)}px`;
    menu.style.top = `${Math.round(top)}px`;
  };

  const focusItem = (index: number) => {
    const buttons = menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)');
    if (!buttons?.length) return;
    buttons[(index + buttons.length) % buttons.length]?.focus();
  };

  const onMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const buttons = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ?? []);
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      focusItem(index + 1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      focusItem(index - 1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      focusItem(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      focusItem(buttons.length - 1);
    } else if (event.key === 'Tab') {
      if (menuRef.current?.matches(':popover-open')) menuRef.current.hidePopover();
    }
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={triggerClassName}
        aria-label={label}
        aria-haspopup="menu"
        aria-controls={id}
        popoverTarget={id}
        onClick={() => {
          // Browsers without the popover API get a plain toggle.
          if (!('popover' in HTMLElement.prototype)) {
            const menu = menuRef.current;
            if (!menu) return;
            if (menu.toggleAttribute('data-open')) place(true);
          }
        }}
      >
        {trigger ?? <Icon name="more" size={20} />}
      </button>
      <div
        ref={menuRef}
        id={id}
        popover="auto"
        role="menu"
        aria-label={label}
        onKeyDown={onMenuKeyDown}
        onBeforeToggle={(event) => {
          if ((event as unknown as { newState?: string }).newState === 'open') place(false);
        }}
        onToggle={(event) => {
          const opened = (event as unknown as { newState?: string }).newState === 'open';
          triggerRef.current?.setAttribute('aria-expanded', String(opened));
          if (opened) {
            place(true);
            requestAnimationFrame(() => focusItem(0));
          }
        }}
        className="menu-popover sq r-lg m-0 min-w-[220px] max-w-[min(320px,calc(100vw-16px))] border border-line bg-surface p-1.5 text-ink shadow-[var(--shadow-pop)]"
      >
        {items.map((item) => (
          <button
            key={item.label}
            type="button"
            role="menuitem"
            disabled={item.disabled}
            onClick={() => {
              const menu = menuRef.current;
              if (menu?.matches(':popover-open')) menu.hidePopover();
              menu?.removeAttribute('data-open');
              item.onSelect();
            }}
            className={`sq r-md flex min-h-11 w-full items-center gap-3 px-3 text-left text-[15px] font-medium outline-none transition-colors hover:bg-surface-2 focus-visible:bg-surface-2 disabled:opacity-45 ${
              item.danger ? 'text-danger' : ''
            }`}
          >
            {item.icon ? <Icon name={item.icon} size={18} /> : null}
            <span className="min-w-0 flex-1 truncate">{item.label}</span>
          </button>
        ))}
      </div>
    </>
  );
}
