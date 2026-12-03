'use client';

import { useState, type ReactNode } from 'react';
import type { EmbeddingInfo, FontDetails, FontFamilyRecord } from '@/lib/shared/types';
import { displayUrl } from '@/lib/shared/url';
import { googleFontsUrl } from '@/lib/shared/font-names';
import type { FaceRef } from '@/lib/client/api';
import { copyText } from '@/lib/client/device';
import { FORMAT_LABELS, ROLE_LABELS, cssFamilyValue, formatBytes, formatDate, plural } from '@/lib/client/format';
import { useFace, googleCssUrl } from '@/lib/client/fonts';
import type { QueryState } from '@/lib/client/query';
import { Icon } from '@/components/icons';
import { ErrorPanel } from '@/components/ui/ErrorPanel';
import { KeyValue, Notice } from '@/components/ui/controls';
import { toast } from '@/components/ui/Toast';

const EMBEDDING: Record<EmbeddingInfo['level'], string> = {
  installable: 'Installable. The file sets no embedding limits.',
  editable: 'Editable. It can be embedded in documents people edit.',
  preview: 'Preview and print only. It can be embedded for viewing, not editing.',
  restricted: 'Restricted. The file asks not to be embedded at all.',
};

function Section({ title, children, id }: { title: string; children: ReactNode; id: string }) {
  return (
    <section aria-labelledby={id}>
      <h3 id={id} className="eyebrow mb-1">
        {title}
      </h3>
      {children}
    </section>
  );
}

function Expandable({ text, lines = 4 }: { text: string; lines?: number }) {
  const [open, setOpen] = useState(false);
  const long = text.length > 220;
  return (
    <div>
      <p
        className="whitespace-pre-line text-[14px] leading-relaxed text-ink-2"
        style={!open && long ? { display: '-webkit-box', WebkitLineClamp: lines, WebkitBoxOrient: 'vertical', overflow: 'hidden' } : undefined}
      >
        {text}
      </p>
      {long ? (
        <button type="button" className="mt-1 text-[14px] font-semibold text-ink underline underline-offset-2" onClick={() => setOpen((v) => !v)}>
          {open ? 'Show less' : 'Show all'}
        </button>
      ) : null}
    </div>
  );
}

function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  let safe: string | null = null;
  try {
    const url = new URL(href.startsWith('http') ? href : `https://${href}`);
    if (url.protocol === 'http:' || url.protocol === 'https:') safe = url.href;
  } catch {
    safe = null;
  }
  if (!safe) return <>{children}</>;
  return (
    <a href={safe} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 font-medium underline decoration-line-strong underline-offset-2 hover:decoration-ink">
      {children}
      <Icon name="arrowUpRight" size={14} />
    </a>
  );
}

function CodeBlock({ code, label }: { code: string; label: string }) {
  return (
    <div className="sq r-md relative bg-surface-2">
      <pre className="overflow-x-auto p-3.5 pr-14 font-mono text-[12.5px] leading-5" data-no-drag>
        <code>{code}</code>
      </pre>
      <button
        type="button"
        className="btn btn-ghost btn-icon btn-sm sq absolute right-1.5 top-1.5"
        aria-label={`Copy ${label}`}
        onClick={async () => {
          const ok = await copyText(code);
          toast(ok ? { message: `${label} copied`, tone: 'success' } : { message: 'Couldn’t copy. Select the text instead.', tone: 'error' });
        }}
      >
        <Icon name="copy" size={16} />
      </button>
    </div>
  );
}

function MetricsDiagram({ details, face }: { details: FontDetails; face: FaceRef }) {
  const { state } = useFace(face);
  const m = details.metrics;
  if (!m.unitsPerEm || !m.ascender) return null;
  const top = Math.max(m.ascender, m.capHeight);
  const bottom = Math.min(m.descender, 0);
  const height = top - bottom;
  const pad = height * 0.06;
  const width = m.unitsPerEm * 3.2;
  const y = (value: number) => top - value + pad;
  const lines = [
    { value: m.ascender, label: 'Ascender' },
    m.capHeight ? { value: m.capHeight, label: 'Cap height' } : null,
    m.xHeight ? { value: m.xHeight, label: 'x-height' } : null,
    { value: 0, label: 'Baseline' },
    { value: m.descender, label: 'Descender' },
  ].filter(Boolean) as Array<{ value: number; label: string }>;
  const labelSize = m.unitsPerEm * 0.085;

  return (
    <svg viewBox={`0 0 ${width} ${height + pad * 2}`} className="sq r-md w-full bg-surface-2" role="img" aria-label="Vertical metrics: ascender, cap height, x-height, baseline and descender">
      {lines.map((line) => (
        <g key={line.label}>
          <line x1={0} x2={width} y1={y(line.value)} y2={y(line.value)} stroke="var(--line-strong)" strokeWidth={m.unitsPerEm * 0.004} strokeDasharray={line.value === 0 ? undefined : `${m.unitsPerEm * 0.02} ${m.unitsPerEm * 0.015}`} />
          <text x={width - m.unitsPerEm * 0.05} y={y(line.value) - labelSize * 0.4} textAnchor="end" fontSize={labelSize} fill="var(--ink-3)" fontFamily="var(--font-sans)">
            {line.label}
          </text>
        </g>
      ))}
      {state.status === 'ready' ? (
        <text
          x={m.unitsPerEm * 0.12}
          y={y(0)}
          fontSize={m.unitsPerEm}
          fill="var(--ink)"
          style={{ fontFamily: `"${state.family}"`, fontWeight: face.weightMin === face.weightMax ? face.weightMin : 400, fontStyle: face.style === 'normal' ? 'normal' : 'italic' }}
        >
          Hxg
        </text>
      ) : null}
    </svg>
  );
}

