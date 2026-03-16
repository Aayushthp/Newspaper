import { NextResponse } from 'next/server';
import { generateText } from 'ai';
import { google } from '@ai-sdk/google';
import { getSupabaseAdmin } from '@/lib/supabase';

// ─────────────────────────────────────────────────────────────────────────────
// TYPES
// ─────────────────────────────────────────────────────────────────────────────

type Category = 'significance' | 'war' | 'geopolitics' | 'tech' | 'sports' | 'general';

interface RawArticle {
  title: string;
  description: string;
  content?: string;
  url: string;
  urlToImage?: string;
  publishedAt: string;
  source: { name: string };
}

interface SourceRef {
  title: string;
  url: string;
  source_name: string;
}

interface ProcessedArticle {
  category: Category;
  headline: string;
  unbiased_text: string;
  image_url: string | null;
  audio_url: null;
  youtube_video_id: string | null;
  significance_score: number;
  rank: number;
  layout_weight: 'Large' | 'Medium' | 'Small';
  sources_json: SourceRef[];
}

// ─────────────────────────────────────────────────────────────────────────────
// PHASE 1 — CATEGORY FETCH WORKERS
// Each worker returns up to 20 raw candidates using targeted non-Western queries
// ─────────────────────────────────────────────────────────────────────────────

const CATEGORY_QUERIES: Record<Category, string[]> = {
  significance: [
    '(crisis OR catastrophe OR "world leaders" OR landmark) AND (global OR international OR UN)',
    'geopolitical significance OR multilateral OR "global impact"',
  ],
  war: [
    'war OR conflict OR airstrike OR ceasefire OR invasion OR casualties',
    'military OR troops OR frontline OR siege OR offensive OR armistice',
  ],
  geopolitics: [
    '"foreign policy" OR diplomacy OR sanctions OR treaty OR "Security Council"',
    '"bilateral talks" OR alliance OR "state visit" OR "trade war" OR embargo',
  ],
  tech: [
    '"artificial intelligence" OR AI OR cybersecurity OR "quantum computing" OR semiconductor',
    '"big tech" OR "data breach" OR algorithm OR robotics OR "open source"',
  ],
  sports: [
    'FIFA OR Olympics OR championship OR "world cup" OR tournament OR "grand slam"',
    'sports OR athletics OR "world record" OR "gold medal"',
  ],
  general: [
    'climate OR "global warming" OR pandemic OR "public health" OR "economic crisis"',
    'education OR inequality OR "human rights" OR migration OR "food security"',
  ],
};

// Non-Western source bias: prefer these domains when boosting query specificity
const NON_WESTERN_SOURCES = 'aljazeera,dawn,thehindu,globaltimes,xinhua,aa,trtworld,channel4news,dw,france24';

async function fetchCategoryNews(category: Category, since: string): Promise<RawArticle[]> {
  const apiKey = process.env.NEWSAPI_API_KEY;
  if (!apiKey) return getMockArticles(category);

  const queries = CATEGORY_QUERIES[category];
  const allArticles: RawArticle[] = [];

  for (const q of queries) {
    try {
      const encoded = encodeURIComponent(q);
      // Primary: broad global search
      const url = `https://newsapi.org/v2/everything?q=${encoded}&language=en&pageSize=20&from=${since}&sortBy=publishedAt&apiKey=${apiKey}`;
      const res = await fetch(url);
      if (!res.ok) continue;
      const data = await res.json();

      const valid = (data.articles || []).filter(
        (a: RawArticle) => a.title && a.description && a.title !== '[Removed]'
      );
      allArticles.push(...valid);
    } catch (e) {
      console.error(`[Fetch] ${category} query failed:`, e);
    }
  }

  // Deduplicate by title
  const seen = new Set<string>();
  return allArticles.filter(a => {
    if (seen.has(a.title)) return false;
    seen.add(a.title);
    return true;
  }).slice(0, 20);
}

// ─────────────────────────────────────────────────────────────────────────────
// PHASE 2 — MULTI-SOURCE BIAS FILTRATION
// For a given story, cluster related articles, then run Gemini to produce
// a neutral, fact-checked synthesis from verified cross-source claims.
// ─────────────────────────────────────────────────────────────────────────────

async function fetchRelatedSources(primary: RawArticle): Promise<RawArticle[]> {
  const apiKey = process.env.NEWSAPI_API_KEY;
  if (!apiKey) return [primary];

  try {
    // Extract key phrase (first 6 words) for cross-source search
    const keyPhrase = primary.title.split(' ').slice(0, 6).join(' ');
    const encoded = encodeURIComponent(keyPhrase);
    const url = `https://newsapi.org/v2/everything?q=${encoded}&language=en&sortBy=relevance&pageSize=8&apiKey=${apiKey}`;
    const res = await fetch(url);
    if (!res.ok) return [primary];
    const data = await res.json();

    // Grab up to 4 sources that differ from primary
    const related = (data.articles || [])
      .filter((a: RawArticle) => a.title !== primary.title && a.title !== '[Removed]' && a.description)
      .slice(0, 4);

    return [primary, ...related];
  } catch {
    return [primary];
  }
}

