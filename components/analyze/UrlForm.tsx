'use client';

import { useId, useRef, useState } from 'react';
import { describeError } from '@/lib/shared/errors';
import { extractUrlFromText, normalizeInputUrl } from '@/lib/shared/url';
import { haptic, isTouchDevice, pasteShortcut, readClipboard, useHydrated } from '@/lib/client/device';
import { Icon } from '@/components/icons';
import { toast } from '@/components/ui/Toast';

interface UrlFormProps {
  initial?: string;
  onSubmit: (url: string) => void;
  autoFocus?: boolean;
  compact?: boolean;
  busy?: boolean;
}

export function UrlForm({ initial = '', onSubmit, autoFocus, compact, busy }: UrlFormProps) {
  const [value, setValue] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const id = useId();
  const hydrated = useHydrated();
  const canPaste = hydrated && typeof navigator !== 'undefined' && !!navigator.clipboard?.readText;

  const submitValue = (raw: string) => {
    const result = normalizeInputUrl(raw);
    if (!result.ok) {
      const { message, hint } = describeError(result.code);
      setError(hint ? `${message} ${hint}` : message);
      haptic([12, 40, 12]);
      inputRef.current?.focus();
      return;
    }
    setError(null);
    inputRef.current?.blur();
    onSubmit(result.url);
  };

  const paste = async () => {
    const result = await readClipboard();
    if (result.ok) {
      const text = extractUrlFromText(result.text);
      setValue(text);
      submitValue(text);
      return;
    }
    inputRef.current?.focus();
    if (result.reason === 'empty') {
      toast('Your clipboard is empty.');
    } else {
      toast({
        message: isTouchDevice()
          ? 'Your browser blocked the paste button. Press and hold the field, then tap Paste.'
          : `Your browser blocked the paste button. Press ${pasteShortcut()} in the field instead.`,
        duration: 6000,
      });
    }
  };

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        submitValue(value);
      }}
    >
      <label htmlFor={id} className="sr-only">
        Website address
      </label>
      <div className={`field sq sq-focus-within ${compact ? '!min-h-11' : ''}`} data-invalid={error ? 'true' : undefined}>
        <Icon name="link" size={20} className="shrink-0 text-ink-3" />
        <input
          ref={inputRef}
          id={id}
          type="url"
          inputMode="url"
          autoComplete="url"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
          placeholder="Paste a link, like stripe.com"
          value={value}
          autoFocus={autoFocus}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={(event) => {
            setValue(event.target.value);
            if (error) setError(null);
          }}
          className="px-1.5 text-[16px]"
        />
        {value ? (
          <button
            type="button"
            className="btn btn-ghost btn-icon btn-sm sq shrink-0"
            aria-label="Clear"
            onClick={() => {
              setValue('');
              setError(null);
              inputRef.current?.focus();
            }}
          >
            <Icon name="close" size={18} />
          </button>
        ) : canPaste ? (
          <button type="button" className="btn btn-ghost btn-sm sq shrink-0" onClick={paste}>
            <Icon name="paste" size={18} />
            <span className={compact ? 'sr-only sm:not-sr-only' : ''}>Paste</span>
          </button>
        ) : null}
        <button type="submit" className={`btn btn-primary sq shrink-0 ${compact ? 'btn-sm' : 'btn-sm !min-h-10'}`} disabled={busy} aria-label="Analyze">
          <span className="hidden sm:inline">Analyze</span>
          <Icon name="arrowRight" size={18} className="sm:hidden" />
        </button>
      </div>
      {error ? (
        <p id={`${id}-error`} role="alert" className="mt-2 px-1 text-[14px] leading-snug text-danger">
          {error}
        </p>
      ) : null}
    </form>
  );
}
