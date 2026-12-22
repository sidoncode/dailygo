"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase/client";
import type { CalendarItem, Note } from "@/lib/types";
import { useApp } from "../AppContext";
import { Icon } from "../Icon";
import {
  addDays, dowOf, formatDayLabel, formatTime, parseDayKey, partsOf, startOfDayUtc, todayKey, zonedToUtc, pad,
} from "@/lib/time";
import { daysOf, expand, rangeOf, type Occ } from "@/lib/occurrences";
import { colorClass } from "@/lib/colors";
import { ItemDialog, type DialogState } from "./ItemDialog";
import { ShareDialog } from "./ShareDialog";

type View = "month" | "week" | "day";
const HOUR_PX = 48;
const KIND_COLOR = { event: "sky", task: "mint", plan: "lilac" } as const;

export function CalendarView() {
  const { tz } = useApp();
  const router = useRouter();
  const [view, setView] = useState<View>("month");
  const [cursor, setCursor] = useState(() => todayKey(typeof window === "undefined" ? "UTC" : tz));
  const [items, setItems] = useState<CalendarItem[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [shareDay, setShareDay] = useState<string | null>(null);

  const today = todayKey(tz);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCursor(todayKey(tz));
  }, [tz]);

  // visible day keys
  const days = useMemo(() => {
    if (view === "day") return [cursor];
    const { y, m } = parseDayKey(cursor);
    const base = view === "week" ? cursor : `${y}-${pad(m)}-01`;
    const start = addDays(base, -dowOf(base));
    const count = view === "week" ? 7 : 42;
    return Array.from({ length: count }, (_, i) => addDays(start, i));
  }, [view, cursor]);

  const range = useMemo(() => rangeOf(days[0], days[days.length - 1], tz), [days, tz]);

  const load = useCallback(async () => {
    setError(null);
    const f = range.from.toISOString();
    const t = range.to.toISOString();
    const sb = supabase();
    const [i, n] = await Promise.all([
      sb
        .from("calendar_items")
        .select("*")
        .is("deleted_at", null)
        .or(`and(rrule.is.null,starts_at.lt.${t},or(ends_at.gt.${f},starts_at.gte.${f})),and(rrule.not.is.null,starts_at.lt.${t})`),
      sb.from("notes").select("*").gte("note_date", days[0]).lte("note_date", days[days.length - 1]),
    ]);
    if (i.error || n.error) setError((i.error || n.error)!.message);
    else {
      setItems(i.data as CalendarItem[]);
      setNotes(n.data as Note[]);
    }
    setLoading(false);
  }, [range, days]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
    const h = () => load();
    window.addEventListener("dailygo:synced", h);
    return () => window.removeEventListener("dailygo:synced", h);
  }, [load]);

  const byDay = useMemo(() => {
    const m = new Map<string, Occ[]>();
    const occs: Occ[] = expand(items, range.from, range.to, tz);
    for (const note of notes) {
      const s = startOfDayUtc(note.note_date, tz);
      occs.push({ id: `note:${note.id}`, kind: "note", note, start: s, end: new Date(s.getTime() + 864e5), allDay: true });
    }
    for (const o of occs) {
      for (const k of daysOf(o, tz)) {
        if (!m.has(k)) m.set(k, []);
        m.get(k)!.push(o);
      }
    }
    for (const l of m.values()) l.sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start.getTime() - b.start.getTime());
    return m;
  }, [items, notes, range, tz]);

  function move(dir: -1 | 1) {
    const { y, m } = parseDayKey(cursor);
    if (view === "month") {
      const t = new Date(Date.UTC(y, m - 1 + dir, 1));
      setCursor(`${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-01`);
    } else setCursor(addDays(cursor, dir * (view === "week" ? 7 : 1)));
  }

  function addAt(key: string, hour = 9) {
    const { y, m, d } = parseDayKey(key);
    const start = zonedToUtc(y, m, d, hour, 0, tz);
    setDialog({ mode: "new", start, dayKey: key });
  }

  // drag & drop: dropping on a day (month) or an hour slot (week/day)
  async function dropOn(occId: string, key: string, hour?: number) {
    const occ = [...byDay.values()].flat().find((o) => o.id === occId);
    if (!occ) return;
    const sb = supabase();
    if (occ.kind === "note" && occ.note) {
      const prev = notes;
      setNotes((l) => l.map((n) => (n.id === occ.note!.id ? { ...n, note_date: key } : n)));
      const { error } = await sb.from("notes").update({ note_date: key }).eq("id", occ.note.id);
      if (error) {
        setNotes(prev);
        setError("Couldn't move note: " + error.message);
      }
      return;
    }
    const it = occ.item!;
    const old = partsOf(occ.start, tz);
    const { y, m, d } = parseDayKey(key);
    const newStart = it.all_day
      ? zonedToUtc(y, m, d, 0, 0, tz)
      : zonedToUtc(y, m, d, hour ?? old.h, hour !== undefined ? 0 : old.mi, tz);
    const delta = newStart.getTime() - occ.start.getTime();
    // moving one occurrence of a repeating item shifts the whole series
    const shifted = new Date(new Date(it.starts_at).getTime() + delta);
    const patch = {
      starts_at: shifted.toISOString(),
      ends_at: it.ends_at ? new Date(new Date(it.ends_at).getTime() + delta).toISOString() : null
    };
    const prev = items;
    setItems((l) => l.map((x) => (x.id === it.id ? { ...x, ...patch } : x)));
    const { error } = await sb.from("calendar_items").update(patch).eq("id", it.id);
    if (error) {
      setItems(prev);
      setError("Couldn't move item: " + error.message);
    }
  }

  const title =
    view === "month"
      ? formatDayLabel(cursor, { weekday: undefined, day: undefined })
      : view === "week"
        ? `${formatDayLabel(days[0], { weekday: undefined, year: undefined })} – ${formatDayLabel(days[6], { weekday: undefined })}`
        : formatDayLabel(cursor);

  const openOcc = (o: Occ) => {
    if (o.kind === "note") router.push("/notes");
    else setDialog({ mode: "edit", item: o.item! });
  };

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-2xl font-black tracking-tight sm:text-3xl" aria-live="polite">{title}</h1>
        <div role="group" aria-label="Calendar view" className="flex overflow-hidden rounded-full border border-line bg-card p-1">
          {(["month", "week", "day"] as View[]).map((v) => (
            <button key={v} aria-pressed={view === v} onClick={() => setView(v)} className={`rounded-full px-4 py-1.5 text-sm font-bold capitalize ${view === v ? "bg-brand text-brand-fg" : ""}`}>
              {v}
            </button>
          ))}
        </div>
        <div className="flex gap-1">
          <button className="btn !px-0 !w-11" aria-label="Previous" onClick={() => move(-1)}><Icon name="left" size={18} /></button>
          <button className="btn" onClick={() => setCursor(today)}>Today</button>
          <button className="btn !px-0 !w-11" aria-label="Next" onClick={() => move(1)}><Icon name="right" size={18} /></button>
        </div>
        <button className="btn btn-primary" onClick={() => addAt(view === "month" ? today : cursor)}><Icon name="plus" size={18} /> Add</button>
        {view === "day" && <button className="btn" onClick={() => setShareDay(cursor)}><Icon name="link" size={18} /> Share day</button>}
      </div>

      {error && (
        <div role="alert" className="mb-3 flex items-center justify-between gap-3 rounded-xl border border-danger p-3 text-sm text-danger">
          <span>{error}</span>
          <button className="btn" onClick={load}>Retry</button>
        </div>
      )}
      {loading && <p className="mb-2 text-sm text-muted">Loading…</p>}

      {view === "month" ? (
        <MonthGrid days={days} cursor={cursor} today={today} byDay={byDay} tz={tz} onAdd={addAt} onOpen={openOcc} onDrop={dropOn} onDay={(k) => { setCursor(k); setView("day"); }} />
      ) : (
        <TimeGrid days={days} today={today} byDay={byDay} tz={tz} onAdd={addAt} onOpen={openOcc} onDrop={dropOn} onDay={(k) => { setCursor(k); setView("day"); }} />
      )}

      {!loading && !error && items.length === 0 && notes.length === 0 && (
        <div className="mt-6 text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/illustrations/empty-calendar.svg" alt="" className="mx-auto mb-2 w-48" />
          <p className="font-extrabold">Nothing planned yet</p>
          <p className="text-sm text-muted">Click a date or press Add to plan something.</p>
        </div>
      )}

      {dialog && (
        <ItemDialog
          state={dialog}
          onClose={() => setDialog(null)}
          onSaved={() => {
            setDialog(null);
            void load();
          }}
        />
      )}
      {shareDay && <ShareDialog scope="day" day={shareDay} onClose={() => setShareDay(null)} />}
    </div>
  );
}

