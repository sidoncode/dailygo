import type { Metadata } from "next";
import { createClient } from "@supabase/supabase-js";
import { LogoMark } from "@/components/Logo";
import { formatDayLabel, formatTime, formatDateTime } from "@/lib/time";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Shared on Dailygo",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

type Shared = {
  scope: "item" | "day";
  day: string | null;
  tz: string;
  items: { kind: string; title: string; description: string; starts_at: string; ends_at: string | null; all_day: boolean; rrule: string | null }[];
};

async function fetchShared(token: string): Promise<Shared | null> {
  // The anon key can only call get_shared(), which returns just the shared item(s).
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false },
  });
  const { data, error } = await sb.rpc("get_shared", { p_token: token });
  if (error) return null;
  return data as Shared | null;
}

export default async function SharedPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const data = process.env.NEXT_PUBLIC_SUPABASE_URL ? await fetchShared(token) : null;

  if (!data) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-5 text-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/illustrations/link-unavailable.svg" alt="" className="w-56" />
        <h1 className="mt-3 text-2xl font-black">This link isn&apos;t available</h1>
        <p className="mt-1 text-muted">It may have expired or been revoked by its owner.</p>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-xl px-4 py-10">
      <p className="mb-2 flex items-center gap-2 text-sm font-extrabold text-brand"><LogoMark size={26} /> Dailygo · shared with you (read-only)</p>
      <h1 className="mb-5 text-3xl font-black tracking-tight">{data.scope === "day" && data.day ? formatDayLabel(data.day) : data.items[0]?.title || "Shared item"}</h1>
      {data.items.length === 0 ? (
        <p className="text-muted">Nothing scheduled.</p>
      ) : (
        <ul className="space-y-3">
          {data.items.map((it, i) => (
            <li key={i} className="rounded-[20px] border border-line bg-card p-5">
              <p className="text-xs font-bold uppercase text-muted">{it.kind}</p>
              <h2 className="text-lg font-bold">{it.title || "Untitled"}</h2>
              <p className="text-sm text-muted">
                {it.all_day
                  ? "All day"
                  : data.scope === "day"
                    ? `${formatTime(it.starts_at, data.tz)}${it.ends_at ? ` – ${formatTime(it.ends_at, data.tz)}` : ""}`
                    : `${formatDateTime(it.starts_at, data.tz)}${it.ends_at ? ` – ${formatTime(it.ends_at, data.tz)}` : ""}`}
                {it.rrule ? " · repeats" : ""}
              </p>
              {it.description && <p className="mt-2 whitespace-pre-wrap">{it.description}</p>}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-6 text-xs text-muted">Times shown in {data.tz}.</p>
    </main>
  );
}
