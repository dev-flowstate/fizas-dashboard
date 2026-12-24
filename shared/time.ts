// Timestamps are stored in UTC and shown in the business timezone.
const formatters = new Map<string, Intl.DateTimeFormat>();

function wallClock(ms: number, tz: string): number {
  let f = formatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric",
    });
    formatters.set(tz, f);
  }
  const p: Record<string, number> = {};
  for (const part of f.formatToParts(ms)) if (part.type !== "literal") p[part.type] = Number(part.value);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
}

/** "2026-12-25T14:30" in the business timezone -> UTC ISO string. */
export function localToUtc(local: string, tz: string): string {
  const target = Date.parse(local.length === 10 ? `${local}T00:00:00Z` : `${local}Z`);
  let guess = target - (wallClock(target, tz) - target);
  guess = target - (wallClock(guess, tz) - guess);
  return new Date(guess).toISOString();
}

/** UTC ISO string -> "2026-12-25T14:30" in the business timezone. */
export function utcToLocal(iso: string, tz: string): string {
  return new Date(wallClock(Date.parse(iso), tz)).toISOString().slice(0, 16);
}

export const localDay = (iso: string, tz: string) => utcToLocal(iso, tz).slice(0, 10);

export function addDays(day: string, n: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}

export function addMonths(day: string, n: number): string {
  const [y, m] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 10);
}

export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

export type Bucket = "day" | "week" | "month" | "year";

/** First day of the bucket a local day falls in. Weeks start on Monday. */
export function bucketStart(day: string, bucket: Bucket): string {
  if (bucket === "day") return day;
  if (bucket === "month") return `${day.slice(0, 7)}-01`;
  if (bucket === "year") return `${day.slice(0, 4)}-01-01`;
  const weekday = (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;
  return addDays(day, -weekday);
}

export function nextBucket(start: string, bucket: Bucket): string {
  if (bucket === "day") return addDays(start, 1);
  if (bucket === "week") return addDays(start, 7);
  return addMonths(start, bucket === "month" ? 1 : 12);
}
