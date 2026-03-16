-- Migration: V4.0 Dynamic Broadside & Journalist Persona
-- Adds 'rank' and 'layout_weight' columns to daily_news

ALTER TABLE public.daily_news 
ADD COLUMN IF NOT EXISTS rank INTEGER,
ADD COLUMN IF NOT EXISTS layout_weight TEXT;

-- existing rows will have NULL for these, which is fine, but we can set a default for new rows if we wanted.
-- The cron job will explicitly provide these values.
