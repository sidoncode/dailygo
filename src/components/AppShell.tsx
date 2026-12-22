"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { AppContext } from "./AppContext";
import { Icon, type IconName } from "./Icon";
import { Logo } from "./Logo";
import { NotificationCenter } from "./NotificationCenter";
import { BackgroundTasks } from "./BackgroundTasks";
import { supabase } from "@/lib/supabase/client";
import { browserTz, safeTz } from "@/lib/time";
import { isDemo } from "@/lib/demo";
import { resetDemo } from "@/lib/supabase/mock";

const NAV: { href: string; label: string; icon: IconName }[] = [
  { href: "/notes", label: "Notes", icon: "note" },
  { href: "/calendar", label: "Calendar", icon: "calendar" },
  { href: "/settings", label: "Settings", icon: "settings" },
];

export function AppShell({ userId, email, children }: { userId: string; email: string; children: React.ReactNode }) {
  const path = usePathname();
  const [tz, setTzState] = useState(() => (typeof window === "undefined" ? "UTC" : browserTz()));

  useEffect(() => {
    (async () => {
      const sb = supabase();
      const { data } = await sb.from("profiles").select("timezone").eq("id", userId).maybeSingle();
      if (data?.timezone && data.timezone !== "UTC") setTzState(safeTz(data.timezone));
      else {
        const b = browserTz();
        setTzState(b);
        if (b !== "UTC") await sb.from("profiles").upsert({ id: userId, timezone: b });
      }
    })();
  }, [userId]);

  const ctx = useMemo(
    () => ({
      userId,
      email,
      tz,
      setTz: (v: string) => {
        const t = safeTz(v);
        setTzState(t);
        void supabase().from("profiles").upsert({ id: userId, timezone: t });
      },
    }),
    [userId, email, tz],
  );

  return (
    <AppContext.Provider value={ctx}>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-card focus:p-2">
        Skip to content
      </a>
      {isDemo && (
        <div className="bg-brand px-4 py-1.5 text-center text-xs font-semibold text-brand-fg">
          Demo mode: your data is saved in this browser only.{" "}
          <button
            className="underline"
            onClick={() => {
              resetDemo();
              window.location.href = "/notes";
            }}
          >
            Reset demo data
          </button>
        </div>
      )}
      <header className="sticky top-0 z-30 border-b border-line bg-bg/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4">
          <Link href="/notes" aria-label="Dailygo home">
            <Logo size={32} />
          </Link>
          <nav aria-label="Main" className="ml-4 hidden gap-1 sm:flex">
            {NAV.map((n) => (
              <Link
                key={n.href}
                href={n.href}
                aria-current={path.startsWith(n.href) ? "page" : undefined}
                className={`flex items-center gap-2 rounded-full px-4 py-2 text-sm font-bold ${path.startsWith(n.href) ? "bg-brand text-brand-fg" : "text-muted hover:bg-tint hover:text-fg"}`}
              >
                <Icon name={n.icon} size={18} />
                {n.label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto">
            <NotificationCenter />
          </div>
        </div>
      </header>
      <main id="main" className="mx-auto max-w-6xl px-4 pb-28 pt-4 sm:pb-10">
        {children}
      </main>
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-3 border-t border-line bg-card pb-[env(safe-area-inset-bottom)] sm:hidden">
        {NAV.map((n) => (
          <Link
            key={n.href}
            href={n.href}
            aria-current={path.startsWith(n.href) ? "page" : undefined}
            className={`flex flex-col items-center gap-0.5 py-2 text-xs font-bold ${path.startsWith(n.href) ? "text-brand" : "text-muted"}`}
          >
            <span className={`grid h-8 w-16 place-items-center rounded-full ${path.startsWith(n.href) ? "bg-tint" : ""}`}>
              <Icon name={n.icon} size={22} />
            </span>
            {n.label}
          </Link>
        ))}
      </nav>
      <BackgroundTasks />
    </AppContext.Provider>
  );
}