interface InfoPaneProps {
  family: FontFamilyRecord;
  face: FaceRef | undefined;
  details: QueryState<FontDetails>;
  onRetry: () => void;
  onPage: boolean;
}

export function InfoPane({ family, face, details, onRetry, onPage }: InfoPaneProps) {
  const [showAllSelectors, setShowAllSelectors] = useState(false);
  const info = details.status === 'success' ? details.data : undefined;
  const names = info?.names;
  const stylesheets = Array.from(new Set(family.faces.map((f) => f.cssUrl).filter((u): u is string => !!u)));
  const inline = family.faces.some((f) => f.origin === 'inline');
  const selectors = showAllSelectors ? family.usage.selectors : family.usage.selectors.slice(0, 6);
  const css = `font-family: ${cssFamilyValue(family)};`;
  const google = family.googleFont;

  return (
    <div className="flex flex-col gap-7 px-5 pb-8 pt-4">
      <Notice tone="info" title={family.provider.label}>
        {family.provider.licenseNote}
      </Notice>

      {details.status === 'error' ? <ErrorPanel error={details.error.payload} onRetry={onRetry} compact /> : null}

      {details.status === 'loading' || details.status === 'idle' ? (
        face ? (
          <div className="flex flex-col gap-2" aria-label="Loading details">
            {[70, 50, 80, 40].map((w) => (
              <div key={w} className="skeleton sq r-xs h-4" style={{ width: `${w}%` }} />
            ))}
          </div>
        ) : null
      ) : null}

      {names ? (
        <Section title="About" id="about-title">
          <dl className="divide-y divide-line">
            {names.fullName ? <KeyValue label="Full name">{names.fullName}</KeyValue> : null}
            {names.subfamily ? <KeyValue label="Style">{names.subfamily}</KeyValue> : null}
            {names.version ? <KeyValue label="Version">{names.version.replace(/^Version\s*/i, '')}</KeyValue> : null}
            {names.designer ? (
              <KeyValue label="Designer">{names.designerUrl ? <ExternalLink href={names.designerUrl}>{names.designer}</ExternalLink> : names.designer}</KeyValue>
            ) : null}
            {names.manufacturer ? (
              <KeyValue label="Foundry">{names.vendorUrl ? <ExternalLink href={names.vendorUrl}>{names.manufacturer}</ExternalLink> : names.manufacturer}</KeyValue>
            ) : null}
            {names.copyright ? <KeyValue label="Copyright">{names.copyright}</KeyValue> : null}
            {names.trademark ? <KeyValue label="Trademark">{names.trademark}</KeyValue> : null}
          </dl>
          {names.description ? (
            <div className="mt-2">
              <Expandable text={names.description} />
            </div>
          ) : null}
        </Section>
      ) : null}

      {info ? (
        <Section title="License" id="license-title">
          <dl className="divide-y divide-line">
            {info.embedding ? <KeyValue label="Embedding">{EMBEDDING[info.embedding.level]}</KeyValue> : null}
            {names?.licenseUrl ? (
              <KeyValue label="License page">
                <ExternalLink href={names.licenseUrl}>{displayUrl(names.licenseUrl.startsWith('http') ? names.licenseUrl : `https://${names.licenseUrl}`)}</ExternalLink>
              </KeyValue>
            ) : null}
          </dl>
          {names?.license ? (
            <div className="mt-2">
              <Expandable text={names.license} />
            </div>
          ) : (
            <p className="py-2 text-[14px] text-ink-2">The file doesn’t include license text.</p>
          )}
          <p className="mt-2 text-[13px] text-ink-3">This is what the file says about itself. Check the actual license before you use the font.</p>
        </Section>
      ) : null}

      {onPage ? (
        <Section title="On this page" id="usage-title">
          <dl className="divide-y divide-line">
            <KeyValue label="Used for">{family.usage.roles.length ? family.usage.roles.map((r) => ROLE_LABELS[r]).join(', ') : 'Not matched to any element'}</KeyValue>
            <KeyValue label="Styles">{plural(family.styles.length, 'style')}{family.isVariable ? ', variable' : ''}</KeyValue>
            <KeyValue label="Formats">{family.formats.map((f) => FORMAT_LABELS[f]).join(', ')}</KeyValue>
            {family.preloaded ? <KeyValue label="Loading">Preloaded, so it shows up fast</KeyValue> : null}
            {stylesheets.length || inline ? (
              <KeyValue label="Declared in">
                <ul className="flex flex-col gap-1">
                  {stylesheets.slice(0, 4).map((href) => (
                    <li key={href} className="break-all font-mono text-[12.5px] leading-5">
                      {displayUrl(href)}
                    </li>
                  ))}
                  {inline ? <li className="text-[14px]">A style tag in the page</li> : null}
                </ul>
              </KeyValue>
            ) : null}
            {family.cssNames.length > 1 || family.cssNames[0] !== family.name ? (
              <KeyValue label="CSS name" mono>
                {family.cssNames.join(', ')}
              </KeyValue>
            ) : null}
          </dl>
          {family.usage.selectors.length ? (
            <div className="mt-3">
              <p className="mb-1.5 text-sm text-ink-3">Selectors</p>
              <ul className="flex flex-wrap gap-1.5">
                {selectors.map((selector) => (
                  <li key={selector} className="badge badge-outline sq max-w-full font-mono !font-normal">
                    <span className="truncate">{selector}</span>
                  </li>
                ))}
              </ul>
              {family.usage.selectors.length > 6 ? (
                <button type="button" className="mt-2 text-[14px] font-semibold underline underline-offset-2" onClick={() => setShowAllSelectors((v) => !v)}>
                  {showAllSelectors ? 'Show fewer' : `Show all ${family.usage.selectors.length}`}
                </button>
              ) : null}
            </div>
          ) : null}
        </Section>
      ) : null}

      {info ? (
        <Section title="File" id="file-title">
          <dl className="divide-y divide-line">
            <KeyValue label="Format">
              {info.file.container}, {info.file.outlines} outlines
            </KeyValue>
            <KeyValue label="Size">{formatBytes(info.file.bytes)}</KeyValue>
            <KeyValue label="Glyphs">{info.glyphCount.toLocaleString()}</KeyValue>
            {info.coverage.length ? <KeyValue label="Covers">{info.coverage.map((g) => g.name).join(', ')}</KeyValue> : null}
            {info.axes.length ? (
              <KeyValue label="Axes">{info.axes.map((a) => `${a.name || a.tag} ${a.min} to ${a.max}`).join(', ')}</KeyValue>
            ) : null}
            {info.file.color ? <KeyValue label="Color">Has color glyphs</KeyValue> : null}
            {formatDate(info.file.created) ? <KeyValue label="Created">{formatDate(info.file.created)}</KeyValue> : null}
            {formatDate(info.file.modified) ? <KeyValue label="Modified">{formatDate(info.file.modified)}</KeyValue> : null}
          </dl>
        </Section>
      ) : null}

      {info && face ? (
        <Section title="Metrics" id="metrics-title">
          <div className="mt-2">
            <MetricsDiagram details={info} face={face} />
          </div>
          <dl className="mt-2 grid grid-cols-2 gap-x-6">
            {(
              [
                ['Units per em', info.metrics.unitsPerEm],
                ['Ascender', info.metrics.ascender],
                ['Descender', info.metrics.descender],
                ['Line gap', info.metrics.lineGap],
                ['Cap height', info.metrics.capHeight],
                ['x-height', info.metrics.xHeight],
                ['Italic angle', `${info.metrics.italicAngle}°`],
                ['Weight class', info.classification.weightClass ?? 'Not set'],
              ] as Array<[string, string | number]>
            ).map(([label, value]) => (
              <div key={label} className="flex items-baseline justify-between gap-2 border-b border-line py-2">
                <dt className="text-sm text-ink-3">{label}</dt>
                <dd className="tabular font-mono text-[13px]">{value}</dd>
              </div>
            ))}
          </dl>
        </Section>
      ) : null}

      <Section title="Use it" id="use-title">
        <div className="mt-2 flex flex-col gap-3">
          <CodeBlock code={css} label="CSS" />
          {google ? (
            <>
              <CodeBlock code={`<link rel="stylesheet" href="${googleCssUrl(google.family)}">`} label="Link tag" />
              <a href={googleFontsUrl(google.family)} target="_blank" rel="noopener noreferrer" className="btn btn-outline sq self-start">
                Open on Google Fonts
                <Icon name="arrowUpRight" size={16} />
              </a>
            </>
          ) : (
            <p className="text-[14px] text-ink-2">To use this font on your own site you need a license from its maker. The Similar tab lists free fonts that look like it.</p>
          )}
        </div>
      </Section>
    </div>
  );
}
