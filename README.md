# Dailygo

A colorful daily notes and planner app. Next.js (App Router) + TypeScript + Tailwind on Vercel, Supabase for auth, Postgres, storage and scheduled jobs.

**Features:** notes (autosave with offline draft, pin, search, tags, checklist, 10 colors), month/week/day calendar with drag to move, voice notes, camera photos, reminders (repeat, snooze, done), in-app bell + popup + missed reminders, web push, read-only share links with expiry and revoke.

Not included: Google Calendar sync (intentionally left out).

## Architecture (minimal backend)

Almost everything is the browser talking to Supabase with row-level security. The only server code on Vercel is `src/app/api/push/notify` (web push). Share links and reminder firing are Postgres functions (`create_share`, `get_shared`, `process_my_reminders`), and `pg_cron` fires reminders every minute.

## Setup

### 1. Supabase
1. Create a project at supabase.com.
2. SQL editor: run `supabase/migrations/0001_init.sql` (tables, RLS, private `attachments` bucket, functions).
3. Database > Extensions: enable **pg_cron**, then run `supabase/migrations/0002_cron.sql`.
4. Authentication > Providers > Email: for quick testing, turn off "Confirm email".
5. Authentication > URL Configuration: set Site URL to your Vercel URL (and add `http://localhost:3000`).
6. Project Settings > API: copy the URL and anon key.

### 2. Run locally
```bash
cp .env.example .env.local   # fill in the two Supabase values
npm install
npm run dev
```

### 3. Web push (optional, for reminders when the tab is closed)
1. `npx web-push generate-vapid-keys`; put them in `NEXT_PUBLIC_VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY`.
2. Set `SUPABASE_SERVICE_ROLE_KEY` and a random `PUSH_WEBHOOK_SECRET` (Vercel env only).
3. Supabase > Database > Webhooks > Create: table `notifications`, event `Insert`, type HTTP Request, `POST https://YOUR-APP.vercel.app/api/push/notify`, header `x-webhook-secret: <PUSH_WEBHOOK_SECRET>`.
4. In the app: Settings > Push notifications > Turn on. (iPhone: add to Home Screen first.)

### 4. Deploy to Vercel
```bash
npx vercel            # link the project
# add the env vars from .env.example in Vercel > Settings > Environment Variables
npx vercel --prod
```
Or import the GitHub repo at vercel.com/new.

## Notes and limits
- Drag and drop uses native HTML5 drag, which works with a mouse. On touch devices, tap an item and change its date/time.
- Moving one occurrence of a repeating item moves the whole series. Repeats are daily, weekly or monthly.
- Day share links list one-off items for that day (repeating items are not included).
- Share links store only a hash of the token; the full link is shown once when created.
