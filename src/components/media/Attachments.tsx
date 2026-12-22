"use client";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import type { Attachment } from "@/lib/types";
import { useApp } from "../AppContext";
import { VoiceRecorder } from "./VoiceRecorder";
import { CameraCapture } from "./CameraCapture";
import { Icon } from "../Icon";

function extFor(mime: string) {
  if (mime.includes("mp4") || mime.includes("aac")) return "m4a";
  if (mime.includes("ogg")) return "ogg";
  if (mime.includes("webm")) return "webm";
  if (mime.includes("png")) return "png";
  if (mime.includes("webp")) return "webp";
  return mime.startsWith("image/") ? "jpg" : "bin";
}

function useSignedUrl(path: string) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    supabase()
      .storage.from("attachments")
      .createSignedUrl(path, 3600)
      .then(({ data, error }: { data: { signedUrl: string } | null; error: unknown }) => {
        if (!live) return;
        if (error || !data) setFailed(true);
        else setUrl(data.signedUrl);
      });
    return () => {
      live = false;
    };
  }, [path]);
  return { url, failed };
}

export function Attachments({
  noteId,
  items,
  onChange,
}: {
  noteId: string;
  items: Attachment[];
  onChange: (a: Attachment[]) => void;
}) {
  const { userId } = useApp();
  const [error, setError] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [camera, setCamera] = useState(false);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const itemsRef = useRef(items);
  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  async function upload(kind: "audio" | "photo", blob: Blob, mime: string) {
    setBusy(true);
    setError(null);
    const sb = supabase();
    const path = `${userId}/${noteId}/${crypto.randomUUID()}.${extFor(mime)}`;
    const up = await sb.storage.from("attachments").upload(path, blob, { contentType: mime });
    if (up.error) {
      setBusy(false);
      return setError("Upload failed: " + up.error.message);
    }
    const { data, error } = await sb
      .from("attachments")
      .insert({ note_id: noteId, kind, storage_path: path, mime, user_id: userId })
      .select()
      .single();
    if (error) {
      await sb.storage.from("attachments").remove([path]);
      setError("Couldn't save attachment: " + error.message);
    } else onChange([...itemsRef.current, data as Attachment]);
    setBusy(false);
  }

  async function remove(a: Attachment) {
    const sb = supabase();
    const { error } = await sb.from("attachments").delete().eq("id", a.id);
    if (error) return setError("Couldn't delete: " + error.message);
    await sb.storage.from("attachments").remove([a.storage_path]);
    onChange(itemsRef.current.filter((x) => x.id !== a.id));
  }

  return (
    <section className="mt-4" aria-label="Attachments">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-bold">Attachments</span>
        <button className="btn !min-h-9 !bg-transparent" disabled={busy || recording} onClick={() => setRecording(true)}><Icon name="mic" size={16} /> Voice note</button>
        <button className="btn !min-h-9 !bg-transparent" disabled={busy} onClick={() => setCamera(true)}><Icon name="camera" size={16} /> Photo</button>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="sr-only"
          aria-label="Upload a photo"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void upload("photo", f, f.type || "image/jpeg");
            e.target.value = "";
          }}
        />
        <button className="btn !min-h-9 !bg-transparent" disabled={busy} onClick={() => fileRef.current?.click()}><Icon name="upload" size={16} /> Upload photo</button>
        {busy && <span role="status" className="text-sm">Uploading…</span>}
      </div>

      {recording && (
        <VoiceRecorder
          onCancel={() => setRecording(false)}
          onDone={async (blob, mime) => {
            setRecording(false);
            await upload("audio", blob, mime);
          }}
        />
      )}
      {camera && (
        <CameraCapture
          onClose={() => setCamera(false)}
          onPhoto={async (blob, mime) => {
            setCamera(false);
            await upload("photo", blob, mime);
          }}
        />
      )}

      {error && <p role="alert" className="mt-2 text-sm font-semibold">{error}</p>}

      {items.length > 0 && (
        <ul className="mt-2 grid gap-2 sm:grid-cols-2">
          {items.map((a) => (
            <li key={a.id} className="rounded-xl bg-black/10 p-2">
              <AttachmentView a={a} />
              <button className="mt-1 text-sm underline" onClick={() => remove(a)}>
                Delete {a.kind === "audio" ? "recording" : "photo"}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function AttachmentView({ a }: { a: Attachment }) {
  const { url, failed } = useSignedUrl(a.storage_path);
  if (failed) return <p className="text-sm">Couldn&apos;t load this file.</p>;
  if (!url) return <p className="text-sm">Loading…</p>;
  if (a.kind === "photo")
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={url} alt="Attached photo" className="max-h-64 w-full rounded-lg object-cover" />;

  // Safari can't play webm/ogg recorded in Chrome; offer a download instead of a silent player.
  const probe = typeof document !== "undefined" ? document.createElement("audio") : null;
  const playable = !probe || probe.canPlayType(a.mime.split(";")[0]) !== "";
  return (
    <div>
      <audio controls preload="metadata" src={url} className="w-full" aria-label="Voice note" />
      {!playable && (
        <p className="mt-1 text-sm">
          This browser can&apos;t play {a.mime.split(";")[0]}. <a className="underline" href={url} download>Download it</a>.
        </p>
      )}
    </div>
  );
}
