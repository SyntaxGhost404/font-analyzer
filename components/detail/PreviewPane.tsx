'use client';

import { useEffect, useRef, useState } from 'react';
import type { FontDetails, FontFamilyRecord, StyleGroup } from '@/lib/shared/types';
import type { FaceRef } from '@/lib/client/api';
import type { QueryState } from '@/lib/client/query';
import { styleLabel } from '@/lib/client/format';
import { useFace } from '@/lib/client/fonts';
import { previewTextStore, useDefaultPreview } from '@/lib/client/ui-state';
import { Icon } from '@/components/icons';
import { Slider } from '@/components/ui/controls';
import { faceStyle } from '@/components/fonts/family';
import { useStore } from '@/lib/client/store';

interface PreviewPaneProps {
  family: FontFamilyRecord;
  face: FaceRef | undefined;
  style: StyleGroup | undefined;
  onStyleChange: (key: string) => void;
  details: QueryState<FontDetails>;
  headline?: string;
}

const WATERFALL = [12, 16, 20, 28, 40, 56];
const CHARSET = ['ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz', '0123456789', '!?&@#%*()[]{}/.,:;’“”'];

const AXIS_NAMES: Record<string, string> = { wght: 'Weight', wdth: 'Width', slnt: 'Slant', ital: 'Italic', opsz: 'Optical size', GRAD: 'Grade' };

// Features browsers already turn on. Offering them as toggles would do nothing.
const ON_BY_DEFAULT = new Set(['calt', 'kern', 'liga', 'clig', 'ccmp', 'locl', 'mark', 'mkmk', 'rlig', 'rclt', 'curs', 'dist', 'abvm', 'blwm', 'init', 'medi', 'fina', 'isol', 'rvrn']);

function AutoGrowTextarea({ value, placeholder, style, label }: { value: string; placeholder: string; style: React.CSSProperties; label: string }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [value, placeholder, style.fontSize, style.fontFamily]);
  return (
    <textarea
      ref={ref}
      rows={1}
      aria-label={label}
      value={value}
      placeholder={placeholder}
      spellCheck={false}
      onChange={(event) => previewTextStore.set(event.target.value)}
      className="preview-input"
      style={style}
    />
  );
}

