# Dailygo

A colorful daily notes and planner app. Next.js (App Router) + TypeScript + Tailwind on Vercel, Supabase for auth, Postgres and private file storage.

Features: notes (pin, search, tags, checklists, 10 colors, autosave with offline draft), month/week/day calendar with drag-to-move, voice notes (Safari-safe), camera photos with upload fallback, reminders (repeat, snooze, done), in-app notifications + browser push, read-only share links (random tokens, expiry, revoke).

Google Calendar sync is intentionally not included.

## Architecture (deliberately minimal backend)

Almost everything runs in Supabase, protected by row-level security:

| Concern | Where |
|---|---|
| Auth, data, files | Supabase (RLS on every table, private `attachments` bucket) |
| Share links | Postgres functions `create_share()` / `get_shared()` (only a SHA-256 hash of the token is stored) |
| Reminders | Postgres function + `pg_cron` every minute |
| Web push | One Vercel route: `/api/push/notify` (called by a Supabase Database Webhook) |

## Demo mode (no backend, no login)

Set `NEXT_PUBLIC_DEMO_MODE=true` and the app skips login and stores everything in the browser's localStorage, with sample data. Share links are disabled in demo mode. Use it for a quick look or a UI demo; remove the flag and add Supabase keys for the real app.

## 1. Supabase setup

1. Create a project at supabase.com.
2. SQL Editor: run `supabase/migrations/0001_init.sql`.
3. Database > Extensions: enable **pg_cron**, then run `supabase/migrations/0002_cron.sql`.
4. Authentication > Providers > Email: for quick testing turn off "Confirm email".
5. Authentication > URL Configuration: set Site URL to your Vercel URL.
6. Project Settings > API: copy the project URL, anon key and service_role key.

## 2. Local run

```bash
cp .env.example .env.local   # fill in Supabase URL + anon key
npm install
npm run dev
```

## 3. Push notifications (optional)

1. `npx web-push generate-vapid-keys` and set `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`.
2. Set `SUPABASE_SERVICE_ROLE_KEY` and a random `PUSH_WEBHOOK_SECRET`.
3. Supabase > Database > Webhooks > Create: table `notifications`, event `INSERT`, type HTTP Request, `POST https://YOUR-APP.vercel.app/api/push/notify`, header `x-webhook-secret: <PUSH_WEBHOOK_SECRET>`.
4. In the app: Settings > Push notifications > Turn on. On iPhone, add the site to the Home Screen first.

## 4. Deploy to Vercel

```bash
npx vercel          # link and create the project
npx vercel env add NEXT_PUBLIC_SUPABASE_URL production   # repeat for each variable in .env.example
npx vercel --prod
```

or import the GitHub repo at vercel.com/new and add the environment variables there.

## Notes and limits

- Times are stored as UTC (`timestamptz`) and displayed in the time zone chosen in Settings (defaults to the browser's).
- Drag and drop uses native HTML5 drag, which works with a mouse. On touch devices, tap an item and edit its date/time.
- Moving one occurrence of a repeating item moves the whole series. Day share links list non-repeating items only.
- Reminder delivery: `pg_cron` fires due reminders every minute; open tabs also check every 30 s and on focus.
