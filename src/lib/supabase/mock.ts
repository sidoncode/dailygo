/* eslint-disable @typescript-eslint/no-explicit-any */
// A tiny localStorage-backed stand-in for the Supabase client, covering only what Dailygo uses.
// Used when NEXT_PUBLIC_DEMO_MODE=true so the app runs with no backend and no login.
import { DEMO_USER } from "../demo";
import { addDays, browserTz, fromLocalInput, nextOccurrence, pad, todayKey, zonedToUtc, parseDayKey } from "../time";

type Row = Record<string, any>;
type Db = Record<string, Row[]>;
const DB_KEY = "dailygo:demo:db";
const FILE_PREFIX = "dailygo:demo:file:";

export function resetDemo() {
  try {
    const rm: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)!;
      if (k.startsWith("dailygo:")) rm.push(k);
    }
    rm.forEach((k) => localStorage.removeItem(k));
  } catch {}
}

function seed(): Db {
  const tz = browserTz();
  const now = new Date().toISOString();
  const today = todayKey(tz);
  const at = (day: string, h: number, m = 0) => {
    const { y, m: mo, d } = parseDayKey(day);
    return zonedToUtc(y, mo, d, h, m, tz);
  };
  const id = () => crypto.randomUUID();
  const base = { user_id: DEMO_USER.id, created_at: now, updated_at: now };
  const standup = id();
  const stretch = id();
  const groceries = id();
  const remindAt = new Date(Date.now() + 60_000).toISOString();
  return {
    profiles: [{ id: DEMO_USER.id, timezone: tz }],
    notes: [
      { ...base, id: id(), title: "Welcome to Dailygo 👋", body: "This is demo mode: everything is saved in this browser only.\n\nTry pinning notes, changing colors, adding a checklist, and dragging items around the calendar.", color: "sun", pinned: true, note_date: today, tags: ["welcome"], checklist: [] },
      { ...base, id: id(), title: "Weekend plan", body: "", color: "mint", pinned: false, note_date: today, tags: ["home"], checklist: [
        { id: id(), text: "Groceries", done: true }, { id: id(), text: "Call mum", done: false }, { id: id(), text: "Finish the book", done: false } ] },
      { ...base, id: id(), title: "Ideas", body: "A reminder app that is actually fun to use.", color: "lilac", pinned: false, note_date: addDays(today, 1), tags: ["ideas"], checklist: [] },
    ],
    calendar_items: [
      { ...base, id: standup, note_id: null, kind: "event", title: "Team standup", description: "Daily sync", starts_at: at(today, 10).toISOString(), ends_at: at(today, 10, 30).toISOString(), all_day: false, rrule: "FREQ=DAILY", is_private: false, done: false, deleted_at: null },
      { ...base, id: groceries, note_id: null, kind: "task", title: "Buy groceries", description: "", starts_at: at(addDays(today, 1), 17).toISOString(), ends_at: null, all_day: false, rrule: null, is_private: false, done: false, deleted_at: null },
      { ...base, id: stretch, note_id: null, kind: "task", title: "Stretch break (reminder fires in 1 minute)", description: "", starts_at: remindAt, ends_at: null, all_day: false, rrule: null, is_private: false, done: false, deleted_at: null },
      { ...base, id: id(), note_id: null, kind: "plan", title: "Plan the week", description: "", starts_at: at(addDays(today, 2), 0).toISOString(), ends_at: at(addDays(today, 3), 0).toISOString(), all_day: true, rrule: null, is_private: false, done: false, deleted_at: null },
    ],
    reminders: [{ id: id(), user_id: DEMO_USER.id, item_id: stretch, remind_at: remindAt, repeat: "none", next_fire_at: remindAt, notified_at: null, done_at: null, created_at: now }],
    attachments: [], notifications: [], push_subscriptions: [], shares: [],
  };
}

