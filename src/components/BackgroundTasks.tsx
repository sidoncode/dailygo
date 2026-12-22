"use client";
import { useEffect } from "react";

/** Registers the service worker so push notifications work when the tab is closed. */
export function BackgroundTasks() {
  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);
  return null;
}