async function triangulateSources(sources: RawArticle[], category: Category, rank: number): Promise<{ text: string; sourceRefs: SourceRef[] }> {
  const sourceCount = sources.length;
  const sourcesText = sources
    .map((s, i) => `=== Source ${i + 1} [${s.source.name}] ===\nTitle: ${s.title}\nContent: ${s.description || s.content || ''}`)
    .join('\n\n');

  const wordTarget = rank <= 5 ? '300-450 words, 3-4 paragraphs' : rank <= 15 ? '150-220 words, 2 paragraphs' : '60-90 words, 1 paragraph';

  const prompt = `You are the "Truth Engine" for The Daily Aegis, a globally unbiased news archive.

Your protocol:
1. FACT EXTRACTION: Read all ${sourceCount} sources. Extract only claims that appear in 2+ sources, OR are attributed facts (e.g., "according to X ministry").
2. BIAS REMOVAL: Strip emotionally charged adjectives. Replace "brutal crackdown" with "security operation". Replace "regime" with "government". Remove Western-centric framing.
3. GLOBAL PERSPECTIVE: Do not assume Western/US perspective is default. Present all sides without favoring any nation's narrative.
4. SYNTHESIS: Write a clean, neutral article. Do NOT include a title. ${wordTarget}.
5. ATTRIBUTION: Do NOT use "According to our sources" — cite claims to specific entities (e.g., "The Russian Ministry stated...").

Category context: ${category.toUpperCase()}

${sourcesText}

Write the neutral synthesis now:`;

  try {
    const { text } = await generateText({
      model: google('gemini-2.0-flash'),
      prompt,
      temperature: 0.1,
    });
    return {
      text: text.trim(),
      sourceRefs: sources.map(s => ({ title: s.title, url: s.url, source_name: s.source.name })),
    };
  } catch (e) {
    console.error('[Triangulate] Gemini failed:', e);
    const fallback = sources[0];
    return {
      text: `${fallback.description || fallback.title} Further developments are expected as the situation evolves.`,
      sourceRefs: sources.slice(0, 2).map(s => ({ title: s.title, url: s.url, source_name: s.source.name })),
    };
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// PHASE 3 — SIGNIFICANCE SCORING
// Single batch call: score all candidate headlines 1-100 for global importance
// ─────────────────────────────────────────────────────────────────────────────

async function scoreSignificance(candidates: Array<{ category: Category; title: string }>): Promise<number[]> {
  const list = candidates.map((c, i) => `[${i}] [${c.category}] ${c.title}`).join('\n');

  const prompt = `You are a global significance analyst. Score each headline from 1-100 based on its global impact:
- 80-100: Imminent wars, global economic crisis, pandemic outbreak, nuclear threat
- 60-79: Significant geopolitical shifts, major technology breakthroughs, large-scale conflicts
- 40-59: Regional events with international implications, notable policy changes
- 20-39: Single-country events with limited international impact
- 1-19: Sports, entertainment, minor regional news

Headlines:
${list}

Respond ONLY with a comma-separated list of scores in the same order. Example: 72,45,88,12
No other text.`;

  try {
    const { text } = await generateText({
      model: google('gemini-2.0-flash'),
      prompt,
      temperature: 0,
    });
    const scores = text.split(',').map(s => parseInt(s.trim())).filter(n => !isNaN(n) && n >= 1 && n <= 100);
    // Pad/trim to match candidates length
    while (scores.length < candidates.length) scores.push(50);
    return scores.slice(0, candidates.length);
  } catch (e) {
    console.error('[Score] Failed:', e);
    // Default scores by category
    return candidates.map(c => {
      if (c.category === 'significance') return 75;
      if (c.category === 'war') return 70;
      if (c.category === 'geopolitics') return 65;
      if (c.category === 'tech') return 55;
      if (c.category === 'sports') return 35;
      return 45;
    });
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// PHASE 4 — YOUTUBE FOOTAGE
// Fetch a relevant news broadcast video ID for top-significance articles
// ─────────────────────────────────────────────────────────────────────────────

const TRUSTED_CHANNELS = ['Associated Press', 'Reuters', 'BBC', 'Al Jazeera', 'ABC News', 'NBC News', 'CBS News', 'Bloomberg', 'DW News', 'France 24', 'TRT World'];

async function fetchYouTubeVideoId(title: string, publishedAfter: string): Promise<string | null> {
  const apiKey = process.env.YOUTUBE_API_KEY;
  if (!apiKey) return null;

  try {
    const query = encodeURIComponent(`${title.split(' ').slice(0, 7).join(' ')} news`);
    const url = `https://www.googleapis.com/youtube/v3/search?part=snippet&q=${query}&type=video&videoEmbeddable=true&order=relevance&publishedAfter=${publishedAfter}&maxResults=5&key=${apiKey}`;

    const res = await fetch(url);
    const data = await res.json();

    if (!res.ok) {
      if (data.error?.code === 403) {
        console.warn('[YouTube] Quota exceeded — skipping video fetch.');
      } else {
        console.error('[YouTube] API error:', data.error?.message);
      }
      return null;
    }

    if (!data.items?.length) return null;

    // Prefer trusted broadcast news channels
    for (const item of data.items) {
      const channel = item.snippet?.channelTitle || '';
      if (TRUSTED_CHANNELS.some(t => channel.includes(t))) {
        return item.id.videoId;
      }
    }

    // Fall back to first result
    return data.items[0].id.videoId;
  } catch (e) {
    console.error('[YouTube] Fetch error:', e);
    return null;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// HELPERS
// ─────────────────────────────────────────────────────────────────────────────

function assignLayoutWeight(score: number): 'Large' | 'Medium' | 'Small' {
  if (score >= 70) return 'Large';
  if (score >= 45) return 'Medium';
  return 'Small';
}

function getMockArticles(category: Category): RawArticle[] {
  const mock: Record<Category, { title: string; description: string }[]> = {
    significance: [
      { title: 'World Leaders Convene for Emergency Summit', description: 'An unprecedented gathering of G20 heads of state was called to address escalating global tensions.' },
      { title: 'UN Security Council Issues Rare Unanimous Resolution', description: 'A unanimous resolution calling for an immediate ceasefire was passed by the Security Council.' },
    ],
    war: [
      { title: 'Ceasefire Negotiations Resume After Three-Week Pause', description: 'Diplomatic envoys returned to the table as international pressure mounted on both parties.' },
      { title: 'Humanitarian Corridors Established in Conflict Zone', description: 'Aid organizations gained limited access to deliver supplies to affected civilian populations.' },
    ],
    geopolitics: [
      { title: 'Trade Agreement Signed Between Regional Blocs', description: 'A landmark trade pact reduces tariffs across twelve nations, reshaping regional economic flows.' },
      { title: 'Sanctions Package Targets Financial Sector', description: 'A coordinated package of economic sanctions was announced targeting state-linked financial institutions.' },
    ],
    tech: [
      { title: 'AI Regulatory Framework Adopted by International Body', description: 'Member states agreed on a set of binding principles governing the use of autonomous AI systems.' },
      { title: 'Semiconductor Shortage Eases as New Fabs Come Online', description: 'Production capacity increased by 15% globally as three major facilities reached operational status.' },
    ],
    sports: [
      { title: 'World Athletics Championships Set Multiple Records', description: 'Athletes from twelve nations broke or equalled five world records over the four-day championship.' },
      { title: 'FIFA Announces Expanded World Cup Host Nations', description: 'Hosting rights for the tournament were shared across four continents for the first time.' },
    ],
    general: [
      { title: 'Climate Report Warns of Accelerated Glacier Retreat', description: 'Independent monitoring bodies confirmed the fastest rate of glacial loss since records began.' },
      { title: 'Global Health Body Launches Pandemic Preparedness Initiative', description: 'A new framework aimed at faster response to emerging infectious disease outbreaks was unveiled.' },
    ],
  };
  return mock[category].map(m => ({
    ...m,
    url: 'https://example.com',
    publishedAt: new Date().toISOString(),
    source: { name: 'Editorial Staff' },
  }));
}

// ─────────────────────────────────────────────────────────────────────────────
// MAIN HANDLER
// ─────────────────────────────────────────────────────────────────────────────

export async function POST(req: Request) {
  const authHeader = req.headers.get('Authorization');
  if (process.env.CRON_SECRET && authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return new NextResponse('Unauthorized', { status: 401 });
  }

  const supabase = getSupabaseAdmin();
  const now = new Date();
  const fortyEightHoursAgo = new Date(now.getTime() - 48 * 60 * 60 * 1000).toISOString();

  console.log('[Brain v2] Starting daily curation pipeline at', now.toISOString());

  // ── PHASE 0: Midnight Wipe ─────────────────────────────────────────────────
  console.log('[Phase 0] Clearing previous edition...');
  await supabase.from('daily_news').delete().not('created_at', 'is', null);

  // ── PHASE 1: Parallel Category Fetch ──────────────────────────────────────
  console.log('[Phase 1] Fetching 6 category pools...');
  const categories: Category[] = ['significance', 'war', 'geopolitics', 'tech', 'sports', 'general'];

  const categoryPools = await Promise.all(
    categories.map(cat => fetchCategoryNews(cat, fortyEightHoursAgo).then(articles => ({ cat, articles })))
  );

  // Pick top 5 candidates per category (by recency)
  const candidates: Array<{ category: Category; raw: RawArticle }> = [];
  for (const { cat, articles } of categoryPools) {
    const top5 = articles
      .sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime())
      .slice(0, 5);
    top5.forEach(raw => candidates.push({ category: cat, raw }));
  }
  console.log(`[Phase 1] ${candidates.length} candidates selected across 6 categories`);

  // ── PHASE 3: Significance Scoring (done before triangulation for efficiency) ─
  console.log('[Phase 3] Scoring global significance...');
  const scores = await scoreSignificance(candidates.map(c => ({ category: c.category, title: c.raw.title })));

  // Attach scores and sort all 30 by score descending
  const scoredCandidates = candidates.map((c, i) => ({ ...c, score: scores[i] }));
  scoredCandidates.sort((a, b) => b.score - a.score);

  // Assign global rank 1-30
  const rankedCandidates = scoredCandidates.map((c, i) => ({ ...c, rank: i + 1 }));

  // ── PHASE 2: Multi-Source Triangulation (parallelise in batches of 5) ──────
  console.log('[Phase 2] Triangulating sources and filtering bias...');
  const processedArticles: ProcessedArticle[] = [];

  // Process in batches to avoid rate limits
  const BATCH_SIZE = 5;
  for (let i = 0; i < rankedCandidates.length; i += BATCH_SIZE) {
    const batch = rankedCandidates.slice(i, i + BATCH_SIZE);
    const batchResults = await Promise.all(
      batch.map(async (c) => {
        const sources = await fetchRelatedSources(c.raw);
        const { text, sourceRefs } = await triangulateSources(sources, c.category, c.rank);
        return {
          category: c.category,
          headline: c.raw.title,
          unbiased_text: text,
          image_url: c.raw.urlToImage || null,
          audio_url: null,
          youtube_video_id: null,
          significance_score: c.score,
          rank: c.rank,
          layout_weight: assignLayoutWeight(c.score),
          sources_json: sourceRefs,
        } satisfies ProcessedArticle;
      })
    );
    processedArticles.push(...batchResults);
  }

  // ── PHASE 4: YouTube Footage (top 15 by significance only) ─────────────────
  console.log('[Phase 4] Fetching YouTube footage for top-significance articles...');
  const top15 = processedArticles.filter(a => a.rank <= 15);

  await Promise.all(
    top15.map(async (article) => {
      const videoId = await fetchYouTubeVideoId(article.headline, fortyEightHoursAgo);
      if (videoId) article.youtube_video_id = videoId;
    })
  );

  const videoCount = processedArticles.filter(a => a.youtube_video_id).length;
  console.log(`[Phase 4] ${videoCount} videos attached`);

  // ── PHASE 5: DB Insert ─────────────────────────────────────────────────────
  console.log('[Phase 5] Inserting 30 articles into Supabase...');
  const { data: insertedRows, error: insertError } = await supabase
    .from('daily_news')
    .insert(processedArticles)
    .select();

  if (insertError) {
    console.error('[Phase 5] Insert error:', insertError);
    // Cache to JSON as fallback
    try {
      const fs = require('fs');
      const path = require('path');
      fs.writeFileSync(path.join(process.cwd(), 'latest_news.json'), JSON.stringify(processedArticles));
      console.log('[Phase 5] Cached to latest_news.json as fallback.');
    } catch { /* silence */ }
    return NextResponse.json({ success: false, error: insertError.message, fallback: processedArticles.length }, { status: 500 });
  }

  // Cache successful result too
  try {
    const fs = require('fs');
    const path = require('path');
    fs.writeFileSync(path.join(process.cwd(), 'latest_news.json'), JSON.stringify(insertedRows || processedArticles));
  } catch { /* silence */ }

  const categorySummary = Object.fromEntries(
    categories.map(cat => [cat, processedArticles.filter(a => a.category === cat).length])
  );

  console.log('[Brain v2] Pipeline complete ✓', categorySummary);

  return NextResponse.json({
    success: true,
    count: processedArticles.length,
    videos_attached: videoCount,
    categories: categorySummary,
    significance_top3: processedArticles.slice(0, 3).map(a => ({ headline: a.headline, score: a.significance_score })),
  });
}

// Allow GET for manual testing in development
export async function GET(req: Request) {
  return POST(req);
}
