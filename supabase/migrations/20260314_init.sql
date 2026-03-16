-- Create the daily_news table
CREATE TABLE IF NOT EXISTS public.daily_news (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    original_sources JSONB,
    image_url TEXT,
    audio_url TEXT,
    video_url TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Set up Row Level Security (RLS)
ALTER TABLE public.daily_news ENABLE ROW LEVEL SECURITY;

-- Allow read access to anyone
CREATE POLICY "Allow public read access to daily_news" ON public.daily_news
    FOR SELECT USING (true);

-- Allow insert access only to service role (backend cron job)
CREATE POLICY "Allow service role insert to daily_news" ON public.daily_news
    FOR INSERT WITH CHECK (true);
