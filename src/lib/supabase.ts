import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://mock.supabase.co';
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'mock-anon-key';

export const supabase = createClient(supabaseUrl, supabaseKey);

// For admin/backend operations bypassing RLS
export const getSupabaseAdmin = () => {
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceRoleKey) {
      console.warn("SUPABASE_SERVICE_ROLE_KEY is missing. Falling back to anon key. Admin operations may fail.");
  }
  return createClient(supabaseUrl, serviceRoleKey || supabaseKey);
};
