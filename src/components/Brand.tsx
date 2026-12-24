/**
 * 浮词 app mark — a tiny lyric machine: off-white chassis, one inset dark
 * display carrying three lyric strokes (the last one amber), and a single
 * orange key. Shared by the sidebar and the source SVG
 * (src-tauri/icons/app-icon.svg) used to generate the native app icons.
 */
export function BrandMark({ size = 28, className = '' }: { size?: number; className?: string }) {
  return (
    <svg
      className={`brand-svg ${className}`}
      width={size}
      height={size}
      viewBox="0 0 32 32"
      aria-hidden="true"
    >
      <rect x="0.5" y="0.5" width="31" height="31" rx="7.5" fill="#eceae4" stroke="#cdc8be" />
      <rect x="4.5" y="5.5" width="23" height="16.5" rx="3" fill="#15161a" />
      <rect x="7.5" y="8.6" width="17" height="2.6" rx="1.3" fill="#f2efe8" />
      <rect x="10" y="12.6" width="14.5" height="2.6" rx="1.3" fill="#f2efe8" opacity="0.92" />
      <rect x="7.5" y="16.6" width="9.5" height="2.6" rx="1.3" fill="#ff8a4c" />
      <rect x="20.5" y="24.6" width="7" height="3.2" rx="1.6" fill="#f25c19" />
      <circle cx="6.6" cy="26.2" r="1.3" fill="#cdc8be" />
      <circle cx="10.4" cy="26.2" r="1.3" fill="#cdc8be" />
    </svg>
  );
}
