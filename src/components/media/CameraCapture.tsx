"use client";
import { useEffect, useRef, useState } from "react";
import { Modal } from "../Modal";

export function CameraCapture({ onPhoto, onClose }: { onPhoto: (b: Blob, mime: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        return setError("Camera isn't available in this browser.");
      }
      try {
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
        if (!live) return s.getTracks().forEach((t) => t.stop());
        stream.current = s;
        if (video.current) {
          video.current.srcObject = s;
          await video.current.play().catch(() => {});
        }
        setReady(true);
      } catch (e) {
        setError(
          (e as Error).name === "NotAllowedError"
            ? "Camera access was denied."
            : "No camera could be started.",
        );
      }
    })();
    return () => {
      live = false;
      stream.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  function snap() {
    const v = video.current;
    if (!v) return;
    const c = document.createElement("canvas");
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    c.getContext("2d")?.drawImage(v, 0, 0);
    c.toBlob((b) => b && onPhoto(b, "image/jpeg"), "image/jpeg", 0.88);
  }

  return (
    <Modal title="Take a photo" onClose={onClose}>
      <h2 className="mb-3 text-lg font-bold">Take a photo</h2>
      {error ? (
        <div role="alert" className="rounded-xl border border-line p-3">
          <p className="mb-2 font-semibold">{error}</p>
          <p className="mb-3 text-sm text-muted">You can choose or take a photo with your device instead.</p>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only"
            aria-label="Choose a photo"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onPhoto(f, f.type || "image/jpeg");
            }}
          />
          <button className="btn btn-primary" onClick={() => fileRef.current?.click()}>Choose photo</button>
        </div>
      ) : (
        <video ref={video} playsInline muted className="aspect-[4/3] w-full rounded-xl bg-black object-cover" aria-label="Camera preview" />
      )}
      <div className="mt-3 flex justify-end gap-2">
        <button className="btn" onClick={onClose}>Cancel</button>
        {!error && (
          <button className="btn btn-primary" disabled={!ready} onClick={snap}>
            Capture
          </button>
        )}
      </div>
    </Modal>
  );
}
