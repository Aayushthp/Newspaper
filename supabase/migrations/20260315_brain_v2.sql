-- Migration: Brain v2 — Extended schema for 30-article, 6-category daily curation
-- Safe to re-run (all ADD COLUMN IF NOT EXISTS)

ALTER TABLE public.daily_news
  ADD COLUMN IF NOT EXISTS category TEXT DEFAULT 'general',
  ADD COLUMN IF NOT EXISTS significance_score INTEGER DEFAULT 50,
  ADD COLUMN IF NOT EXISTS sources_json JSONB DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS rank INTEGER,
  ADD COLUMN IF NOT EXISTS layout_weight TEXT DEFAULT 'Small';

-- Index for fast category filtering
CREATE INDEX IF NOT EXISTS idx_daily_news_category ON public.daily_news(category);
CREATE INDEX IF NOT EXISTS idx_daily_news_significance ON public.daily_news(significance_score DESC);
CREATE INDEX IF NOT EXISTS idx_daily_news_rank ON public.daily_news(rank ASC);

-- Add category check constraint (soft — won't break inserts, just documents expectation)
COMMENT ON COLUMN public.daily_news.category IS
  'One of: significance, war, geopolitics, tech, sports, general';
COMMENT ON COLUMN public.daily_news.significance_score IS
  '1–100: global importance score assigned by AI. Higher = more significant.';
COMMENT ON COLUMN public.daily_news.sources_json IS
  'Array of {title, url, source_name} objects — the 3-5 raw sources used for triangulation.';
