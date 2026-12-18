export function BrandMark({ size = 36, tone = "dark" }: { size?: number; tone?: "dark" | "light" }) {
  const tile = tone === "dark" ? "#F4F1E8" : "#2845E8";
  const stroke = tone === "dark" ? "#111A2C" : "#F8F6EF";
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true" className="brand-mark">
      <rect x="0" y="0" width="40" height="40" rx="11" fill={tile} />
      <path
        d="M9.5 28.5V12.2l10.5 10.6 10.5-10.6v16.3"
        fill="none"
        stroke={stroke}
        strokeWidth="3.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="31.2" cy="9.2" r="4.3" fill="#FF5A3C" stroke={tone === "dark" ? "#111A2C" : "#2845E8"} strokeWidth="2" />
    </svg>
  );
}

export function Brand({ tone = "dark", compact = false }: { tone?: "dark" | "light"; compact?: boolean }) {
  return (
    <span className={`brand brand-${tone}`}>
      <BrandMark size={compact ? 30 : 36} tone={tone} />
      <span className="brand-word">Margin</span>
    </span>
  );
}
