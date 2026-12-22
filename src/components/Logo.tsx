export function LogoMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="18" fill="#6d4aff" />
      <path d="M15 34l11 11 20-21" fill="none" stroke="#fff" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="48" cy="14" r="6" fill="#ffd84d" />
    </svg>
  );
}

export function Logo({ size = 32, className = "" }: { size?: number; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 font-black tracking-tight ${className}`} style={{ fontSize: size * 0.75 }}>
      <LogoMark size={size} />
      <span>
        Daily<span className="text-brand">go</span>
      </span>
    </span>
  );
}
