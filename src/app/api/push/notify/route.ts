import { timingSafeEqual } from "node:crypto";
import * as webpush from "web-push";
import { NextResponse } from "next/server";
import { adminSupabase } from "@/lib/supabase/admin";

export const runtime = "nodejs";

// Called by a Supabase Database Webhook on INSERT into public.notifications.
export async function POST(req: Request) {
  const secret = process.env.PUSH_WEBHOOK_SECRET ?? "";
  const got = req.headers.get("x-webhook-secret") ?? "";
  const a = Buffer.from(secret);
  const b = Buffer.from(got);
  if (!secret || a.length !== b.length || !timingSafeEqual(a, b)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  if (!process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY) {
    return NextResponse.json({ error: "VAPID keys not configured" }, { status: 500 });
  }
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT || "mailto:admin@example.com",
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY,
    process.env.VAPID_PRIVATE_KEY,
  );

  const payload = await req.json().catch(() => null);
  const rec = payload?.record;
  if (payload?.type !== "INSERT" || !rec?.user_id) return NextResponse.json({ ok: true, skipped: true });

  const admin = adminSupabase();
  const { data: subs } = await admin.from("push_subscriptions").select("*").eq("user_id", rec.user_id);
  const body = JSON.stringify({ title: rec.title, body: rec.body, tag: rec.id, url: "/calendar" });
  let sent = 0;
  await Promise.all(
    (subs ?? []).map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body);
        sent++;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) await admin.from("push_subscriptions").delete().eq("id", s.id);
      }
    }),
  );
  return NextResponse.json({ ok: true, sent });
}
