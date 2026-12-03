'use client';

import { motion } from 'motion/react';
import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { Icon, type IconName } from '@/components/icons';

// Segmented
export interface SegmentOption<T extends string> {
  value: T;
  label: string;
  icon?: IconName;
}

interface SegmentedProps<T extends string> {
  value: T;
  onChange: (value: T) => void;
  options: SegmentOption<T>[];
  /** Accessible name for the group. */
  label: string;
  /** Tabs control panels; radios pick a value. */
  role?: 'radio' | 'tab';
  /** Panel id prefix, used with role="tab". */
  panelId?: string;
  className?: string;
}

export function Segmented<T extends string>({ value, onChange, options, label, role = 'radio', panelId, className = '' }: SegmentedProps<T>) {
  const id = useId();
  const refs = useRef<Array<HTMLButtonElement | null>>([]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const index = options.findIndex((o) => o.value === value);
    let next = -1;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (index + 1) % options.length;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (index - 1 + options.length) % options.length;
    if (event.key === 'Home') next = 0;
    if (event.key === 'End') next = options.length - 1;
    if (next < 0) return;
    event.preventDefault();
    const option = options[next]!;
    onChange(option.value);
    refs.current[next]?.focus();
  };

  return (
    <div
      role={role === 'tab' ? 'tablist' : 'radiogroup'}
      aria-label={label}
      className={`segmented sq ${className}`}
      onKeyDown={onKeyDown}
    >
      {options.map((option, index) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            ref={(node) => {
              refs.current[index] = node;
            }}
            type="button"
            role={role}
            id={role === 'tab' && panelId ? `${panelId}-tab-${option.value}` : undefined}
            aria-controls={role === 'tab' && panelId ? `${panelId}-panel-${option.value}` : undefined}
            aria-selected={role === 'tab' ? selected : undefined}
            aria-checked={role === 'radio' ? selected : undefined}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(option.value)}
            className="sq inline-flex items-center justify-center gap-1.5"
          >
            {selected ? (
              <motion.span
                layoutId={`segment-${id}`}
                className="sq absolute inset-0 bg-surface shadow-[0_1px_2px_oklch(0_0_0/0.08),0_0_0_1px_var(--line)]"
                style={{ ['--r' as string]: 'var(--r-sm)' }}
                transition={{ type: 'spring', visualDuration: 0.28, bounce: 0.12 }}
              />
            ) : null}
            <span className="relative inline-flex items-center gap-1.5">
              {option.icon ? <Icon name={option.icon} size={16} /> : null}
              {option.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}

// Switch
interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
}

export function Switch({ checked, onChange, label, description, disabled }: SwitchProps) {
  const id = useId();
  return (
    <div className="flex min-h-[52px] items-center gap-4">
      <div className="min-w-0 flex-1">
        <label htmlFor={id} className="block text-[15px] font-medium">
          {label}
        </label>
        {description ? <p className="text-sm text-ink-3">{description}</p> : null}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className="sq relative h-[30px] w-[50px] shrink-0 transition-colors duration-200 disabled:opacity-45"
        style={{ ['--r' as string]: '9px', background: checked ? 'var(--accent)' : 'var(--surface-3)' }}
      >
        <span
          className="sq absolute left-[3px] top-[3px] h-6 w-6 bg-[oklch(1_0_0)] shadow-[0_1px_3px_oklch(0_0_0/0.25)] transition-transform duration-200 ease-[var(--ease-out-soft)]"
          style={{ ['--r' as string]: '7px', transform: checked ? 'translateX(20px)' : 'translateX(0)' }}
        />
      </button>
    </div>
  );
}

// Slider
interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  format?: (value: number) => string;
  hideLabel?: boolean;
}

export function Slider({ label, value, min, max, step = 1, onChange, format, hideLabel }: SliderProps) {
  const id = useId();
  const fill = max > min ? ((value - min) / (max - min)) * 100 : 0;
  return (
    <div className="flex min-w-0 items-center gap-3">
      <label htmlFor={id} className={hideLabel ? 'sr-only' : 'shrink-0 text-sm font-medium text-ink-2'}>
        {label}
      </label>
      <input
        id={id}
        type="range"
        className="range min-w-0 flex-1"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        style={{ ['--fill' as string]: `${fill}%` }}
        aria-valuetext={format ? format(value) : undefined}
      />
      <output htmlFor={id} className="tabular w-12 shrink-0 text-right font-mono text-[13px] text-ink-2">
        {format ? format(value) : value}
      </output>
    </div>
  );
}

// Notice
interface NoticeProps {
  tone?: 'info' | 'warn' | 'danger';
  title?: string;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}

const NOTICE_ICON: Record<NonNullable<NoticeProps['tone']>, IconName> = { info: 'info', warn: 'warning', danger: 'warning' };

/** A short message with a status tile. Yellow appears only as the tile behind a dark icon. */
export function Notice({ tone = 'info', title, children, action, className = '' }: NoticeProps) {
  const tile =
    tone === 'warn'
      ? 'bg-warn text-[oklch(0.2_0_0)]'
      : tone === 'danger'
        ? 'bg-danger text-[oklch(0.99_0_0)]'
        : 'bg-surface-3 text-ink';
  return (
    <div className={`card sq flex gap-3 p-3.5 ${className}`}>
      <span className={`sq grid h-7 w-7 shrink-0 place-items-center ${tile}`} style={{ ['--r' as string]: '8px' }}>
        <Icon name={NOTICE_ICON[tone]} size={16} strokeWidth={2} />
      </span>
      <div className="min-w-0 flex-1 pt-0.5 text-[15px] leading-snug">
        {title ? <p className="font-semibold">{title}</p> : null}
        {children ? <div className={title ? 'mt-0.5 text-ink-2' : ''}>{children}</div> : null}
        {action ? <div className="mt-2.5">{action}</div> : null}
      </div>
    </div>
  );
}

// Others
export function SectionTitle({ children, action, id }: { children: ReactNode; action?: ReactNode; id?: string }) {
  return (
    <div className="flex min-h-9 items-center justify-between gap-3">
      <h2 id={id} className="eyebrow">
        {children}
      </h2>
      {action}
    </div>
  );
}

export function KeyValue({ label, children, mono }: { label: string; children: ReactNode; mono?: boolean }) {
  return (
    <div className="grid grid-cols-[minmax(96px,34%)_1fr] gap-3 py-2.5">
      <dt className="text-sm text-ink-3">{label}</dt>
      <dd className={`min-w-0 break-words text-[15px] ${mono ? 'font-mono text-[13px] leading-6' : ''}`}>{children}</dd>
    </div>
  );
}
