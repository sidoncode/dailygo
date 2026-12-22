"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import type { Note } from "@/lib/types";
import { colorClass } from "@/lib/colors";
import { useApp } from "../AppContext";
import { Icon } from "../Icon";
import { NoteEditor } from "./NoteEditor";
import { dirtyDraftKeys, readDraft, clearDraft } from "@/hooks/useAutosave";
import { todayKey } from "@/lib/time";

export function noteFields(n: Note) {
  return {
    id: n.id,
    title: n.title,
    body: n.body,
    color: n.color,
    pinned: n.pinned,
    note_date: n.note_date,
    tags: n.tags,
    checklist: n.checklist,
  };
}

export function NotesView() {
  const { userId, tz } = useApp();
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [tag, setTag] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    // push any drafts that never reached the server (e.g. closed tab while offline)
    for (const key of dirtyDraftKeys("note:")) {
      const d = readDraft<Note>(key);
      if (d?.dirty) {
        const { error } = await supabase().from("notes").upsert({ ...noteFields(d.value), user_id: userId });
        if (!error) clearDraft(key);
      }
    }
    const { data, error } = await supabase()
      .from("notes")
      .select("*")
      .order("pinned", { ascending: false })
      .order("updated_at", { ascending: false });
    if (error) setError(error.message);
    else setNotes(data as Note[]);
  }, [userId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function newNote() {
    const n: Note = {
      id: crypto.randomUUID(),
      user_id: userId,
      title: "",
      body: "",
      color: "sun",
      pinned: false,
      note_date: todayKey(tz),
      tags: [],
      checklist: [],
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    setNotes((l) => [n, ...(l ?? [])]);
    setOpenId(n.id);
    // create the row now so attachments can reference it; autosave retries if this fails
    await supabase().from("notes").upsert({ ...noteFields(n), user_id: userId });
  }

  async function togglePin(n: Note) {
    const pinned = !n.pinned;
    setNotes((l) => l?.map((x) => (x.id === n.id ? { ...x, pinned } : x)) ?? l);
    const { error } = await supabase().from("notes").update({ pinned }).eq("id", n.id);
    if (error) {
      setNotes((l) => l?.map((x) => (x.id === n.id ? { ...x, pinned: !pinned } : x)) ?? l);
      setError("Couldn't update pin: " + error.message);
    }
  }

  const allTags = useMemo(() => Array.from(new Set((notes ?? []).flatMap((n) => n.tags))).sort(), [notes]);

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    const list = (notes ?? []).filter((n) => {
      if (tag && !n.tags.includes(tag)) return false;
      if (!s) return true;
      return (
        n.title.toLowerCase().includes(s) ||
        n.body.toLowerCase().includes(s) ||
        n.tags.some((t) => t.toLowerCase().includes(s)) ||
        n.checklist.some((c) => c.text.toLowerCase().includes(s))
      );
    });
    return list.sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updated_at.localeCompare(a.updated_at));
  }, [notes, q, tag]);

  const open = notes?.find((n) => n.id === openId) ?? null;
  const pinned = shown.filter((n) => n.pinned);
  const others = shown.filter((n) => !n.pinned);

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-3xl font-black tracking-tight">Notes</h1>
        <label className="sr-only" htmlFor="search">Search notes</label>
        <div className="relative w-full max-w-xs">
          <Icon name="search" size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
          <input
            id="search"
            type="search"
            className="input !rounded-full !pl-10"
            placeholder="Search notes, tags, tasks…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <button className="btn btn-primary" onClick={newNote}><Icon name="plus" size={18} /> New note</button>
      </div>

      {allTags.length > 0 && (
        <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Filter by tag">
          <button className={`btn !min-h-9 !px-4 text-sm ${tag === null ? "btn-primary" : ""}`} onClick={() => setTag(null)}>All</button>
          {allTags.map((t) => (
            <button key={t} aria-pressed={tag === t} className={`btn !min-h-9 !px-4 text-sm ${tag === t ? "btn-primary" : ""}`} onClick={() => setTag(tag === t ? null : t)}>
              #{t}
            </button>
          ))}
        </div>
      )}

      {error && (
        <div role="alert" className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-danger p-3 text-sm text-danger">
          <span>{error}</span>
          <button className="btn" onClick={load}>Try again</button>
        </div>
      )}

      {notes === null && !error && <p className="text-muted">Loading your notes…</p>}

      {notes && notes.length === 0 && (
        <div className="rounded-[28px] border-2 border-dashed border-line p-10 text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/illustrations/empty-notes.svg" alt="" className="mx-auto mb-2 w-52" />
          <h2 className="mt-2 text-lg font-extrabold">No notes yet</h2>
          <p className="mb-4 text-muted">Capture an idea, a checklist or a voice memo.</p>
          <button className="btn btn-primary" onClick={newNote}>Write your first note</button>
        </div>
      )}

      {notes && notes.length > 0 && shown.length === 0 && (
        <p className="text-muted">Nothing matches &ldquo;{q || tag}&rdquo;.</p>
      )}

      {pinned.length > 0 && <Section title="Pinned" notes={pinned} onOpen={setOpenId} onPin={togglePin} />}
      {others.length > 0 && <Section title={pinned.length ? "Others" : ""} notes={others} onOpen={setOpenId} onPin={togglePin} />}

      {open && (
        <NoteEditor
          note={open}
          onChange={(n) => setNotes((l) => l?.map((x) => (x.id === n.id ? n : x)) ?? l)}
          onDeleted={(id) => {
            setNotes((l) => l?.filter((x) => x.id !== id) ?? l);
            setOpenId(null);
          }}
          onClose={() => setOpenId(null)}
        />
      )}
    </div>
  );
}

