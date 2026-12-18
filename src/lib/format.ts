export function cx(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(" ");
}

export function initials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!parts.length) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

function dayDiff(timestamp: number): number {
  return Math.round((startOfDay(new Date()) - startOfDay(new Date(timestamp))) / 86_400_000);
}

const timeFormat = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
const weekdayFormat = new Intl.DateTimeFormat(undefined, { weekday: "short" });
const monthDayFormat = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });
const monthDayYearFormat = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" });
const fullDayFormat = new Intl.DateTimeFormat(undefined, { weekday: "long", month: "long", day: "numeric" });

export function formatListTime(timestamp: number): string {
  const date = new Date(timestamp);
  const diff = dayDiff(timestamp);
  if (diff <= 0) return timeFormat.format(date);
  if (diff === 1) return "Yesterday";
  if (diff < 7) return weekdayFormat.format(date);
  if (date.getFullYear() === new Date().getFullYear()) return monthDayFormat.format(date);
  return monthDayYearFormat.format(date);
}

export function formatMessageTime(timestamp: number): string {
  return timeFormat.format(new Date(timestamp));
}

export function formatDayLabel(timestamp: number): string {
  const diff = dayDiff(timestamp);
  if (diff <= 0) return "Today";
  if (diff === 1) return "Yesterday";
  const date = new Date(timestamp);
  if (date.getFullYear() === new Date().getFullYear()) return fullDayFormat.format(date);
  return monthDayYearFormat.format(date);
}

export function formatPostDate(timestamp: number): string {
  const date = new Date(timestamp);
  if (date.getFullYear() === new Date().getFullYear()) return monthDayFormat.format(date);
  return monthDayYearFormat.format(date);
}

export function formatJoinedDate(timestamp: number): string {
  return monthDayYearFormat.format(new Date(timestamp));
}

export function compactNumber(value: number): string {
  if (!Number.isFinite(value)) return "0";
  if (value < 1000) return String(value);
  if (value < 1_000_000) {
    const n = value / 1000;
    return `${n >= 100 ? Math.round(n) : n.toFixed(1).replace(/\.0$/, "")}K`;
  }
  const n = value / 1_000_000;
  return `${n >= 100 ? Math.round(n) : n.toFixed(1).replace(/\.0$/, "")}M`;
}

export function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}
