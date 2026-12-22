"use client";
import { createContext, useContext } from "react";

export type AppCtx = {
  userId: string;
  email: string;
  tz: string;
  setTz: (tz: string) => void;
};

export const AppContext = createContext<AppCtx | null>(null);

export function useApp() {
  const c = useContext(AppContext);
  if (!c) throw new Error("useApp outside AppContext");
  return c;
}
