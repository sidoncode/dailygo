"use client";
import { useEffect, useRef, useState } from "react";

// Safari records audio/mp4; Chrome/Firefox prefer webm/ogg. Pick the first supported type.
const CANDIDATES = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus", "audio/webm", "audio/aac"];

function pickMime(): string | undefined {
  if (typeof MediaRecorder === "undefined") return undefined;
  return CANDIDATES.find((m) => MediaRecorder.isTypeSupported(m));
}

export function VoiceRecorder({ onDone, onCancel }: { onDone: (b: Blob, mime: string) => void; onCancel: () => void }) {
  const [state, setState] = useState<"asking" | "recording" | "error">("asking");
  const [error, setError] = useState<string | null>(null);
  const [secs, setSecs] = useState(0);
  const rec = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const chunks = useRef<Blob[]>([]);
  const cancelled = useRef(false);

  useEffect(() => {
    let timer: ReturnType<typeof setInterval>;
    (async () => {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
        setError("Voice recording isn't supported in this browser.");
        return setState("error");
      }
      try {
        const s = await navigator.mediaDevices.getUserMedia({ audio: true });
        stream.current = s;
        const mime = pickMime();
        const r = new MediaRecorder(s, mime ? { mimeType: mime } : undefined);
        rec.current = r;
        r.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
        r.onstop = () => {
          s.getTracks().forEach((t) => t.stop());
          if (cancelled.current) return;
          const type = r.mimeType || mime || "audio/mp4";
          onDone(new Blob(chunks.current, { type }), type);
        };
        r.start();
        setState("recording");
        timer = setInterval(() => setSecs((x) => x + 1), 1000);
      } catch (e) {
        setError(
          (e as Error).name === "NotAllowedError"
            ? "Microphone access was blocked. Allow it in your browser settings and try again."
            : "Couldn't start the microphone: " + (e as Error).message,
        );
        setState("error");
      }
    })();
    return () => {
      clearInterval(timer);
      cancelled.current = true;
      if (rec.current?.state === "recording") rec.current.stop();
      stream.current?.getTracks().forEach((t) => t.stop());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="mt-2 flex flex-wrap items-center gap-3 rounded-xl bg-black/10 p-3" role="group" aria-label="Voice recorder">
      {state === "asking" && <span role="status">Waiting for microphone permission…</span>}
      {state === "recording" && (
        <>
          <span className="inline-block h-3 w-3 animate-pulse rounded-full bg-red-600" aria-hidden />
          <span role="timer" aria-label="Recording time">
            {Math.floor(secs / 60)}:{String(secs % 60).padStart(2, "0")}
          </span>
          <button
            className="btn !min-h-9 btn-primary"
            onClick={() => {
              cancelled.current = false;
              rec.current?.stop();
            }}
          >
            Stop &amp; save
          </button>
        </>
      )}
      {state === "error" && <p role="alert" className="text-sm font-semibold">{error}</p>}
      <button className="btn !min-h-9 !bg-transparent" onClick={onCancel}>Cancel</button>
    </div>
  );
}