export function PreviewPane({ family, face, style, onStyleChange, details, headline }: PreviewPaneProps) {
  const typed = useStore(previewTextStore);
  const fallback = useDefaultPreview(headline);
  const text = typed.trim() ? typed : fallback;
  const [size, setSize] = useState(56);
  const [axisValues, setAxisValues] = useState<Record<string, number>>({});
  const [features, setFeatures] = useState<Record<string, boolean>>({});
  const { state, retry } = useFace(face);
  const faceFamily = state.status === 'ready' ? state.family : undefined;

  const info = details.status === 'success' ? details.data : undefined;
  const axes = info?.axes ?? [];
  const toggleable = (info?.features ?? []).filter((f) => f.toggleable && !ON_BY_DEFAULT.has(f.tag));
  // Sliders start where the preview is, not at the font's own default instance.
  const currentWeight = face ? (face.weightMin === face.weightMax ? face.weightMin : Math.min(Math.max(400, face.weightMin), face.weightMax)) : 400;
  const axisStart = (axis: { tag: string; min: number; max: number; default: number }) =>
    axis.tag === 'wght' ? Math.min(Math.max(currentWeight, axis.min), axis.max) : axis.default;
  const variation = Object.entries(axisValues)
    .map(([tag, value]) => `"${tag}" ${value}`)
    .join(', ');
  const featureSettings = Object.entries(features)
    .filter(([, on]) => on)
    .map(([tag]) => `"${tag}" 1`)
    .join(', ');

  const textStyle: React.CSSProperties = {
    ...faceStyle(face, faceFamily),
    fontVariationSettings: variation || undefined,
    fontFeatureSettings: featureSettings || undefined,
  };

  return (
    <div className="flex flex-col gap-6 px-5 pb-8 pt-4">
      {family.styles.length > 1 ? (
        <div data-no-drag className="no-scrollbar scroll-fade-x -mx-5 overflow-x-auto px-5">
          <div role="radiogroup" aria-label="Style" className="flex w-max gap-1.5 pr-5">
            {family.styles.map((s) => (
              <button key={s.key} type="button" role="radio" aria-checked={s.key === style?.key} className="chip sq" onClick={() => onStyleChange(s.key)}>
                {styleLabel(s)}
              </button>
            ))}
          </div>
        </div>
      ) : style ? (
        <p className="text-[14px] text-ink-3">{styleLabel(style)}</p>
      ) : null}

      <div className="relative min-h-[120px]">
        {state.status === 'error' ? (
          <div className="flex flex-col items-start gap-3 py-6">
            <p className="text-[15px] font-medium">{state.error.payload.message}</p>
            {state.error.payload.hint ? <p className="text-[14px] text-ink-2">{state.error.payload.hint}</p> : null}
            <button type="button" className="btn btn-outline btn-sm sq" onClick={retry}>
              <Icon name="refresh" size={16} />
              Try again
            </button>
          </div>
        ) : !face ? (
          <p className="py-6 text-[15px] text-ink-2">This font has no file to preview. The site names it but leaves it to each device.</p>
        ) : faceFamily ? (
          <AutoGrowTextarea
            label="Preview text. Type to change it."
            value={typed}
            placeholder={fallback}
            style={{ ...textStyle, fontSize: size, lineHeight: 1.12 }}
          />
        ) : (
          <div className="flex flex-col gap-3 py-2" aria-label="Loading font">
            <div className="skeleton sq r-sm h-12 w-[88%]" />
            <div className="skeleton sq r-sm h-12 w-[60%]" />
          </div>
        )}
      </div>

      <div className="flex flex-col gap-1">
        <Slider label="Size" value={size} min={12} max={160} onChange={setSize} format={(v) => `${v}px`} />
        {typed ? (
          <button type="button" className="btn btn-ghost btn-sm sq self-start" onClick={() => previewTextStore.set('')}>
            <Icon name="undo" size={16} />
            Reset text
          </button>
        ) : null}
      </div>

      {axes.length > 0 ? (
        <section aria-labelledby="axes-title" className="flex flex-col gap-1">
          <div className="flex min-h-9 items-center justify-between">
            <h3 id="axes-title" className="eyebrow">
              Variable axes
            </h3>
            {variation ? (
              <button type="button" className="btn btn-ghost btn-sm sq -mr-2" onClick={() => setAxisValues({})}>
                Reset
              </button>
            ) : null}
          </div>
          {axes.map((axis) => (
            <Slider
              key={axis.tag}
              label={AXIS_NAMES[axis.tag] ?? axis.name ?? axis.tag}
              value={axisValues[axis.tag] ?? axisStart(axis)}
              min={axis.min}
              max={axis.max}
              step={axis.max - axis.min <= 2 ? 0.01 : axis.max - axis.min <= 30 ? 0.5 : 1}
              onChange={(value) => setAxisValues((current) => ({ ...current, [axis.tag]: value }))}
              format={(value) => String(Math.round(value * 100) / 100)}
            />
          ))}
        </section>
      ) : null}

      {toggleable.length > 0 ? (
        <section aria-labelledby="features-title">
          <h3 id="features-title" className="eyebrow mb-2">
            OpenType features
          </h3>
          <div className="flex flex-wrap gap-1.5">
            {toggleable.map((feature) => (
              <button
                key={feature.tag}
                type="button"
                aria-pressed={!!features[feature.tag]}
                className="chip sq"
                onClick={() => setFeatures((current) => ({ ...current, [feature.tag]: !current[feature.tag] }))}
                title={feature.tag}
              >
                {feature.name}
                <span className="font-mono text-[11px] opacity-60">{feature.tag}</span>
              </button>
            ))}
          </div>
        </section>
      ) : null}

      {faceFamily ? (
        <>
          <section aria-labelledby="waterfall-title">
            <h3 id="waterfall-title" className="eyebrow mb-2">
              Sizes
            </h3>
            <div className="flex flex-col divide-y divide-line">
              {WATERFALL.map((px) => (
                <div key={px} className="flex items-baseline gap-3 py-2">
                  <span className="tabular w-9 shrink-0 font-mono text-[12px] text-ink-3">{px}</span>
                  <p className="min-w-0 flex-1 truncate" style={{ ...textStyle, fontSize: px, lineHeight: 1.25 }}>
                    {text}
                  </p>
                </div>
              ))}
            </div>
          </section>
          <section aria-labelledby="charset-title">
            <h3 id="charset-title" className="eyebrow mb-2">
              Characters
            </h3>
            <div className="flex flex-col gap-1 break-all" style={{ ...textStyle, fontSize: 26, lineHeight: 1.3 }}>
              {CHARSET.map((line) => (
                <p key={line}>{line}</p>
              ))}
            </div>
          </section>
        </>
      ) : null}
    </div>
  );
}
