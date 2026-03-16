import ArticleGrid from "@/components/ArticleGrid";
import { getSupabaseAdmin } from "@/lib/supabase";

export const dynamic = 'force-dynamic';

export default async function Home() {
  const supabase = getSupabaseAdmin();
  const { data: articles } = await supabase
    .from('daily_news')
    .select('*')
    .order('significance_score', { ascending: false })
    .limit(30);

  let allArticles: any[] = articles || [];

  // Local JSON cache fallback
  if (allArticles.length === 0) {
    try {
      const fs = require('fs');
      const path = require('path');
      const cachePath = path.join(process.cwd(), 'latest_news.json');
      if (fs.existsSync(cachePath)) {
        allArticles = JSON.parse(fs.readFileSync(cachePath, 'utf8'));
        allArticles.sort((a: any, b: any) => (b.significance_score || 50) - (a.significance_score || 50));
      }
    } catch { /* silence */ }
  }

  return (
    <div className="max-w-7xl mx-auto px-6">
      <ArticleGrid articles={allArticles} />
    </div>
  );
}
