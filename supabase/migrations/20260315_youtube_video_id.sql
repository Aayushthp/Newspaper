-- Migration: Add YouTube Video ID column
-- Allows linking a YouTube video to each article for the cinematic article page

ALTER TABLE public.daily_news
ADD COLUMN IF NOT EXISTS youtube_video_id TEXT;
