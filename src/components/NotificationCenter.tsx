"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import type { AppNotification } from "@/lib/types";
import { Modal } from "./Modal";
import { Icon } from "./Icon";
import { useApp } from "./AppContext";
import { formatDateTime } from "@/lib/time";

const POLL_MS = 30_000;
const inMinutes = (m: number) => new Date(Date.now() + m * 60_000).toISOString();

export function NotificationCenter() {
  const { tz } = useApp();
  const [list, setList] = useState<AppNotification[]>([]);
  const [open, setOpen] = useState(false);
  const [toasts, setToasts] = useState<AppNotification[]>([]);
  const [missed, setMissed] = useState<AppNotification[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const seen = useRef<Set<string> | null>(null);
  const panel = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    const sb = supabase();
    await sb.rpc("process_my_reminders"); // fire anything that came due (incl. while away)
    const { data, error } = await sb
      .from("notifications")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(40);
    if (error) return setError(error.message);
    setError(null);
    const rows = data as AppNotification[];
    setList(rows);
    const unread = rows.filter((n) => !n.read_at);
    if (seen.current === null) {
      seen.current = new Set(rows.map((n) => n.id));
      if (unread.length) setMissed(unread); // reminders that fired before this visit
    } else {
      const fresh = unread.filter((n) => !seen.current!.has(n.id));
      fresh.forEach((n) => seen.current!.add(n.id));
      if (fresh.length) setToasts((t) => [...fresh, ...t].slice(0, 3));
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
    const id = setInterval(load, POLL_MS);
    const vis = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", vis);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", vis);
    };
  }, [load]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !panel.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const unread = list.filter((n) => !n.read_at).length;

  async function markRead(ids: string[]) {
    const at = new Date().toISOString();
    setList((l) => l.map((n) => (ids.includes(n.id) ? { ...n, read_at: n.read_at ?? at } : n)));
    setToasts((t) => t.filter((n) => !ids.includes(n.id)));
    setMissed((m) => (m ? m.filter((n) => !ids.includes(n.id)) : m));
    await supabase().from("notifications").update({ read_at: at }).in("id", ids);
  }

  async function snooze(n: AppNotification, minutes: number) {
    if (n.reminder_id) {
      const next = inMinutes(minutes);
      const { error } = await supabase().from("reminders").update({ next_fire_at: next, done_at: null }).eq("id", n.reminder_id);
      if (error) return setError(error.message);
    }
    await markRead([n.id]);
  }

  async function done(n: AppNotification) {
    const sb = supabase();
    if (n.reminder_id) {
      const { data: r } = await sb.from("reminders").select("repeat").eq("id", n.reminder_id).maybeSingle();
      if (r && r.repeat === "none") {
        await sb.from("reminders").update({ done_at: new Date().toISOString(), next_fire_at: null }).eq("id", n.reminder_id);
        if (n.item_id) await sb.from("calendar_items").update({ done: true }).eq("id", n.item_id).eq("kind", "task");
      }
    }
    await markRead([n.id]);
  }

  const actions = (n: AppNotification) => (
    <div className="mt-2 flex flex-wrap gap-2">
      <button className="btn !min-h-8 !px-3 text-sm" onClick={() => snooze(n, 10)}>Snooze 10 min</button>
      <button className="btn !min-h-8 !px-3 text-sm" onClick={() => snooze(n, 60)}>1 hour</button>
      <button className="btn btn-primary !min-h-8 !px-3 text-sm" onClick={() => done(n)}>Mark done</button>
    </div>
  );

  return (
    <div className="relative" ref={panel}>
      <button
        className="relative grid h-11 w-11 place-items-center rounded-full border border-line bg-card"
        aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`}
        aria-expanded={open}
        aria-haspopup="true"
        onClick={() => setOpen((o) => !o)}
      >
        <Icon name="bell" size={20} />
        {unread > 0 && (
          <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-danger px-1 text-xs font-bold text-white" aria-hidden>
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 z-40 mt-2 max-h-[70dvh] w-[min(22rem,92vw)] overflow-y-auto rounded-[20px] border border-line bg-card p-3 shadow-xl">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="font-bold">Notifications</h2>
            {unread > 0 && (
              <button className="text-sm underline" onClick={() => markRead(list.filter((n) => !n.read_at).map((n) => n.id))}>
                Mark all read
              </button>
            )}
          </div>
          {error && <p role="alert" className="mb-2 text-sm text-danger">{error}</p>}
          {list.length === 0 ? (
            <div className="py-4 text-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/illustrations/all-caught-up.svg" alt="" className="mx-auto mb-2 w-40" />
              <p className="font-bold">All caught up</p>
              <p className="text-sm text-muted">Set a reminder on a task or plan in the calendar.</p>
            </div>
          ) : (
            <ul className="space-y-2">
              {list.map((n) => (
                <li key={n.id} className={`rounded-xl border border-line p-3 ${n.read_at ? "opacity-70" : "bg-bg"}`}>
                  <p className="font-semibold">{n.title}</p>
                  <p className="text-xs text-muted">{formatDateTime(n.created_at, tz)}</p>
                  {!n.read_at && actions(n)}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className="fixed right-3 top-16 z-50 flex w-[min(22rem,92vw)] flex-col gap-2" aria-live="assertive">
        {toasts.map((n) => (
          <div key={n.id} role="alert" className="rounded-2xl border border-brand bg-card p-3 shadow-xl">
            <div className="flex items-start justify-between gap-2">
              <p className="flex items-center gap-1.5 font-bold"><Icon name="clock" size={16} className="text-brand" /> {n.title}</p>
              <button aria-label="Dismiss" onClick={() => markRead([n.id])}><Icon name="close" size={16} /></button>
            </div>
            <p className="text-sm text-muted">Reminder is due</p>
            {actions(n)}
          </div>
        ))}
      </div>

      {missed && missed.length > 0 && (
        <Modal title="Missed reminders" onClose={() => setMissed(null)}>
          <h2 className="mb-1 text-lg font-bold">While you were away</h2>
          <p className="mb-3 text-sm text-muted">You have {missed.length} reminder{missed.length > 1 ? "s" : ""} you haven&apos;t seen.</p>
          <ul className="space-y-2">
            {missed.map((n) => (
              <li key={n.id} className="rounded-xl border border-line p-3">
                <p className="font-semibold">{n.title}</p>
                <p className="text-xs text-muted">{formatDateTime(n.created_at, tz)}</p>
                {actions(n)}
              </li>
            ))}
          </ul>
          <div className="mt-4 flex justify-end gap-2">
            <button className="btn" onClick={() => setMissed(null)}>Close</button>
            <button className="btn btn-primary" onClick={() => markRead(missed.map((n) => n.id))}>Dismiss all</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
