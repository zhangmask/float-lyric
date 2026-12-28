import type { CSSProperties, ReactNode } from 'react';

/**
 * 浮词 icon set — hand-drawn line icons, no dependency.
 * 24×24 grid, currentColor stroke, round caps. Text-free UI uses these
 * everywhere; explanations live in native `title` tooltips.
 */
const PATHS: Record<string, ReactNode> = {
  search: <><circle cx="10.5" cy="10.5" r="6.2"/><path d="m15.2 15.2 4.3 4.3"/></>,
  shield: <><path d="M12 3.5l7.4 3v5.7c0 4-2.7 7-7.4 9-4.7-2-7.4-5-7.4-9V6.5z"/><path d="m8.7 12 2.2 2.2 4.5-4.5"/></>,
  folder: <path d="M3.5 6.4h6.1l2 2h8.9v11H3.5z"/>,
  external: <><path d="M13.8 4.5h5.7v5.7M19.5 4.5l-8.8 8.8M10 5.5H4.5v14h14v-5.5"/></>,
  musicList: <><path d="M4.5 6h9M4.5 10h9M4.5 14h6M16 9v8M16 9l4-1v3l-4 1"/><ellipse cx="13.8" cy="17.5" rx="2.2" ry="1.7" fill="currentColor" stroke="none"/></>,
  gear: <><path d="M10.4 4.1h3.2l.5 2.5 1.6.9 2.4-.8 1.6 2.7-1.9 1.7v1.8l1.9 1.7-1.6 2.7-2.4-.8-1.6.9-.5 2.5h-3.2l-.5-2.5-1.6-.9-2.4.8-1.6-2.7 1.9-1.7v-1.8L4.3 9.5l1.6-2.7 2.4.8 1.6-.9z"/><circle cx="12" cy="12" r="2.7"/></>,
  width: <><path d="M5 7v10M19 7v10M7 12h10M10 9l-3 3 3 3M14 9l3 3-3 3"/></>,
  grip: <><circle cx="9" cy="5" r="1.2"/><circle cx="15" cy="5" r="1.2"/><circle cx="9" cy="12" r="1.2"/><circle cx="15" cy="12" r="1.2"/><circle cx="9" cy="19" r="1.2"/><circle cx="15" cy="19" r="1.2"/></>,
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  x: <path d="M6 6l12 12M18 6L6 18" />,
  check: <path d="M5 12.6l4.4 4.4L19 7.4" />,
  chevronLeft: <path d="M14.5 6l-6 6 6 6" />,
  chevronRight: <path d="M9.5 6l6 6-6 6" />,
  chevronDown: <path d="M6.5 9.5l5.5 5.5 5.5-5.5" />,
  skipBack: (
    <>
      <path d="M18.5 6.5v11L9.5 12z" fill="currentColor" stroke="none" />
      <rect x="5.2" y="6.5" width="2" height="11" rx="1" fill="currentColor" stroke="none" />
    </>
  ),
  skipFwd: (
    <>
      <path d="M5.5 6.5v11l9-5.5z" fill="currentColor" stroke="none" />
      <rect x="16.8" y="6.5" width="2" height="11" rx="1" fill="currentColor" stroke="none" />
    </>
  ),
  back10: (
    <>
      <path d="M3.8 12a8.2 8.2 0 1 0 8.2-8.2 8.9 8.9 0 0 0-6.1 2.5L3.8 8.3" />
      <path d="M3.8 3.8v4.5h4.5" />
      <text x="12" y="14.8" textAnchor="middle" fontSize="7.2" fontWeight="600" fill="currentColor" stroke="none">
        10
      </text>
    </>
  ),
  fwd10: (
    <>
      <path d="M20.2 12a8.2 8.2 0 1 1-8.2-8.2 8.9 8.9 0 0 1 6.1 2.5l2.1 2.2" />
      <path d="M20.2 3.8v4.5h-4.5" />
      <text x="12" y="14.8" textAnchor="middle" fontSize="7.2" fontWeight="600" fill="currentColor" stroke="none">
        10
      </text>
    </>
  ),
  list: (
    <>
      <path d="M9 7h11M9 12h11M9 17h11" />
      <circle cx="4.8" cy="7" r="1.05" fill="currentColor" stroke="none" />
      <circle cx="4.8" cy="12" r="1.05" fill="currentColor" stroke="none" />
      <circle cx="4.8" cy="17" r="1.05" fill="currentColor" stroke="none" />
    </>
  ),
  pane: <><rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M10 4.5v15"/></>,
  volume: <><path d="M3.8 9h4.5l5-4v14l-5-4H3.8z" fill="currentColor" stroke="none"/><path d="M16.2 8c2 2.3 2 5.7 0 8M19 5.5c3.3 3.7 3.3 9.3 0 13"/></>,
  volumeOff: <><path d="M3.8 9h4.5l5-4v14l-5-4H3.8z" fill="currentColor" stroke="none"/><path d="M16 9l5 6m0-6-5 6"/></>,
  card: (
    <>
      <rect x="3.5" y="5" width="17" height="14" rx="3" />
      <path d="M7.5 10h9M7.5 14h5" />
    </>
  ),
  glass: (
    <>
      <rect x="3.5" y="5" width="17" height="14" rx="3" />
      <path d="M3.5 13.5h17v2.5a3 3 0 0 1-3 3h-11a3 3 0 0 1-3-3z" fill="currentColor" fillOpacity="0.32" stroke="none" />
    </>
  ),
  textOnly: <path d="M5 7V5h14v2M12 5v14M9 19h6" />,
  lyrics: (
    <>
      <path d="M5 7h14M5 12h10M5 17h7" />
      <circle cx="18" cy="16.5" r="2.2" />
    </>
  ),
  sliders: (
    <>
      <path d="M4 7.5h9M17.5 7.5H20M4 16.5h2.5M11 16.5h9" />
      <circle cx="15" cy="7.5" r="2.2" />
      <circle cx="8.75" cy="16.5" r="2.2" />
    </>
  ),
  pip: (
    <>
      <rect x="3" y="5" width="18" height="13.5" rx="2.6" />
      <rect x="12.2" y="11.2" width="6.6" height="4.8" rx="1.2" fill="currentColor" stroke="none" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="10.8" width="14" height="9.2" rx="2.2" />
      <path d="M8.2 10.8V8a3.8 3.8 0 0 1 7.6 0v2.8" />
    </>
  ),
  unlock: (
    <>
      <rect x="5" y="10.8" width="14" height="9.2" rx="2.2" />
      <path d="M8.2 10.8V8a3.8 3.8 0 0 1 7.2-1.6" />
    </>
  ),
  pencil: (
    <>
      <path d="M4.2 19.8l1-4.1L16.1 4.8a1.9 1.9 0 0 1 2.7 0l.4.4a1.9 1.9 0 0 1 0 2.7L8.3 18.8l-4.1 1z" />
      <path d="M14.4 6.5l3.1 3.1" />
    </>
  ),
  download: <path d="M12 4v10.8M7.6 10.6L12 15l4.4-4.4M5 19.6h14" />,
  upload: <path d="M12 15.6V4.8M7.6 9.2L12 4.8l4.4 4.4M5 19.6h14" />,
  trash: (
    <>
      <path d="M5 7h14M9.5 7V4.8h5V7M6.9 7l.8 12.2h8.6L17.1 7" />
      <path d="M10.3 10.6v5.2M13.7 10.6v5.2" />
    </>
  ),
  refresh: (
    <>
      <path d="M19.4 12a7.4 7.4 0 1 1-2.16-5.23" />
      <path d="M19.4 4.6v3.7h-3.7" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="8.4" />
      <path d="M3.6 12h16.8M12 3.6c2.6 2.4 3.8 5.2 3.8 8.4s-1.2 6-3.8 8.4c-2.6-2.4-3.8-5.2-3.8-8.4s1.2-6 3.8-8.4z" />
    </>
  ),
  mic: (
    <>
      <rect x="9" y="3.4" width="6" height="10.6" rx="3" />
      <path d="M5.6 11.4a6.4 6.4 0 0 0 12.8 0M12 17.8V21M8.8 21h6.4" />
    </>
  ),
  key: (
    <>
      <circle cx="8" cy="15.6" r="3.6" />
      <path d="M10.6 13l8.6-8.6M15.2 8.4l2.6 2.6M12.7 10.9l2 2" />
    </>
  ),
  zap: <path d="M13 3.2L5.2 13.4h5.9L10.6 20.8l8-10.2h-5.9z" />,
  play: <path d="M8.4 5.2v13.6L19 12z" fill="currentColor" stroke="none" />,
  pause: (
    <>
      <rect x="6.5" y="5" width="3.8" height="14" rx="1.1" fill="currentColor" stroke="none" />
      <rect x="13.7" y="5" width="3.8" height="14" rx="1.1" fill="currentColor" stroke="none" />
    </>
  ),
  both: (
    <>
      <path d="M4 8.5h16" strokeWidth="2.2" />
      <path d="M4 15.5h10" />
    </>
  ),
  a: <path d="M6.4 19L12 5l5.6 14M8.7 14.6h6.6" />,
  info: (
    <>
      <circle cx="12" cy="12" r="8.4" />
      <path d="M12 11v5.4M12 7.7v.5" />
    </>
  ),
  wave: <path d="M4 10v4M8 6.4v11.2M12 8.8v6.4M16 4.4v15.2M20 10v4" />,
  swap: <path d="M4 8.4h12.6M13.4 5L16.8 8.4l-3.4 3.4M20 15.6H7.4M10.6 12.2L7.2 15.6l3.4 3.4" />,
  file: (
    <>
      <path d="M6.6 3.6h7.2l3.9 3.9v12.9H6.6z" />
      <path d="M13.6 3.6v4h4.1M9.6 12.2h4.8M9.6 15.6h4.8" />
    </>
  ),
  db: (
    <>
      <ellipse cx="12" cy="6" rx="6.8" ry="2.9" />
      <path d="M5.2 6v6c0 1.6 3 2.9 6.8 2.9s6.8-1.3 6.8-2.9V6M5.2 12v6c0 1.6 3 2.9 6.8 2.9s6.8-1.3 6.8-2.9v-6" />
    </>
  ),
  spinner: <path d="M12 3.6a8.4 8.4 0 1 0 8.4 8.4" />,
  more: (
    <>
      <circle cx="5.5" cy="12" r="1.25" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.25" fill="currentColor" stroke="none" />
      <circle cx="18.5" cy="12" r="1.25" fill="currentColor" stroke="none" />
    </>
  ),
};

export type IconName = keyof typeof PATHS;

export function Icon({
  name,
  size = 18,
  stroke = 1.7,
  className,
  style,
}: {
  name: IconName;
  size?: number;
  stroke?: number;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <svg
      className={className}
      style={style}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={stroke}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {PATHS[name]}
    </svg>
  );
}