interface IconProps {
  className?: string;
  size?: number;
}

function Svg({
  children,
  className = "icon",
  size = 18,
  viewBox = "0 0 24 24",
}: {
  children: React.ReactNode;
  className?: string;
  size?: number;
  viewBox?: string;
}) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox={viewBox}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

/** Custom geometric Pliego brand mark: archival folded sheet with a clean redaction bar */
export function PliegoMark({ size = 22 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M5 3.5A1.5 1.5 0 0 1 6.5 2h7.879a1.5 1.5 0 0 1 1.06.44l3.122 3.12a1.5 1.5 0 0 1 .439 1.061V20.5A1.5 1.5 0 0 1 17.5 22h-11A1.5 1.5 0 0 1 5 20.5v-17Z"
        stroke="currentColor"
        strokeWidth={1.8}
        strokeLinejoin="round"
      />
      <path
        d="M14 2.5V6a1 1 0 0 0 1 1h3.5"
        stroke="currentColor"
        strokeWidth={1.6}
        strokeLinejoin="round"
      />
      <rect x="8" y="10.25" width="8" height="2.75" rx="0.75" fill="currentColor" />
      <path
        d="M8.5 16h5.5M8.5 18.75h3.5"
        stroke="currentColor"
        strokeWidth={1.6}
        strokeLinecap="round"
        opacity="0.72"
      />
    </svg>
  );
}

export function IconShieldCheck({ size = 16, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <path d="M12 2.5 4.5 5.5v5.6c0 4.6 3.2 8.7 7.5 10.4 4.3-1.7 7.5-5.8 7.5-10.4V5.5L12 2.5Z" />
      <path d="m9 12 2 2 4-4" />
    </Svg>
  );
}

export function IconUploadDoc({ size = 28, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z" />
      <path d="M14 3v5h5" />
      <path d="M12 17v-6" />
      <path d="m9.5 13.5 2.5-2.5 2.5 2.5" />
    </Svg>
  );
}

export function IconFile({ size = 16, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z" />
      <path d="M14 3v5h5" />
    </Svg>
  );
}

export function IconText({ size = 16, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <path d="M4 6h16M4 11h12M4 16h14M4 20h9" />
    </Svg>
  );
}

export function IconRestore({ size = 16, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
      <path d="M3 3v5h5" />
      <path d="M12 8v4l2.5 1.5" />
    </Svg>
  );
}

export function IconLock({ size = 16, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V7.5a4 4 0 0 1 8 0V11" />
    </Svg>
  );
}

export function IconUnlock({ size = 16, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V7.5a4 4 0 0 1 7.6-1.7" />
    </Svg>
  );
}

export function IconKey({ size = 16, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <circle cx="8" cy="15" r="4" />
      <path d="m11 12 8.5-8.5" />
      <path d="m16.5 6.5 2 2" />
      <path d="m14 9 2 2" />
    </Svg>
  );
}

export function IconChevronDown({ size = 15, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <path d="m6 9 6 6 6-6" />
    </Svg>
  );
}

export function IconArrowRight({ size = 15, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <path d="M5 12h14" />
      <path d="m13 6 6 6-6 6" />
    </Svg>
  );
}

export function IconArrowLeft({ size = 15, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <path d="M19 12H5" />
      <path d="m11 18-6-6 6-6" />
    </Svg>
  );
}

export function IconCopy({ size = 16, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </Svg>
  );
}

export function IconDownload({ size = 16, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <path d="M12 4v11" />
      <path d="m7.5 10.5 4.5 4.5 4.5-4.5" />
      <path d="M4 19.5h16" />
    </Svg>
  );
}

export function IconSearch({ size = 16, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </Svg>
  );
}

export function IconAlert({ size = 18, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <path d="M10.3 3.9 2.4 17.5A1.9 1.9 0 0 0 4.1 20.4h15.8a1.9 1.9 0 0 0 1.7-2.9L13.7 3.9a1.9 1.9 0 0 0-3.4 0Z" />
      <path d="M12 9.5v4.5" />
      <path d="M12 17h.01" />
    </Svg>
  );
}

export function IconCheck({ size = 15, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </Svg>
  );
}

export function IconSliders({ size = 16, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <path d="M4 7h16M4 17h16" />
      <circle cx="9" cy="7" r="2.25" fill="var(--surface-elevated)" />
      <circle cx="15" cy="17" r="2.25" fill="var(--surface-elevated)" />
    </Svg>
  );
}

export function IconHash({ size = 16, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <path d="M5 9h14M5 15h14M10 4 8 20M16 4l-2 16" />
    </Svg>
  );
}

export function IconFolder({ size = 16, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h4.3l2 2h8.7A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5v-11Z" />
    </Svg>
  );
}

export function IconTable({ size = 16, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M3 10h18M9 10v10M15 10v10" />
    </Svg>
  );
}

export function IconOffline({ size = 16, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <path d="M5 12.5a10 10 0 0 1 14 0" />
      <path d="M8.5 16a5.2 5.2 0 0 1 7 0" />
      <path d="M12 19.5h.01" />
      <path d="m3 3 18 18" />
    </Svg>
  );
}

export function IconSpark({ size = 16, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1" />
    </Svg>
  );
}

export function IconPlus({ size = 15, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <path d="M12 5v14M5 12h14" />
    </Svg>
  );
}

export function IconClose({ size = 15, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <path d="M18 6 6 18M6 6l12 12" />
    </Svg>
  );
}

/** Inline helper to render semantic redaction tokens like [CLIENTE_1] with refined monospace pill styling while preserving exact text content */
const TOKEN_PATTERN = /(\[[A-ZÁÉÍÓÚÜÑ0-9_]+_\d+\])/g;

export function TokenizedText({ text }: { text: string }) {
  if (!text.includes("[")) return <>{text}</>;
  const parts = text.split(TOKEN_PATTERN);
  if (parts.length === 1) return <>{text}</>;
  return (
    <>
      {parts.map((part, idx) =>
        idx % 2 === 1 ? (
          <span className="token-chip" key={idx}>
            {part}
          </span>
        ) : (
          part
        ),
      )}
    </>
  );
}
