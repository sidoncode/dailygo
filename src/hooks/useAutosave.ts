"use client";
import { useCallback, useEffect, useRef, useState } from "react";

export type SaveStatus = "idle" | "saving" | "saved" | "offline" | "error";

const PREFIX = "dailygo:draft:";

export function readDraft<T>(key: string): { value: T; dirty: boolean; ts: number } | null {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function writeDraft<T>(key: string, value: T, dirty: boolean) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify({ value, dirty, ts: Date.now() }));
  } catch {
    // storage full or blocked; saving to the server still proceeds
  }
}

export function clearDraft(key: string) {
  try {
    localStorage.removeItem(PREFIX + key);
  } catch {}
}

export function dirtyDraftKeys(prefix: string): string[] {
  const out: string[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k?.startsWith(PREFIX + prefix)) {
        const d = readDraft(k.slice(PREFIX.length));
        if (d?.dirty) out.push(k.slice(PREFIX.length));
      }
    }
  } catch {}
  return out;
}

/**
 * Debounced autosave. Every change is written to a local draft immediately, then pushed to the
 * server. Failures retry with backoff and when the browser comes back online; the draft is only
 * marked clean after a successful save, so text is never lost.
 */
export function useAutosave<T>({
  draftKey,
  value,
  save,
  delay = 700,
  saveInitial = false,
}: {
  draftKey: string;
  value: T;
  save: (v: T) => Promise<void>;
  delay?: number;
  saveInitial?: boolean;
}) {
  const [status, setStatus] = useState<SaveStatus>("idle");
  const latest = useRef(value);
  const version = useRef(0);
  const savedVersion = useRef(0);
  const inFlight = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retries = useRef(0);
  const first = useRef(true);
  const saveRef = useRef(save);
  const runRef = useRef<() => void>(() => {});
  useEffect(() => {
    saveRef.current = save;
  });

  const run = useCallback(async () => {
    if (inFlight.current) return;
    if (savedVersion.current === version.current) return;
    inFlight.current = true;
    const v = version.current;
    const snapshot = latest.current;
    setStatus("saving");
    try {
      await saveRef.current(snapshot);
      savedVersion.current = v;
      retries.current = 0;
      if (v === version.current) {
        writeDraft(draftKey, snapshot, false);
        setStatus("saved");
      }
    } catch {
      setStatus(typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "error");
      retries.current += 1;
      const wait = Math.min(30000, 1000 * 2 ** retries.current);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => runRef.current(), wait);
    } finally {
      inFlight.current = false;
      if (savedVersion.current !== version.current && retries.current === 0) {
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => runRef.current(), 50);
      }
    }
  }, [draftKey]);
  useEffect(() => {
    runRef.current = run;
  }, [run]);

  useEffect(() => {
    latest.current = value;
    if (first.current) {
      first.current = false;
      if (!saveInitial) return;
    }
    version.current += 1;
    writeDraft(draftKey, value, true);
    setStatus((s) => (s === "offline" ? s : "saving"));
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(run, delay);
  }, [value, draftKey, delay, run, saveInitial]);

  useEffect(() => {
    const online = () => {
      retries.current = 0;
      run();
    };
    const hide = () => document.visibilityState === "hidden" && run();
    window.addEventListener("online", online);
    document.addEventListener("visibilitychange", hide);
    return () => {
      window.removeEventListener("online", online);
      document.removeEventListener("visibilitychange", hide);
      if (timer.current) clearTimeout(timer.current);
      // best-effort flush on unmount; draft is already safe locally
      if (savedVersion.current !== version.current) void run();
    };
  }, [run]);

  return { status, flush: run };
}
