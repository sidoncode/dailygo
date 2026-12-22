-- Run AFTER enabling the pg_cron extension (Dashboard > Database > Extensions > pg_cron).
-- Fires due reminders every minute for all users, even when nobody has the app open.
select cron.schedule('dailygo-reminders', '* * * * *', $$select public.process_all_reminders()$$);