function Section({ title, notes, onOpen, onPin }: { title: string; notes: Note[]; onOpen: (id: string) => void; onPin: (n: Note) => void }) {
  return (
    <section className="mb-6" aria-label={title || "Notes"}>
      {title && <h2 className="mb-2 text-xs font-extrabold uppercase tracking-wider text-muted">{title}</h2>}
      <ul className="columns-1 gap-3 sm:columns-2 lg:columns-3">
        {notes.map((n) => (
          <li key={n.id} className="mb-3 break-inside-avoid">
            <div className={`${colorClass(n.color)} relative rounded-[20px] border p-5`}>
              <button className="block w-full text-left" onClick={() => onOpen(n.id)} aria-label={`Open note ${n.title || "Untitled"}`}>
                <h3 className="pr-8 text-lg font-extrabold">{n.title || "Untitled"}</h3>
                {n.body && <p className="mt-1 line-clamp-6 whitespace-pre-wrap text-sm opacity-90">{n.body}</p>}
                {n.checklist.length > 0 && (
                  <ul className="mt-2 space-y-0.5 text-sm">
                    {n.checklist.slice(0, 4).map((c) => (
                      <li key={c.id} className={c.done ? "line-through opacity-60" : ""}>
                        {c.done ? "☑" : "☐"} {c.text}
                      </li>
                    ))}
                    {n.checklist.length > 4 && <li className="opacity-70">+{n.checklist.length - 4} more</li>}
                  </ul>
                )}
                {n.tags.length > 0 && (
                  <p className="mt-3 flex flex-wrap gap-1.5">
                    {n.tags.map((t) => <span key={t} className="rounded-full bg-black/10 px-2.5 py-0.5 text-xs font-bold">#{t}</span>)}
                  </p>
                )}
              </button>
              <button
                onClick={() => onPin(n)}
                aria-pressed={n.pinned}
                aria-label={n.pinned ? "Unpin note" : "Pin note"}
                className="absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-full hover:bg-black/10"
              >
                <Icon name="pin" size={18} className={n.pinned ? "" : "opacity-40"} />
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
