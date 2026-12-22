// All instants are stored as UTC. These helpers do calendar math in a given IANA time zone.

export type Parts = { y: number; m: number; d: number; h: number; mi: number };

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function fmt(tz: string) {
  let f = fmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
    });
    fmtCache.set(tz, f);
  }
  return f;
}

export function safeTz(tz: string | null | undefined): string {
  if (!tz) return "UTC";
  try {
    fmt(tz);
    return tz;
  } catch {
    return "UTC";
  }
}

export function browserTz(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

/** Wall-clock parts of a UTC instant in `tz`. */
export function partsOf(date: Date | string, tz: string): Parts {
  const d = typeof date === "string" ? new Date(date) : date;
  const o: Record<string, number> = {};
  for (const p of fmt(tz).formatToParts(d)) if (p.type !== "literal") o[p.type] = Number(p.value);
  return { y: o.year, m: o.month, d: o.day, h: o.hour % 24, mi: o.minute };
}

/** UTC instant for a wall-clock time in `tz` (handles DST by iterating the offset). */
export function zonedToUtc(y: number, m: number, d: number, h: number, mi: number, tz: string): Date {
  const guess = Date.UTC(y, m - 1, d, h, mi);
  let ts = guess;
  for (let i = 0; i < 3; i++) {
    const p = partsOf(new Date(ts), tz);
    const asUtc = Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi);
    const diff = asUtc - guess;
    if (diff === 0) break;
    ts -= diff;
  }
  return new Date(ts);
}

export const pad = (n: number) => String(n).padStart(2, "0");

/** YYYY-MM-DD of an instant in tz. */
export function dayKey(date: Date | string, tz: string): string {
  const p = partsOf(date, tz);
  return `${p.y}-${pad(p.m)}-${pad(p.d)}`;
}

export function parseDayKey(key: string): { y: number; m: number; d: number } {
  const [y, m, d] = key.split("-").map(Number);
  return { y, m, d };
}

/** Add days to a YYYY-MM-DD key (pure calendar math). */
export function addDays(key: string, n: number): string {
  const { y, m, d } = parseDayKey(key);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** Day of week (0=Sun) of a YYYY-MM-DD key. */
export function dowOf(key: string): number {
  const { y, m, d } = parseDayKey(key);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function startOfDayUtc(key: string, tz: string): Date {
  const { y, m, d } = parseDayKey(key);
  return zonedToUtc(y, m, d, 0, 0, tz);
}

export function todayKey(tz: string): string {
  return dayKey(new Date(), tz);
}

export function formatTime(date: Date | string, tz: string): string {
  return new Intl.DateTimeFormat(undefined, { timeZone: tz, hour: "numeric", minute: "2-digit" }).format(
    typeof date === "string" ? new Date(date) : date,
  );
}

export function formatDateTime(date: Date | string, tz: string): string {
  return new Intl.DateTimeFormat(undefined, {
    timeZone: tz,
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(typeof date === "string" ? new Date(date) : date);
}

export function formatDayLabel(key: string, opts: Intl.DateTimeFormatOptions = {}): string {
  const { y, m, d } = parseDayKey(key);
  return new Intl.DateTimeFormat(undefined, {
    timeZone: "UTC",
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    ...opts,
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

/** Value for <input type="datetime-local"> in tz. */
export function toLocalInput(date: Date | string, tz: string): string {
  const p = partsOf(date, tz);
  return `${p.y}-${pad(p.m)}-${pad(p.d)}T${pad(p.h)}:${pad(p.mi)}`;
}

export function fromLocalInput(v: string, tz: string): Date {
  const [dpart, tpart = "00:00"] = v.split("T");
  const { y, m, d } = parseDayKey(dpart);
  const [h, mi] = tpart.split(":").map(Number);
  return zonedToUtc(y, m, d, h, mi, tz);
}

// ---------- repeats ----------

export type RepeatKind = "none" | "daily" | "weekly" | "monthly";

/** n-th occurrence (n>=0) of an anchor instant, repeating in tz wall-clock time. */
export function occurrence(anchor: Date, repeat: RepeatKind, n: number, tz: string, interval = 1): Date {
  if (repeat === "none") return anchor;
  const p = partsOf(anchor, tz);
  if (repeat === "daily" || repeat === "weekly") {
    const step = (repeat === "daily" ? 1 : 7) * interval * n;
    const k = addDays(`${p.y}-${pad(p.m)}-${pad(p.d)}`, step);
    const { y, m, d } = parseDayKey(k);
    return zonedToUtc(y, m, d, p.h, p.mi, tz);
  }
  const total = p.m - 1 + n * interval;
  const y = p.y + Math.floor(total / 12);
  const m = (((total % 12) + 12) % 12) + 1;
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return zonedToUtc(y, m, Math.min(p.d, last), p.h, p.mi, tz);
}

/** First occurrence strictly after `after`. */
export function nextOccurrence(anchor: Date, repeat: RepeatKind, after: Date, tz: string): Date | null {
  if (repeat === "none") return anchor > after ? anchor : null;
  for (let n = 0; n < 5000; n++) {
    const o = occurrence(anchor, repeat, n, tz);
    if (o > after) return o;
  }
  return null;
}

export function parseRrule(rrule: string | null): { repeat: RepeatKind; interval: number } {
  if (!rrule) return { repeat: "none", interval: 1 };
  const m = Object.fromEntries(rrule.split(";").map((s) => s.split("=") as [string, string]));
  const freq = (m.FREQ || "").toUpperCase();
  const repeat = freq === "DAILY" ? "daily" : freq === "WEEKLY" ? "weekly" : freq === "MONTHLY" ? "monthly" : "none";
  return { repeat, interval: Math.max(1, Number(m.INTERVAL) || 1) };
}

export function toRrule(repeat: RepeatKind): string | null {
  return repeat === "none" ? null : `FREQ=${repeat.toUpperCase()}`;
}
