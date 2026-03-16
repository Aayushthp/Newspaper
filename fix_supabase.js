const { createClient } = require('@supabase/supabase-js');
require('dotenv').config({ path: '.env.local' });

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabase = createClient(supabaseUrl, supabaseKey);

async function run() {
  // A desperate attempt to force schema cache reload by altering the table structure.
  console.log("Adding a new dummy column to force schema reload.");
  const { error } = await supabase.rpc('execute_sql', {
      sql: 'ALTER TABLE daily_news ADD COLUMN dummy_col text;'
  });
  console.log('RPC Attempt:', error || 'Success');
}
run();
