import type { SVGProps } from 'react';

// Custom 24px icons drawn on one grid: 1.75px strokes, rounded joins,
// rounded rectangles instead of circles wherever the shape allows.

const paths = {
  scan: (
    <>
      <path d="M4 8.5V6.5A2.5 2.5 0 0 1 6.5 4h2" />
      <path d="M15.5 4h2A2.5 2.5 0 0 1 20 6.5v2" />
      <path d="M20 15.5v2a2.5 2.5 0 0 1-2.5 2.5h-2" />
      <path d="M8.5 20h-2A2.5 2.5 0 0 1 4 17.5v-2" />
      <path d="M8.5 9h7M12 9v7" />
    </>
  ),
  library: (
    <>
      <path d="M6.5 7.5h8a1.5 1.5 0 0 1 1.5 1.5v11.5l-5.5-3.5L5 20.5V9a1.5 1.5 0 0 1 1.5-1.5z" />
      <path d="M9 4h8.5A1.5 1.5 0 0 1 19 5.5V17" />
    </>
  ),
  settings: (
    <>
      <path d="M4 7.5h8.5M17.5 7.5H20M4 16.5h2.5M11.5 16.5H20" />
      <rect x="12.5" y="5" width="5" height="5" rx="1.5" />
      <rect x="6.5" y="14" width="5" height="5" rx="1.5" />
    </>
  ),
  link: (
    <>
      <path d="M10 14a4 4 0 0 0 5.66 0l3.01-3a4 4 0 0 0-5.66-5.66l-1.01 1" />
      <path d="M14 10a4 4 0 0 0-5.66 0l-3.01 3a4 4 0 0 0 5.66 5.66l1.01-1" />
    </>
  ),
  search: (
    <>
      <path d="M10.75 17.5a6.75 6.75 0 1 0 0-13.5 6.75 6.75 0 0 0 0 13.5z" />
      <path d="M16 16l4 4" />
    </>
  ),
  arrowRight: <path d="M5 12h14M13 6l6 6-6 6" />,
  arrowLeft: <path d="M19 12H5M11 6l-6 6 6 6" />,
  arrowUpRight: <path d="M7 17L17 7M9 7h8v8" />,
  external: (
    <>
      <path d="M14 4h6v6M20 4l-8.5 8.5" />
      <path d="M18 14v3.5a2.5 2.5 0 0 1-2.5 2.5h-9A2.5 2.5 0 0 1 4 17.5v-9A2.5 2.5 0 0 1 6.5 6H10" />
    </>
  ),
  paste: (
    <>
      <rect x="8" y="3" width="8" height="4" rx="1.25" />
      <path d="M16 5h1.5A2.5 2.5 0 0 1 20 7.5v11a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 18.5v-11A2.5 2.5 0 0 1 6.5 5H8" />
    </>
  ),
  copy: (
    <>
      <rect x="8.5" y="8.5" width="11.5" height="11.5" rx="2.5" />
      <path d="M15.5 8.5V6.5A2.5 2.5 0 0 0 13 4H6.5A2.5 2.5 0 0 0 4 6.5V13a2.5 2.5 0 0 0 2.5 2.5h2" />
    </>
  ),
  close: <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  chevronRight: <path d="M9.5 6l6 6-6 6" />,
  chevronLeft: <path d="M14.5 6l-6 6 6 6" />,
  chevronDown: <path d="M6 9.5l6 6 6-6" />,
  chevronUp: <path d="M6 14.5l6-6 6 6" />,
  bookmark: <path d="M7.5 4h9A1.5 1.5 0 0 1 18 5.5V20l-6-4-6 4V5.5A1.5 1.5 0 0 1 7.5 4z" />,
  bookmarkFilled: <path d="M7.5 4h9A1.5 1.5 0 0 1 18 5.5V20l-6-4-6 4V5.5A1.5 1.5 0 0 1 7.5 4z" fill="currentColor" />,
  share: (
    <>
      <path d="M12 3.5V15M8 7.5l4-4 4 4" />
      <path d="M8.5 10.5H7A2.5 2.5 0 0 0 4.5 13v5.5A2.5 2.5 0 0 0 7 21h10a2.5 2.5 0 0 0 2.5-2.5V13a2.5 2.5 0 0 0-2.5-2.5h-1.5" />
    </>
  ),
  refresh: (
    <>
      <path d="M19.5 10.5a7.75 7.75 0 0 0-14.2-2.8M4.5 4v4h4" />
      <path d="M4.5 13.5a7.75 7.75 0 0 0 14.2 2.8M19.5 20v-4h-4" />
    </>
  ),
  trash: (
    <>
      <path d="M4 7h16M9.5 3.5h5" />
      <path d="M6 7l.9 12.1A2 2 0 0 0 8.9 21h6.2a2 2 0 0 0 2-1.9L18 7" />
      <path d="M10 11v6M14 11v6" />
    </>
  ),
  more: (
    <>
      <rect x="4.25" y="10.25" width="3.5" height="3.5" rx="1.1" fill="currentColor" stroke="none" />
      <rect x="10.25" y="10.25" width="3.5" height="3.5" rx="1.1" fill="currentColor" stroke="none" />
      <rect x="16.25" y="10.25" width="3.5" height="3.5" rx="1.1" fill="currentColor" stroke="none" />
    </>
  ),
  warning: (
    <>
      <path d="M10.27 4.5a2 2 0 0 1 3.46 0l7.06 12.25A2 2 0 0 1 19.06 19.75H4.94a2 2 0 0 1-1.73-3L10.27 4.5z" />
      <path d="M12 9.5v4" />
      <path d="M12 16.75h.01" strokeWidth="2.25" />
    </>
  ),
  info: (
    <>
      <rect x="3.75" y="3.75" width="16.5" height="16.5" rx="5" />
      <path d="M12 11v5.25" />
      <path d="M12 7.75h.01" strokeWidth="2.25" />
    </>
  ),
  offline: (
    <>
      <path d="M4 4l16 16" />
      <path d="M8.6 16.2a5 5 0 0 1 5.6-.8M5.4 12.6a9.8 9.8 0 0 1 3.4-2.1M2.5 9a14.5 14.5 0 0 1 3.7-2.5M11 5.55A14.5 14.5 0 0 1 21.5 9M16.6 10.6a9.8 9.8 0 0 1 2 1.9" />
      <path d="M12 19.75h.01" strokeWidth="2.25" />
    </>
  ),
  file: (
    <>
      <path d="M13.5 3.5H7.5A2.5 2.5 0 0 0 5 6v12a2.5 2.5 0 0 0 2.5 2.5h9A2.5 2.5 0 0 0 19 18V9z" />
      <path d="M13.5 3.5V9H19" />
      <path d="M9.5 17l2.5-6 2.5 6M10.35 15h3.3" />
    </>
  ),
  download: <path d="M12 4v11M7 10.5l5 5 5-5M5 20h14" />,
  upload: <path d="M12 20V9M7 13.5l5-5 5 5M5 4h14" />,
  sun: (
    <>
      <rect x="8" y="8" width="8" height="8" rx="3" />
      <path d="M12 2.75v2M12 19.25v2M2.75 12h2M19.25 12h2M5.45 5.45l1.4 1.4M17.15 17.15l1.4 1.4M5.45 18.55l1.4-1.4M17.15 6.85l1.4-1.4" />
    </>
  ),
  moon: <path d="M19.5 14.25A7.75 7.75 0 0 1 9.75 4.5a7.75 7.75 0 1 0 9.75 9.75z" />,
  monitor: (
    <>
      <rect x="3" y="4" width="18" height="12.5" rx="2.5" />
      <path d="M8.5 20.5h7M12 16.5v4" />
    </>
  ),
  grid: (
    <>
      <rect x="4" y="4" width="6.75" height="6.75" rx="1.75" />
      <rect x="13.25" y="4" width="6.75" height="6.75" rx="1.75" />
      <rect x="4" y="13.25" width="6.75" height="6.75" rx="1.75" />
      <rect x="13.25" y="13.25" width="6.75" height="6.75" rx="1.75" />
    </>
  ),
  undo: <path d="M9 14.5L4 9.5l5-5M4 9.5h10.5a5.5 5.5 0 0 1 0 11H11" />,
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  compare: (
    <>
      <rect x="3.5" y="3.5" width="11" height="11" rx="3" />
      <rect x="9.5" y="9.5" width="11" height="11" rx="3" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="10.5" width="14" height="10" rx="2.5" />
      <path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" />
    </>
  ),
  code: <path d="M8.5 8l-4.5 4 4.5 4M15.5 8l4.5 4-4.5 4M13.5 5l-3 14" />,
  edit: <path d="M4.5 19.5h3.75L19 8.75a2.65 2.65 0 0 0-3.75-3.75L4.5 15.75v3.75zM13.75 6.5l3.75 3.75" />,
  sort: <path d="M7.5 4.5v15M4 16l3.5 3.5L11 16M16.5 19.5v-15M13 8l3.5-3.5L20 8" />,
  type: <path d="M5 7V5h14v2M12 5v14M9 19h6" />,
  stop: <rect x="7" y="7" width="10" height="10" rx="2.25" />,
  clock: (
    <>
      <path d="M12 20.25a8.25 8.25 0 1 0 0-16.5 8.25 8.25 0 0 0 0 16.5z" />
      <path d="M12 8v4.25l2.75 1.75" />
    </>
  ),
  layers: <path d="M12 3.5l8.5 4.75L12 13 3.5 8.25 12 3.5zM3.5 12.25L12 17l8.5-4.75M3.5 16.25L12 21l8.5-4.75" />,
} as const;

export type IconName = keyof typeof paths;

export interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'name'> {
  name: IconName;
  size?: number;
  /** Accessible label. Leave empty for decorative icons next to visible text. */
  label?: string;
}

export function Icon({ name, size = 20, label, strokeWidth = 1.75, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={label ? undefined : true}
      aria-label={label}
      role={label ? 'img' : undefined}
      focusable="false"
      {...rest}
    >
      {paths[name]}
    </svg>
  );
}

/** The app mark: "Aa" on a continuous-curvature tile. */
export function BrandMark({ size = 28 }: { size?: number }) {
  return (
    <span
      aria-hidden
      className="sq inline-grid shrink-0 place-items-center bg-ink font-semibold text-inverse"
      style={{ width: size, height: size, ['--r' as string]: `${Math.round(size * 0.24)}px`, fontSize: size * 0.46, letterSpacing: '-0.04em' }}
    >
      Aa
    </span>
  );
}
