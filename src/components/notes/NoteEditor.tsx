"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import type { Attachment, ChecklistItem, Note } from "@/lib/types";
import { NOTE_COLORS, colorClass } from "@/lib/colors";
import { clearDraft, readDraft, useAutosave } from "@/hooks/useAutosave";
import { StatusLabel } from "../StatusLabel";
import { Modal } from "../Modal";
import { useApp } from "../AppContext";
import { Attachments } from "../media/Attachments";
import { noteFields } from "./NotesView";
import { Icon } from "../Icon";

export function NoteEditor({
  note,
  onChange,
  onDeleted,
  onClose,
}: {
  note: Note;
  onChange: (n: Note) => void;
  onDeleted: (id: string) => void;
  onClose: () => void;
}) {
  const { userId } = useApp();
  const [n, setN] = useState<Note>(() => {
    // restore an unsynced local draft if one exists
    const d = readDraft<Note>(`note:${note.id}`);
    return d?.dirty ? { ...note, ...d.value } : note;
  });
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [tagInput, setTagInput] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const draftKey = `note:${note.id}`;

  const save = useCallback(
    async (v: Note) => {
      const { error } = await supabase()
        .from("notes")
        .upsert({ ...noteFields(v), user_id: userId });
      if (error) throw error;
    },
    [userId],
  );
  const { status, flush } = useAutosave({ draftKey, value: n, save });

  useEffect(() => {
    onChange(n);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [n]);

  useEffect(() => {
    supabase()
      .from("attachments")
      .select("*")
      .eq("note_id", note.id)
      .order("created_at")
      .then(({ data }: { data: unknown }) => setAttachments((data as Attachment[]) ?? []));
  }, [note.id]);

  const set = (patch: Partial<Note>) => setN((x) => ({ ...x, ...patch }));

  const isEmpty = (x: Note) =>
    !x.title.trim() && !x.body.trim() && x.tags.length === 0 && x.checklist.every((c) => !c.text.trim());

  async function close() {
    if (isEmpty(n) && attachments.length === 0) {
      await supabase().from("notes").delete().eq("id", n.id);
      clearDraft(draftKey);
      onDeleted(n.id);
      return;
    }
    await flush();
    onClose();
  }

  async function remove() {
    setDeleteError(null);
    const sb = supabase();
    if (attachments.length) await sb.storage.from("attachments").remove(attachments.map((a) => a.storage_path));
    const { error } = await sb.from("notes").delete().eq("id", n.id);
    if (error) return setDeleteError(error.message);
    clearDraft(draftKey);
    onDeleted(n.id);
  }

  function addTag(raw: string) {
    const t = raw.trim().replace(/^#/, "").toLowerCase();
    if (t && !n.tags.includes(t)) set({ tags: [...n.tags, t] });
    setTagInput("");
  }

  const setItem = (id: string, patch: Partial<ChecklistItem>) =>
    set({ checklist: n.checklist.map((c) => (c.id === id ? { ...c, ...patch } : c)) });
  const lastItem = useRef<HTMLInputElement>(null);

  return (
    <Modal title="Edit note" onClose={close} labelledBy="note-title" className={`${colorClass(n.color)} !border`}>
      <div className="mb-3 flex items-center gap-2">
        <StatusLabel status={status} />
        <button
          className="btn ml-auto !min-h-9 !bg-transparent"
          aria-pressed={n.pinned}
          onClick={() => set({ pinned: !n.pinned })}
        >
          <Icon name="pin" size={16} /> {n.pinned ? "Pinned" : "Pin"}
        </button>
        <button className="btn !min-h-9 !bg-transparent" onClick={close}>Done</button>
      </div>

      <input
        id="note-title"
        className="w-full bg-transparent text-xl font-extrabold outline-none placeholder:opacity-60"
        placeholder="Title"
        aria-label="Title"
        value={n.title}
        onChange={(e) => set({ title: e.target.value })}
      />
      <textarea
        className="mt-2 min-h-32 w-full resize-y bg-transparent outline-none placeholder:opacity-60"
        placeholder="Start typing…"
        aria-label="Note body"
        value={n.body}
        onChange={(e) => set({ body: e.target.value })}
      />

      <fieldset className="mt-2">
        <legend className="mb-1 text-sm font-bold">Checklist</legend>
        <ul className="space-y-1">
          {n.checklist.map((c, i) => (
            <li key={c.id} className="flex items-center gap-2">
              <input
                type="checkbox"
                className="h-5 w-5"
                checked={c.done}
                aria-label={`Done: ${c.text || "item"}`}
                onChange={(e) => setItem(c.id, { done: e.target.checked })}
              />
              <input
                ref={i === n.checklist.length - 1 ? lastItem : undefined}
                className={`flex-1 bg-transparent py-1 outline-none ${c.done ? "line-through opacity-60" : ""}`}
                value={c.text}
                aria-label={`Checklist item ${i + 1}`}
                onChange={(e) => setItem(c.id, { text: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    const id = crypto.randomUUID();
                    set({ checklist: [...n.checklist.slice(0, i + 1), { id, text: "", done: false }, ...n.checklist.slice(i + 1)] });
                    setTimeout(() => document.querySelector<HTMLInputElement>(`[aria-label="Checklist item ${i + 2}"]`)?.focus(), 30);
                  }
                  if (e.key === "Backspace" && !c.text) {
                    e.preventDefault();
                    set({ checklist: n.checklist.filter((x) => x.id !== c.id) });
                  }
                }}
              />
              <button className="px-2 opacity-70 hover:opacity-100" aria-label="Remove item" onClick={() => set({ checklist: n.checklist.filter((x) => x.id !== c.id) })}>
                <Icon name="close" size={14} />
              </button>
            </li>
          ))}
        </ul>
        <button
          className="mt-1 text-sm font-semibold underline"
          onClick={() => {
            set({ checklist: [...n.checklist, { id: crypto.randomUUID(), text: "", done: false }] });
            setTimeout(() => lastItem.current?.focus(), 30);
          }}
        >
          + Add item
        </button>
      </fieldset>

      <div className="mt-4">
        <label className="mb-1 block text-sm font-bold" htmlFor="tags">Tags</label>
        <div className="flex flex-wrap items-center gap-1.5">
          {n.tags.map((t) => (
            <span key={t} className="inline-flex items-center gap-1 rounded-full bg-black/10 px-2.5 py-1 text-sm">
              #{t}
              <button aria-label={`Remove tag ${t}`} onClick={() => set({ tags: n.tags.filter((x) => x !== t) })}><Icon name="close" size={12} /></button>
            </span>
          ))}
          <input
            id="tags"
            className="min-w-24 flex-1 bg-transparent py-1 outline-none placeholder:opacity-60"
            placeholder="Add tag, press Enter"
            value={tagInput}
            onChange={(e) => (e.target.value.endsWith(",") ? addTag(e.target.value.slice(0, -1)) : setTagInput(e.target.value))}
            onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addTag(tagInput))}
            onBlur={() => tagInput && addTag(tagInput)}
          />
        </div>
      </div>

      <Attachments noteId={n.id} items={attachments} onChange={setAttachments} />

      <div className="mt-4 flex flex-wrap items-end gap-4">
        <div role="radiogroup" aria-label="Note color">
          <span className="mb-1 block text-sm font-bold">Color</span>
          <div className="flex flex-wrap gap-2">
            {NOTE_COLORS.map((c) => (
              <button
                key={c}
                role="radio"
                aria-checked={n.color === c}
                aria-label={c}
                title={c}
                onClick={() => set({ color: c })}
                className={`nc nc-${c} h-8 w-8 rounded-full border-2 ${n.color === c ? "ring-2 ring-offset-2 ring-current" : ""}`}
                style={{ borderColor: "var(--nfg)" }}
              />
            ))}
          </div>
        </div>
        <div>
          <label className="mb-1 block text-sm font-bold" htmlFor="ndate">Date</label>
          <input id="ndate" type="date" className="rounded-lg border border-current/30 bg-transparent px-2 py-1" value={n.note_date} onChange={(e) => e.target.value && set({ note_date: e.target.value })} />
        </div>
        <div className="ml-auto">
          {confirmDelete ? (
            <span className="flex items-center gap-2 text-sm">
              Delete this note?
              <button className="btn btn-danger !min-h-9" onClick={remove}>Yes, delete</button>
              <button className="btn !min-h-9 !bg-transparent" onClick={() => setConfirmDelete(false)}>Cancel</button>
            </span>
          ) : (
            <button className="btn !min-h-9 !bg-transparent" onClick={() => setConfirmDelete(true)}><Icon name="trash" size={16} /> Delete</button>
          )}
        </div>
      </div>
      {deleteError && <p role="alert" className="mt-2 text-sm font-semibold">{deleteError}</p>}
    </Modal>
  );
}
