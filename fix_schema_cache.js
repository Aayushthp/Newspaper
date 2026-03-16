const { createClient } = require('@supabase/supabase-js');
require('dotenv').config({ path: '.env.local' });

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

const supabase = createClient(supabaseUrl, supabaseKey);

async function run() {
  // If we can't notify pgrst to reload its schema cache via SQL because we don't have direct connection,
  // we can sometimes force it by just making an RPC call or by sending a specific payload.
  // The most common way when stuck remotely is calling a built-in function or waiting.
  // Let's just try inserting again to see if it resolved itself over time.
  const { data, error } = await supabase.from('daily_news').select('id').limit(1);
  console.log("Test Query Result:", error || "Success");
}
run();
