-- Truth Engine schema additions
ALTER TABLE public.daily_news
  ADD COLUMN IF NOT EXISTS word_count INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS source_count INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS bias_analysis_json JSONB DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS core_truths_json JSONB DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS gdelt_themes TEXT[] DEFAULT '{}';

CREATE INDEX IF NOT EXISTS idx_daily_news_word_count ON public.daily_news(word_count DESC);