function load(): Db {
  try {
    const raw = localStorage.getItem(DB_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  const db = seed();
  save(db);
  return db;
}
function save(db: Db) {
  try {
    localStorage.setItem(DB_KEY, JSON.stringify(db));
  } catch {}
}

const DEFAULTS: Record<string, () => Row> = {
  notes: () => ({ title: "", body: "", color: "sun", pinned: false, tags: [], checklist: [] }),
  calendar_items: () => ({ note_id: null, kind: "event", title: "", description: "", ends_at: null, all_day: false, rrule: null, is_private: false, done: false, deleted_at: null }),
  reminders: () => ({ repeat: "none", next_fire_at: null, notified_at: null, done_at: null }),
  attachments: () => ({}),
  notifications: () => ({ body: "", read_at: null, reminder_id: null, item_id: null }),
};
function withDefaults(table: string, p: Row): Row {
  const now = new Date().toISOString();
  return { id: crypto.randomUUID(), user_id: DEMO_USER.id, created_at: now, updated_at: now, ...(DEFAULTS[table]?.() ?? {}), ...p };
}

// ---- PostgREST-style filter strings, e.g. and(a.is.null,b.lt.X),or(c.gt.Y,d.gte.Y) ----
type Pred = (r: Row) => boolean;
function splitTop(s: string): string[] {
  const out: string[] = [];
  let depth = 0, cur = "";
  for (const ch of s) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) { out.push(cur); cur = ""; } else cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}
function parseCond(t: string): Pred {
  if (t.startsWith("and(") && t.endsWith(")")) { const ps = splitTop(t.slice(4, -1)).map(parseCond); return (r) => ps.every((p) => p(r)); }
  if (t.startsWith("or(") && t.endsWith(")")) { const ps = splitTop(t.slice(3, -1)).map(parseCond); return (r) => ps.some((p) => p(r)); }
  const parts = t.split(".");
  const col = parts[0];
  if (parts[1] === "not" && parts[2] === "is") return (r) => r[col] != null;
  if (parts[1] === "is") return (r) => (parts[2] === "null" ? r[col] == null : String(r[col]) === parts[2]);
  const op = parts[1];
  const val = parts.slice(2).join(".");
  return (r) => {
    const v = r[col];
    if (v == null) return false;
    const s = String(v);
    return op === "lt" ? s < val : op === "lte" ? s <= val : op === "gt" ? s > val : op === "gte" ? s >= val : s === val;
  };
}

class Query implements PromiseLike<any> {
  private op: "select" | "insert" | "upsert" | "update" | "delete" = "select";
  private filters: Pred[] = [];
  private orders: { col: string; asc: boolean }[] = [];
  private lim: number | null = null;
  private payload: Row | Row[] = {};
  private returning = false;
  private shape: "many" | "single" | "maybe" = "many";
  private conflict = "id";
  constructor(private table: string) {}

  select(_cols?: string) { if (this.op !== "select") this.returning = true; return this; }
  insert(p: Row | Row[]) { this.op = "insert"; this.payload = p; return this; }
  upsert(p: Row | Row[], o?: { onConflict?: string }) { this.op = "upsert"; this.payload = p; if (o?.onConflict) this.conflict = o.onConflict; return this; }
  update(p: Row) { this.op = "update"; this.payload = p; return this; }
  delete() { this.op = "delete"; return this; }
  eq(c: string, v: any) { this.filters.push((r) => r[c] === v); return this; }
  neq(c: string, v: any) { this.filters.push((r) => r[c] !== v); return this; }
  is(c: string, v: any) { this.filters.push((r) => (v === null ? r[c] == null : r[c] === v)); return this; }
  not(c: string, op: string, v: any) { if (op === "is") this.filters.push((r) => (v === null ? r[c] != null : r[c] !== v)); return this; }
  in(c: string, vs: any[]) { this.filters.push((r) => vs.includes(r[c])); return this; }
  gte(c: string, v: any) { this.filters.push((r) => r[c] != null && String(r[c]) >= String(v)); return this; }
  lte(c: string, v: any) { this.filters.push((r) => r[c] != null && String(r[c]) <= String(v)); return this; }
  gt(c: string, v: any) { this.filters.push((r) => r[c] != null && String(r[c]) > String(v)); return this; }
  lt(c: string, v: any) { this.filters.push((r) => r[c] != null && String(r[c]) < String(v)); return this; }
  or(s: string) { const ps = splitTop(s).map(parseCond); this.filters.push((r) => ps.some((p) => p(r))); return this; }
  order(col: string, o?: { ascending?: boolean }) { this.orders.push({ col, asc: o?.ascending !== false }); return this; }
  limit(n: number) { this.lim = n; return this; }
  single() { this.shape = "single"; return this; }
  maybeSingle() { this.shape = "maybe"; return this; }

  then<R1 = any, R2 = never>(ok?: ((v: any) => R1 | PromiseLike<R1>) | null, bad?: ((e: any) => R2 | PromiseLike<R2>) | null) {
    return Promise.resolve().then(() => this.exec()).then(ok, bad);
  }

  private exec() {
    const db = load();
    const rows = (db[this.table] ??= []);
    const match: Pred = (r) => this.filters.every((f) => f(r));
    const list = Array.isArray(this.payload) ? this.payload : [this.payload];
    let out: Row[] = [];
    const now = new Date().toISOString();

    if (this.op === "select") out = rows.filter(match);
    else if (this.op === "insert") {
      for (const p of list) { const r = withDefaults(this.table, p); rows.push(r); out.push(r); }
    } else if (this.op === "upsert") {
      for (const p of list) {
        const ex = p[this.conflict] !== undefined ? rows.find((r) => r[this.conflict] === p[this.conflict]) : undefined;
        if (ex) { Object.assign(ex, p, { updated_at: now }); out.push(ex); }
        else { const r = withDefaults(this.table, p); rows.push(r); out.push(r); }
      }
    } else if (this.op === "update") {
      out = rows.filter(match);
      out.forEach((r) => Object.assign(r, this.payload, { updated_at: now }));
    } else {
      out = rows.filter(match);
      db[this.table] = rows.filter((r) => !out.includes(r));
      const ids = out.map((r) => r.id);
      if (this.table === "notes") {
        const gone = (db.attachments ?? []).filter((a) => ids.includes(a.note_id));
        gone.forEach((a) => { try { localStorage.removeItem(FILE_PREFIX + a.storage_path); } catch {} });
        db.attachments = (db.attachments ?? []).filter((a) => !ids.includes(a.note_id));
      }
      if (this.table === "calendar_items") {
        db.reminders = (db.reminders ?? []).filter((r) => !ids.includes(r.item_id));
        db.shares = (db.shares ?? []).filter((s) => !ids.includes(s.item_id));
      }
    }
    save(db);

    out = out.map((r) => JSON.parse(JSON.stringify(r)));
    for (const o of [...this.orders].reverse()) {
      out.sort((a, b) => {
        const x = a[o.col], y = b[o.col];
        const c = x === y ? 0 : x == null ? -1 : y == null ? 1 : x < y ? -1 : 1;
        return o.asc ? c : -c;
      });
    }
    if (this.lim != null) out = out.slice(0, this.lim);
    if (this.op !== "select" && !this.returning) return { data: null, error: null };
    if (this.shape === "many") return { data: out, error: null };
    if (this.shape === "maybe") return { data: out[0] ?? null, error: null };
    return out[0] ? { data: out[0], error: null } : { data: null, error: { message: "No rows found" } };
  }
}

/** Mirror of the SQL function public._fire_reminders for the demo user. */
function fireReminders(): number {
  const db = load();
  const tz = db.profiles?.[0]?.timezone ?? browserTz();
  const now = new Date();
  let n = 0;
  for (const r of db.reminders ?? []) {
    const item = (db.calendar_items ?? []).find((i) => i.id === r.item_id);
    if (!r.next_fire_at || !item || item.deleted_at) continue;
    if (new Date(r.next_fire_at) > now) continue;
    if (r.notified_at && r.notified_at >= r.next_fire_at) continue;
    (db.notifications ??= []).push(withDefaults("notifications", { title: item.title, body: "Reminder", reminder_id: r.id, item_id: item.id }));
    r.notified_at = now.toISOString();
    if (r.repeat !== "none") r.next_fire_at = nextOccurrence(new Date(r.remind_at), r.repeat, now, tz)?.toISOString() ?? null;
    n++;
  }
  save(db);
  return n;
}

function blobToDataUrl(b: Blob): Promise<string> {
  return new Promise((res, rej) => {
    const f = new FileReader();
    f.onload = () => res(String(f.result));
    f.onerror = () => rej(f.error);
    f.readAsDataURL(b);
  });
}

export const demoClient: any = {
  from: (t: string) => new Query(t),
  rpc: async (fn: string) => {
    if (fn === "process_my_reminders") return { data: fireReminders(), error: null };
    return { data: null, error: { message: "Share links need a real Supabase backend and aren't available in demo mode." } };
  },
  auth: {
    getUser: async () => ({ data: { user: DEMO_USER }, error: null }),
    signOut: async () => ({ error: null }),
    signInWithPassword: async () => ({ error: null }),
    signUp: async () => ({ data: { session: {} }, error: null }),
  },
  storage: {
    from: () => ({
      upload: async (path: string, blob: Blob) => {
        try {
          localStorage.setItem(FILE_PREFIX + path, await blobToDataUrl(blob));
          return { data: { path }, error: null };
        } catch {
          return { data: null, error: { message: "Demo storage is full. Delete some attachments and try again." } };
        }
      },
      createSignedUrl: async (path: string) => {
        const u = localStorage.getItem(FILE_PREFIX + path);
        return u ? { data: { signedUrl: u }, error: null } : { data: null, error: { message: "File not found" } };
      },
      remove: async (paths: string[]) => {
        paths.forEach((p) => localStorage.removeItem(FILE_PREFIX + p));
        return { data: null, error: null };
      },
    }),
  },
};

// keep unused-import linters quiet for helpers referenced only in some builds
void fromLocalInput; void pad;
