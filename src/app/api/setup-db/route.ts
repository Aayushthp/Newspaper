import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';
import fs from 'fs';
import path from 'path';

export async function GET() {
  const supabase = getSupabaseAdmin();
  
  try {
    // A quick hack for demonstration since Supabase JS doesn't have a direct raw SQL executor 
    // for security reasons without an RPC function predefined.
    // However, if the table doesn't exist, we can just try to create it via REST if permissions allow,
    // or let the user know they MUST run it in the dashboard.
    
    // Instead of doing raw SQL which fails without RPC, let's just test if the table exists by inserting.
    const { error: testError } = await supabase
      .from('daily_news')
      .select('id')
      .limit(1);

    if (testError && testError.code === '42P01') {
       return NextResponse.json({ 
         error: "Table 'daily_news' does not exist.",
         actionRequired: "Because you are using a remote Supabase instance, you MUST manually copy the SQL from /supabase/migrations/20260314_init.sql and paste it into the Supabase SQL Editor in your browser.",
         sqlToRun: `
            CREATE TABLE IF NOT EXISTS public.daily_news (
                id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
                title TEXT NOT NULL,
                content TEXT NOT NULL,
                original_sources JSONB,
                image_url TEXT,
                audio_url TEXT,
                created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
            );
            ALTER TABLE public.daily_news ENABLE ROW LEVEL SECURITY;
            CREATE POLICY "Allow public read access to daily_news" ON public.daily_news FOR SELECT USING (true);
            CREATE POLICY "Allow service role insert to daily_news" ON public.daily_news FOR INSERT WITH CHECK (true);
         `
       }, { status: 400 });
    }

    return NextResponse.json({ message: "Database seems to be set up correctly!" });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
