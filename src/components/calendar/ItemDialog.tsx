"use client";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import type { CalendarItem, ItemKind, Reminder, Repeat } from "@/lib/types";
import { Modal } from "../Modal";
import { useApp } from "../AppContext";
import { ShareDialog } from "./ShareDialog";
import { Icon } from "../Icon";
import { addDays, dayKey, fromLocalInput, nextOccurrence, parseRrule, startOfDayUtc, toLocalInput, toRrule, type RepeatKind } from "@/lib/time";

export type DialogState =
  | { mode: "new"; start: Date; dayKey: string }
  | { mode: "edit"; item: CalendarItem };

type Kind = ItemKind | "note";

export function ItemDialog({ state, onClose, onSaved }: { state: DialogState; onClose: () => void; onSaved: () => void }) {
  const { userId, tz } = useApp();
  const editing = state.mode === "edit" ? state.item : null;
  const initialStart = editing ? new Date(editing.starts_at) : state.mode === "new" ? state.start : new Date();

  const [kind, setKind] = useState<Kind>(editing?.kind ?? "event");
  const [title, setTitle] = useState(editing?.title ?? "");
  const [description, setDescription] = useState(editing?.description ?? "");
  const [allDay, setAllDay] = useState(editing?.all_day ?? false);
  const [start, setStart] = useState(toLocalInput(initialStart, tz));
  const [end, setEnd] = useState(toLocalInput(editing?.ends_at ? new Date(editing.ends_at) : new Date(initialStart.getTime() + 3600_000), tz));
  // all-day events use an inclusive end date in the UI (stored exclusive)
  const [endDate, setEndDate] = useState(
    editing?.all_day && editing.ends_at ? dayKey(new Date(new Date(editing.ends_at).getTime() - 1000), tz) : dayKey(initialStart, tz),
  );
  const [repeat, setRepeat] = useState<RepeatKind>(parseRrule(editing?.rrule ?? null).repeat);
  const [isPrivate, setIsPrivate] = useState(editing?.is_private ?? false);
  const [done, setDone] = useState(editing?.done ?? false);
  const [remind, setRemind] = useState(false);
  const [remindAt, setRemindAt] = useState(toLocalInput(initialStart, tz));
  const [remindRepeat, setRemindRepeat] = useState<Repeat>("none");
  const [existingReminder, setExistingReminder] = useState<Reminder | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [share, setShare] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!editing) return;
    supabase()
      .from("reminders")
      .select("*")
      .eq("item_id", editing.id)
      .maybeSingle()
      .then(({ data }: { data: unknown }) => {
        if (data) {
          const r = data as Reminder;
          setExistingReminder(r);
          setRemind(true);
          setRemindAt(toLocalInput(r.remind_at, tz));
          setRemindRepeat(r.repeat);
        }
      });
  }, [editing, tz]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return setError("Please add a title.");
    setBusy(true);
    setError(null);
    const sb = supabase();

    if (kind === "note") {
      const { error } = await sb.from("notes").insert({ title: title.trim(), body: description, note_date: dayKey(fromLocalInput(start, tz), tz), user_id: userId });
      setBusy(false);
      return error ? setError(error.message) : onSaved();
    }

    let startsAt: Date;
    let endsAt: Date | null;
    if (allDay) {
      startsAt = startOfDayUtc(start.slice(0, 10), tz);
      endsAt = startOfDayUtc(addDays(endDate < start.slice(0, 10) ? start.slice(0, 10) : endDate, 1), tz);
    } else {
      startsAt = fromLocalInput(start, tz);
      endsAt = kind === "task" ? null : fromLocalInput(end, tz);
      if (endsAt && endsAt < startsAt) endsAt = startsAt;
    }

    const row = {
      id: editing?.id ?? crypto.randomUUID(),
      user_id: userId,
      kind,
      title: title.trim(),
      description,
      starts_at: startsAt.toISOString(),
      ends_at: endsAt?.toISOString() ?? null,
      all_day: allDay,
      rrule: toRrule(repeat),
      is_private: isPrivate,
      done,
    };
    const { error: ie } = await sb.from("calendar_items").upsert(row);
    if (ie) {
      setBusy(false);
      return setError(ie.message);
    }

    // a private item that has been shared before can no longer be viewed through its links
    if (isPrivate) await sb.from("shares").update({ revoked_at: new Date().toISOString() }).eq("item_id", row.id).is("revoked_at", null);

    if (remind) {
      const anchor = fromLocalInput(remindAt, tz);
      const next = remindRepeat === "none" ? anchor : (anchor > new Date() ? anchor : nextOccurrence(anchor, remindRepeat, new Date(), tz));
      const same = existingReminder && new Date(existingReminder.remind_at).getTime() === anchor.getTime() && existingReminder.repeat === remindRepeat;
      const { error: re } = await sb.from("reminders").upsert(
        {
          user_id: userId,
          item_id: row.id,
          remind_at: anchor.toISOString(),
          repeat: remindRepeat,
          ...(same ? {} : { next_fire_at: next?.toISOString() ?? null, notified_at: null, done_at: null }),
        },
        { onConflict: "item_id" },
      );
      if (re) {
        setBusy(false);
        return setError("Saved, but the reminder failed: " + re.message);
      }
    } else if (existingReminder) {
      await sb.from("reminders").delete().eq("id", existingReminder.id);
    }
    setBusy(false);
    onSaved();
  }

  async function remove() {
    if (!editing) return;
    setBusy(true);
    const sb = supabase();
    const { error } = await sb.from("calendar_items").delete().eq("id", editing.id);
    setBusy(false);
    if (error) return setError(error.message);
    onSaved();
  }

  const isNote = kind === "note";
  return (
    <>
      <Modal title={editing ? "Edit item" : "New item"} onClose={onClose} labelledBy="item-h">
        <form onSubmit={save} className="space-y-3">
          <h2 id="item-h" className="text-lg font-extrabold">{editing ? "Edit item" : "Add to your day"}</h2>

          {!editing && (
            <div role="radiogroup" aria-label="Type" className="flex flex-wrap gap-2">
              {(["event", "task", "plan", "note"] as Kind[]).map((k) => (
                <button type="button" key={k} role="radio" aria-checked={kind === k} onClick={() => setKind(k)} className={`btn !min-h-9 capitalize ${kind === k ? "btn-primary" : ""}`}>
                  {k}
                </button>
              ))}
            </div>
          )}

          <div>
            <label className="label" htmlFor="it-title">Title</label>
            <input id="it-title" className="input" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>

          {!isNote && (
            <label className="flex items-center gap-2 text-sm font-semibold">
              <input type="checkbox" className="h-5 w-5" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} /> All day
            </label>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="it-start">{kind === "task" ? "Due" : "Starts"}</label>
              <input id="it-start" className="input" type={allDay || isNote ? "date" : "datetime-local"} value={allDay || isNote ? start.slice(0, 10) : start} onChange={(e) => setStart(allDay || isNote ? e.target.value + "T00:00" : e.target.value)} required />
            </div>
            {!isNote && kind !== "task" && (
              <div>
                <label className="label" htmlFor="it-end">Ends</label>
                {allDay ? (
                  <input id="it-end" className="input" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
                ) : (
                  <input id="it-end" className="input" type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} />
                )}
              </div>
            )}
          </div>

          <div>
            <label className="label" htmlFor="it-desc">{isNote ? "Note" : "Details"}</label>
            <textarea id="it-desc" className="input min-h-20" value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>

          {!isNote && (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="label" htmlFor="it-repeat">Repeats</label>
                  <select id="it-repeat" className="input" value={repeat} onChange={(e) => setRepeat(e.target.value as RepeatKind)}>
                    <option value="none">Does not repeat</option>
                    <option value="daily">Daily</option>
                    <option value="weekly">Weekly</option>
                    <option value="monthly">Monthly</option>
                  </select>
                </div>
                {kind === "task" && editing && (
                  <label className="flex items-end gap-2 pb-2 text-sm font-semibold">
                    <input type="checkbox" className="h-5 w-5" checked={done} onChange={(e) => setDone(e.target.checked)} /> Mark as done
                  </label>
                )}
              </div>

              <fieldset className="rounded-xl border border-line p-3">
                <legend className="px-1 text-sm font-bold">Reminder</legend>
                <label className="flex items-center gap-2 text-sm font-semibold">
                  <input type="checkbox" className="h-5 w-5" checked={remind} onChange={(e) => setRemind(e.target.checked)} /> Remind me
                </label>
                {remind && (
                  <div className="mt-2 grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="label" htmlFor="rm-at">When</label>
                      <input id="rm-at" type="datetime-local" className="input" value={remindAt} onChange={(e) => setRemindAt(e.target.value)} />
                    </div>
                    <div>
                      <label className="label" htmlFor="rm-rep">Repeat</label>
                      <select id="rm-rep" className="input" value={remindRepeat} onChange={(e) => setRemindRepeat(e.target.value as Repeat)}>
                        <option value="none">Once</option>
                        <option value="daily">Daily</option>
                        <option value="weekly">Weekly</option>
                        <option value="monthly">Monthly</option>
                      </select>
                    </div>
                  </div>
                )}
              </fieldset>

              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" className="mt-0.5 h-5 w-5" checked={isPrivate} onChange={(e) => setIsPrivate(e.target.checked)} />
                <span><strong>Private.</strong> Can&apos;t be shared with a link.</span>
              </label>
            </>
          )}

          {error && <p role="alert" className="text-sm font-semibold text-danger">{error}</p>}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            {editing && !confirmDelete && <button type="button" className="btn btn-danger" onClick={() => setConfirmDelete(true)}>Delete</button>}
            {confirmDelete && (
              <span className="flex items-center gap-2 text-sm">
                Delete?
                <button type="button" className="btn btn-danger !min-h-9" onClick={remove} disabled={busy}>Yes</button>
                <button type="button" className="btn !min-h-9" onClick={() => setConfirmDelete(false)}>No</button>
              </span>
            )}
            {editing && !isPrivate && !editing.is_private && <button type="button" className="btn" onClick={() => setShare(true)}><Icon name="link" size={16} /> Share</button>}
            <span className="ml-auto flex gap-2">
              <button type="button" className="btn" onClick={onClose}>Cancel</button>
              <button className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : "Save"}</button>
            </span>
          </div>
        </form>
      </Modal>
      {share && editing && <ShareDialog scope="item" itemId={editing.id} onClose={() => setShare(false)} />}
    </>
  );
}
