import type { SaveStatus } from "@/hooks/useAutosave";

export function StatusLabel({ status }: { status: SaveStatus }) {
  const text =
    status === "saving"
      ? "Saving…"
      : status === "saved"
        ? "Saved"
        : status === "offline"
          ? "Offline: saved on this device, will retry"
          : status === "error"
            ? "Couldn't save, retrying…"
            : "";
  const bad = status === "error" || status === "offline";
  return (
    <span role="status" aria-live="polite" className={`text-xs ${bad ? "text-danger" : "text-muted"}`}>
      {text}
    </span>
  );
}
