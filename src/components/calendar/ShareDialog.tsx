"use client";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import type { Share } from "@/lib/types";
import { Modal } from "../Modal";
import { useApp } from "../AppContext";
import { formatDateTime } from "@/lib/time";

const EXPIRY = [
  { v: "never", label: "Never expires" },
  { v: "1", label: "1 day" },
  { v: "7", label: "7 days" },
  { v: "30", label: "30 days" },
];

export function ShareDialog({ scope, itemId, day, onClose }: { scope: "item" | "day"; itemId?: string; day?: string; onClose: () => void }) {
  const { tz } = useApp();
  const [expiry, setExpiry] = useState("7");
  const [custom, setCustom] = useState("");
  const [shares, setShares] = useState<Share[]>([]);
  const [url, setUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    let q = supabase().from("shares").select("id,scope,item_id,day,tz,expires_at,revoked_at,created_at").eq("scope", scope).order("created_at", { ascending: false });
    q = scope === "item" ? q.eq("item_id", itemId!) : q.eq("day", day!);
    const { data, error } = await q;
    if (error) setError(error.message);
    else setShares(data as Share[]);
  }, [scope, itemId, day]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function create() {
    setBusy(true);
    setError(null);
    let expires: string | null = null;
    if (custom) expires = new Date(custom + "T23:59:59").toISOString();
    else if (expiry !== "never") expires = new Date(Date.now() + Number(expiry) * 86400_000).toISOString();
    const { data, error } = await supabase().rpc("create_share", {
      p_scope: scope,
      p_item: scope === "item" ? itemId : null,
      p_day: scope === "day" ? day : null,
      p_tz: tz,
      p_expires: expires,
    });
    setBusy(false);
    if (error) return setError(error.message);
    setUrl(`${window.location.origin}/s/${data}`);
    setCopied(false);
    void load();
  }

  async function revoke(id: string) {
    const { error } = await supabase().from("shares").update({ revoked_at: new Date().toISOString() }).eq("id", id);
    if (error) setError(error.message);
    else void load();
  }

  async function copy() {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setError("Couldn't copy automatically. Select the link and copy it.");
    }
  }

  return (
    <Modal title="Share" onClose={onClose} labelledBy="sh-h">
      <h2 id="sh-h" className="mb-1 text-lg font-extrabold">Share {scope === "day" ? `this day (${day})` : "this event"}</h2>
      <p className="mb-3 text-sm text-muted">Anyone with the link can view it, read-only, without logging in. They only see this {scope === "day" ? "day's non-private items" : "item"}.</p>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="sh-exp">Expires</label>
          <select id="sh-exp" className="input" value={expiry} onChange={(e) => { setExpiry(e.target.value); setCustom(""); }}>
            {EXPIRY.map((o) => <option key={o.v} value={o.v}>{o.label}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="sh-cust">…or pick a date</label>
          <input id="sh-cust" type="date" className="input" value={custom} min={new Date().toISOString().slice(0, 10)} onChange={(e) => setCustom(e.target.value)} />
        </div>
      </div>
      <button className="btn btn-primary mt-3" onClick={create} disabled={busy}>{busy ? "Creating…" : "Create link"}</button>

      {url && (
        <div className="mt-3 rounded-xl border border-ok p-3">
          <p className="mb-1 text-sm font-semibold">Your link (shown once, copy it now):</p>
          <input readOnly className="input" value={url} onFocus={(e) => e.currentTarget.select()} aria-label="Share link" />
          <button className="btn mt-2" onClick={copy}>{copied ? "Copied ✓" : "Copy link"}</button>
        </div>
      )}

      {error && <p role="alert" className="mt-3 text-sm font-semibold text-danger">{error}</p>}

      <h3 className="mb-1 mt-5 text-sm font-bold">Existing links</h3>
      {shares.length === 0 ? (
        <p className="text-sm text-muted">No links yet.</p>
      ) : (
        <ul className="space-y-2">
          {shares.map((s) => {
            const expired = s.expires_at && new Date(s.expires_at) < new Date();
            const status = s.revoked_at ? "Revoked" : expired ? "Expired" : "Active";
            return (
              <li key={s.id} className="flex items-center justify-between gap-2 rounded-xl border border-line p-2 text-sm">
                <span>
                  <strong className={status === "Active" ? "text-ok" : "text-muted"}>{status}</strong> · created {formatDateTime(s.created_at, tz)}
                  <br />
                  <span className="text-muted">{s.expires_at ? `expires ${formatDateTime(s.expires_at, tz)}` : "no expiry"}</span>
                </span>
                {status === "Active" && <button className="btn btn-danger !min-h-8" onClick={() => revoke(s.id)}>Revoke</button>}
              </li>
            );
          })}
        </ul>
      )}
      <div className="mt-4 text-right"><button className="btn" onClick={onClose}>Close</button></div>
    </Modal>
  );
}
