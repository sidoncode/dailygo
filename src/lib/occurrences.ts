import type { CalendarItem, Note } from "./types";
import { addDays, dayKey, occurrence, parseRrule, startOfDayUtc } from "./time";

export type Occ = {
  id: string; // unique per rendered occurrence
  kind: "item" | "note";
  item?: CalendarItem;
  note?: Note;
  start: Date;
  end: Date;
  allDay: boolean;
};

const PERIOD_MS = { daily: 864e5, weekly: 6048e5, monthly: 26784e5 } as const;

/** Expand items (including simple daily/weekly/monthly repeats) into occurrences overlapping [from, to). */
export function expand(items: CalendarItem[], from: Date, to: Date, tz: string): Occ[] {
  const out: Occ[] = [];
  for (const it of items) {
    const s = new Date(it.starts_at);
    const dur = it.ends_at ? new Date(it.ends_at).getTime() - s.getTime() : it.all_day ? 864e5 : 0;
    const { repeat, interval } = parseRrule(it.rrule);
    if (repeat === "none") {
      const e = new Date(s.getTime() + dur);
      if (s < to && (e > from || s >= from)) out.push({ id: it.id, kind: "item", item: it, start: s, end: e, allDay: it.all_day });
      continue;
    }
    let n = Math.max(0, Math.floor((from.getTime() - s.getTime()) / (PERIOD_MS[repeat] * interval)) - 1);
    for (let guard = 0; guard < 1500; guard++, n++) {
      const o = occurrence(s, repeat, n, tz, interval);
      if (o >= to) break;
      const e = new Date(o.getTime() + dur);
      if (e > from || o >= from) out.push({ id: `${it.id}:${o.getTime()}`, kind: "item", item: it, start: o, end: e, allDay: it.all_day });
    }
  }
  return out;
}

/** Day keys (in tz) an occurrence touches. */
export function daysOf(o: Occ, tz: string): string[] {
  const first = dayKey(o.start, tz);
  const endInstant = o.end.getTime() > o.start.getTime() ? new Date(o.end.getTime() - 60_000) : o.start;
  const last = dayKey(endInstant, tz);
  const keys = [first];
  for (let k = first, i = 0; k < last && i < 400; i++) {
    k = addDays(k, 1);
    keys.push(k);
  }
  return keys;
}

export function rangeOf(firstKey: string, lastKey: string, tz: string) {
  return { from: startOfDayUtc(firstKey, tz), to: startOfDayUtc(addDays(lastKey, 1), tz) };
}