type GridProps = {
  days: string[];
  today: string;
  byDay: Map<string, Occ[]>;
  tz: string;
  onAdd: (key: string, hour?: number) => void;
  onOpen: (o: Occ) => void;
  onDrop: (occId: string, key: string, hour?: number) => void;
  onDay: (key: string) => void;
};

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function chipClass(o: Occ) {
  return o.kind === "note" ? colorClass(o.note!.color) : colorClass(KIND_COLOR[o.item!.kind]);
}
function chipLabel(o: Occ, tz: string) {
  if (o.kind === "note") return o.note!.title || "Untitled";
  const it = o.item!;
  const t = it.all_day ? "" : formatTime(o.start, tz) + " ";
  return `${it.kind === "task" ? (it.done ? "☑ " : "☐ ") : ""}${t}${it.title || "Untitled"}`;
}

function Chip({ o, tz, onOpen }: { o: Occ; tz: string; onOpen: (o: Occ) => void }) {
  return (
    <button
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData("text/plain", o.id);
        e.dataTransfer.effectAllowed = "move";
      }}
      onClick={(e) => {
        e.stopPropagation();
        onOpen(o);
      }}
      className={`${chipClass(o)} block w-full cursor-grab truncate rounded-lg border px-2 py-0.5 text-left text-xs font-bold ${o.item?.done ? "line-through opacity-60" : ""}`}
      title={chipLabel(o, tz)}
    >
      {o.kind === "note" && <Icon name="note" size={12} className="mr-1 inline align-[-1px]" />}
      {chipLabel(o, tz)}
    </button>
  );
}

