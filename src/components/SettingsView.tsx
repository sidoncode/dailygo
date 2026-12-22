"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase/client";
import type { Share } from "@/lib/types";
import { useApp } from "./AppContext";
import { currentPushSubscription, disablePush, enablePush, pushSupported } from "@/lib/push-client";
import { formatDateTime } from "@/lib/time";
import { isDemo } from "@/lib/demo";
import { resetDemo } from "@/lib/supabase/mock";

export function SettingsView() {
  const { email, userId, tz, setTz } = useApp();
  const router = useRouter();
  const [zones, setZones] = useState<string[]>([]);
  const [pushOn, setPushOn] = useState(false);
  const [pushMsg, setPushMsg] = useState<string | null>(null);
  const [shares, setShares] = useState<Share[]>([]);
  const [err, setErr] = useState<string | null>(null);

  const loadShares = useCallback(async () => {
    const { data, error } = await supabase().from("shares").select("id,scope,item_id,day,tz,expires_at,revoked_at,created_at").order("created_at", { ascending: false }).limit(50);
    if (error) setErr(error.message);
    else setShares(data as Share[]);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setZones(typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : ["UTC", tz]);
    currentPushSubscription().then((s) => setPushOn(!!s));
    void loadShares();
  }, [loadShares, tz]);

  async function togglePush() {
    setPushMsg(null);
    try {
      if (pushOn) {
        await disablePush();
        setPushOn(false);
      } else {
        await enablePush(userId);
        setPushOn(true);
      }
    } catch (e) {
      setPushMsg((e as Error).message);
    }
  }

  async function revoke(id: string) {
    const { error } = await supabase().from("shares").update({ revoked_at: new Date().toISOString() }).eq("id", id);
    if (error) setErr(error.message);
    else void loadShares();
  }

  async function signOut() {
    await supabase().auth.signOut();
    router.replace("/login");
    router.refresh();
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="text-2xl font-extrabold">Settings</h1>

      <section className="rounded-2xl border border-line bg-card p-4">
        <h2 className="mb-2 font-bold">Account</h2>
        {isDemo ? (
          <>
            <p className="mb-3 text-sm text-muted">Demo mode: no account needed. Data stays in this browser.</p>
            <button className="btn btn-danger" onClick={() => { resetDemo(); window.location.href = "/notes"; }}>Reset demo data</button>
          </>
        ) : (
          <>
            <p className="mb-3 text-sm text-muted">Signed in as {email}</p>
            <button className="btn" onClick={signOut}>Sign out</button>
          </>
        )}
      </section>

      <section className="rounded-2xl border border-line bg-card p-4">
        <h2 className="mb-1 font-bold">Time zone</h2>
        <p className="mb-2 text-sm text-muted">Times are stored in UTC and shown in this zone.</p>
        <label className="sr-only" htmlFor="tz">Time zone</label>
        <select id="tz" className="input" value={tz} onChange={(e) => setTz(e.target.value)}>
          {(zones.includes(tz) ? zones : [tz, ...zones]).map((z) => <option key={z}>{z}</option>)}
        </select>
      </section>

      <section className="rounded-2xl border border-line bg-card p-4">
        <h2 className="mb-1 font-bold">Push notifications</h2>
        <p className="mb-3 text-sm text-muted">Get reminders even when Dailygo is closed.</p>
        {pushSupported() ? (
          <button className="btn" onClick={togglePush}>{pushOn ? "Turn off on this device" : "Turn on for this device"}</button>
        ) : (
          <p className="text-sm text-muted">This browser doesn&apos;t support push (on iPhone, add Dailygo to your Home Screen first).</p>
        )}
        {pushMsg && <p role="alert" className="mt-2 text-sm text-danger">{pushMsg}</p>}
      </section>

      <section className="rounded-2xl border border-line bg-card p-4">
        <h2 className="mb-2 font-bold">Share links</h2>
        {err && <p role="alert" className="mb-2 text-sm text-danger">{err}</p>}
        {shares.length === 0 ? (
          <p className="text-sm text-muted">You haven&apos;t shared anything. Open an event or a day in the calendar and choose Share.</p>
        ) : (
          <ul className="space-y-2">
            {shares.map((s) => {
              const expired = s.expires_at && new Date(s.expires_at) < new Date();
              const status = s.revoked_at ? "Revoked" : expired ? "Expired" : "Active";
              return (
                <li key={s.id} className="flex items-center justify-between gap-2 rounded-xl border border-line p-2 text-sm">
                  <span>
                    <strong>{s.scope === "day" ? `Day ${s.day}` : "Single event"}</strong> · {status}
                    <br />
                    <span className="text-muted">created {formatDateTime(s.created_at, tz)}{s.expires_at ? ` · expires ${formatDateTime(s.expires_at, tz)}` : ""}</span>
                  </span>
                  {status === "Active" && <button className="btn btn-danger !min-h-8" onClick={() => revoke(s.id)}>Revoke</button>}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