function MonthGrid({ days, cursor, today, byDay, tz, onAdd, onOpen, onDrop, onDay }: GridProps & { cursor: string }) {
  const month = parseDayKey(cursor).m;
  return (
    <div className="overflow-hidden rounded-[20px] border border-line bg-card">
      <div className="grid grid-cols-7 border-b border-line text-center text-xs font-bold text-muted">
        {WEEKDAYS.map((d) => <div key={d} className="py-2">{d}</div>)}
      </div>
      <div className="grid grid-cols-7">
        {days.map((k) => {
          const list = byDay.get(k) ?? [];
          const inMonth = parseDayKey(k).m === month;
          return (
            <div
              key={k}
              onClick={() => onAdd(k)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                onDrop(e.dataTransfer.getData("text/plain"), k);
              }}
              className={`min-h-20 cursor-pointer border-b border-r border-line p-1 sm:min-h-28 ${inMonth ? "" : "bg-bg/60 text-muted"}`}
            >
              <button
                onClick={(e) => { e.stopPropagation(); onDay(k); }}
                aria-label={`Open ${formatDayLabel(k)}`}
                className={`mb-1 grid h-6 w-6 place-items-center rounded-full text-xs font-bold ${k === today ? "bg-brand text-brand-fg" : ""}`}
              >
                {parseDayKey(k).d}
              </button>
              <div className="space-y-0.5">
                {list.slice(0, 3).map((o) => <Chip key={o.id + k} o={o} tz={tz} onOpen={onOpen} />)}
                {list.length > 3 && (
                  <button onClick={(e) => { e.stopPropagation(); onDay(k); }} className="text-xs font-semibold text-brand">+{list.length - 3} more</button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function TimeGrid({ days, today, byDay, tz, onAdd, onOpen, onDrop, onDay }: GridProps) {
  const hours = Array.from({ length: 24 }, (_, i) => i);
  const cols = days.length;
  return (
    <div className="overflow-x-auto rounded-[20px] border border-line bg-card">
      <div style={{ minWidth: cols === 1 ? 0 : 720 }}>
        <div className="grid border-b border-line" style={{ gridTemplateColumns: `3.5rem repeat(${cols}, 1fr)` }}>
          <div />
          {days.map((k) => {
            const allDay = (byDay.get(k) ?? []).filter((o) => o.allDay);
            return (
              <div
                key={k}
                className="min-h-14 border-l border-line p-1"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  onDrop(e.dataTransfer.getData("text/plain"), k);
                }}
              >
                <button onClick={() => onDay(k)} className={`mb-1 w-full text-center text-xs font-bold ${k === today ? "text-brand" : "text-muted"}`}>
                  {WEEKDAYS[dowOf(k)]} {parseDayKey(k).d}
                </button>
                <div className="space-y-0.5">{allDay.map((o) => <Chip key={o.id + k} o={o} tz={tz} onOpen={onOpen} />)}</div>
              </div>
            );
          })}
        </div>
        <div className="grid" style={{ gridTemplateColumns: `3.5rem repeat(${cols}, 1fr)` }}>
          <div>
            {hours.map((h) => (
              <div key={h} style={{ height: HOUR_PX }} className="pr-2 text-right text-[11px] text-muted">
                {h === 0 ? "" : new Intl.DateTimeFormat(undefined, { hour: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(2000, 0, 1, h)))}
              </div>
            ))}
          </div>
          {days.map((k) => (
            <DayColumn key={k} k={k} occs={(byDay.get(k) ?? []).filter((o) => !o.allDay)} tz={tz} onAdd={onAdd} onOpen={onOpen} onDrop={onDrop} hours={hours} />
          ))}
        </div>
      </div>
    </div>
  );
}

function DayColumn({ k, occs, tz, onAdd, onOpen, onDrop, hours }: { k: string; occs: Occ[]; tz: string; onAdd: GridProps["onAdd"]; onOpen: GridProps["onOpen"]; onDrop: GridProps["onDrop"]; hours: number[] }) {
  const dayStart = startOfDayUtc(k, tz).getTime();
  // greedy lanes for overlapping items
  const laid = useMemo(() => {
    const sorted = [...occs].sort((a, b) => a.start.getTime() - b.start.getTime());
    const lanes: number[] = [];
    const res = sorted.map((o) => {
      const s = Math.max(0, (o.start.getTime() - dayStart) / 60000);
      const e = Math.min(1440, Math.max(s + 30, (o.end.getTime() - dayStart) / 60000));
      let lane = lanes.findIndex((end) => end <= s);
      if (lane === -1) lane = lanes.push(0) - 1;
      lanes[lane] = e;
      return { o, s, e, lane };
    });
    return { res, count: Math.max(1, lanes.length) };
  }, [occs, dayStart]);

  return (
    <div className="relative border-l border-line">
      {hours.map((h) => (
        <div
          key={h}
          style={{ height: HOUR_PX }}
          className="cursor-pointer border-b border-line/60 hover:bg-brand/5"
          onClick={() => onAdd(k, h)}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            onDrop(e.dataTransfer.getData("text/plain"), k, h);
          }}
          aria-label={`Add at ${h}:00`}
        />
      ))}
      {laid.res.map(({ o, s, e, lane }) => (
        <div
          key={o.id}
          className="absolute px-0.5"
          style={{
            top: (s / 60) * HOUR_PX,
            height: Math.max(20, ((e - s) / 60) * HOUR_PX - 2),
            left: `${(lane / laid.count) * 100}%`,
            width: `${100 / laid.count}%`,
          }}
        >
          <div className="h-full">
            <Chip o={o} tz={tz} onOpen={onOpen} />
          </div>
        </div>
      ))}
    </div>
  );
}
