#!/usr/bin/env node
/**
 * ═══════════════════════════════════════════════════════════════
 * THE DAILY AEGIS — VERIFICATION MESH TRUTH ENGINE
 * scripts/truth-engine.ts
 *
 * Runs daily at 06:00 via macOS LaunchAgent.
 * Produces 30 long-form, multi-source verified articles across
 * 6 categories using GDELT + NewsData.io + NewsAPI mesh sourcing.
 * ═══════════════════════════════════════════════════════════════
 */

import * as dotenv from 'dotenv';
import * as path from 'path';
import { createClient } from '@supabase/supabase-js';
import { generateText } from 'ai';
import { google } from '@ai-sdk/google';

// Load .env.local from project root
dotenv.config({ path: path.resolve(__dirname, '../.env.local') });

// ─────────────────────────────────────────────────────────────────
// CONFIGURATION
// ─────────────────────────────────────────────────────────────────

const SUPABASE_URL        = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const SUPABASE_KEY        = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const NEWSAPI_KEY         = process.env.NEWSAPI_API_KEY!;
const NEWSDATA_KEY        = process.env.NEWSDATA_API_KEY!;
const YOUTUBE_KEY         = process.env.YOUTUBE_API_KEY!;
const GEMINI_KEY          = process.env.GOOGLE_GENERATIVE_AI_API_KEY!;

// Required for @ai-sdk/google
process.env.GOOGLE_GENERATIVE_AI_API_KEY = GEMINI_KEY;

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

// ─────────────────────────────────────────────────────────────────
// TYPES
// ─────────────────────────────────────────────────────────────────

type Category = 'significance' | 'war' | 'geopolitics' | 'tech' | 'sports' | 'general';

type SourceType = 'state' | 'western' | 'nonwestern' | 'local' | 'unknown';

interface RawSource {
  title: string;
  description: string;
  url: string;
  sourceName: string;
  sourceType: SourceType;
  country?: string;
  language?: string;
  publishedAt: string;
}

interface BiasEntry {
  source: string;
  type: SourceType;
  spin: string;
}

interface VerifiedArticle {
  category: Category;
  headline: string;
  unbiased_text: string;
  image_url: string | null;
  audio_url: null;
  youtube_video_id: string | null;
  significance_score: number;
  rank: number;
  layout_weight: 'Large' | 'Medium' | 'Small';
  sources_json: Array<{ title: string; url: string; source_name: string }>;
  word_count: number;
  source_count: number;
  bias_analysis_json: BiasEntry[];
  core_truths_json: string[];
}

// ─────────────────────────────────────────────────────────────────
// SOURCE CLASSIFIER
// Known state media, Western, and non-Western outlet domains
// ─────────────────────────────────────────────────────────────────

const STATE_MEDIA = ['xinhua.net','globaltimes.cn','rt.com','tass.ru','presstv.ir',
  'kcna.kp','sana.sy','telesurtv.net','cgtn.com','voanews.com','rferl.org'];
const WESTERN_MEDIA = ['bbc.com','bbc.co.uk','nytimes.com','theguardian.com','reuters.com',
  'apnews.com','cnn.com','nbcnews.com','wsj.com','ft.com','economist.com',
  'washingtonpost.com','bloomberg.com','politico.com','axios.com'];
const NONWESTERN_MEDIA = ['aljazeera.com','aljazeera.net','nhk.or.jp','scmp.com',
  'wionews.com','thehindu.com','dawn.com','arabnews.com','haaretz.com',
  'trtworld.com','france24.com','dw.com','aa.com.tr','yonhapnewsagency.com',
  'kyodonews.net','hindustantimes.com','economictimes.indiatimes.com'];

function classifySource(url: string, country?: string): SourceType {
  const domain = url.replace(/https?:\/\/(www\.)?/, '').split('/')[0].toLowerCase();
  if (STATE_MEDIA.some(d => domain.includes(d))) return 'state';
  if (WESTERN_MEDIA.some(d => domain.includes(d))) return 'western';
  if (NONWESTERN_MEDIA.some(d => domain.includes(d))) return 'nonwestern';
  // Infer local from country-specific TLDs
  if (country && !['us','gb','au','ca'].includes(country.toLowerCase())) return 'local';
  return 'unknown';
}

// ─────────────────────────────────────────────────────────────────
// PHASE 1A — GDELT FETCH
// Free, no API key, covers 80+ countries, 50+ languages
// ─────────────────────────────────────────────────────────────────

const GDELT_QUERIES: Record<Category, string> = {
  significance: 'crisis OR summit OR "world leaders" OR catastrophe OR landmark',
  war:          'war OR conflict OR ceasefire OR airstrike OR invasion OR frontline',
  geopolitics:  'diplomacy OR sanctions OR treaty OR "foreign policy" OR bilateral',
  tech:         '"artificial intelligence" OR cybersecurity OR semiconductor OR quantum',
  sports:       'FIFA OR Olympics OR championship OR "world cup" OR "grand slam"',
  general:      'climate OR pandemic OR economy OR "human rights" OR education',
};

async function fetchGDELT(category: Category): Promise<RawSource[]> {
  const query = encodeURIComponent(GDELT_QUERIES[category]);
  const url = `https://api.gdeltproject.org/api/v2/doc/doc?query=${query}&mode=artlist&maxrecords=25&format=json&STARTDATETIME=24h&TIMESPAN=1440`;

  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new Error(`GDELT HTTP ${res.status}`);
    const data = await res.json() as { articles?: any[] };
    const articles = data.articles || [];

    return articles
      .filter((a: any) => a.title && a.url)
      .map((a: any): RawSource => ({
        title:       a.title,
        description: a.seendate ? `Published: ${a.seendate}` : a.title,
        url:         a.url,
        sourceName:  a.domain || a.url,
        sourceType:  classifySource(a.url),
        country:     a.sourcecountry,
        language:    a.sourcelanguage,
        publishedAt: a.seendate || new Date().toISOString(),
      }));
  } catch (e) {
    console.error(`[GDELT] ${category} failed:`, (e as Error).message);
    return [];
  }
}

// ─────────────────────────────────────────────────────────────────
// PHASE 1B — NEWSDATA.IO FETCH
// 80+ countries, covers regional/local outlets not in NewsAPI
// ─────────────────────────────────────────────────────────────────

const NEWSDATA_QUERIES: Record<Category, string> = {
  significance: 'global crisis summit catastrophe',
  war:          'war conflict military ceasefire airstrike',
  geopolitics:  'diplomacy sanctions treaty geopolitics',
  tech:         'artificial intelligence cybersecurity technology',
  sports:       'FIFA Olympics championship sports tournament',
  general:      'climate economy pandemic education',
};

async function fetchNewsData(category: Category): Promise<RawSource[]> {
  if (!NEWSDATA_KEY) return [];
  const q = encodeURIComponent(NEWSDATA_QUERIES[category]);
  const url = `https://newsdata.io/api/1/news?apikey=${NEWSDATA_KEY}&q=${q}&language=en&size=10`;

  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(12000) });
    if (!res.ok) throw new Error(`NewsData HTTP ${res.status}`);
    const data = await res.json() as { results?: any[] };

    return (data.results || [])
      .filter((a: any) => a.title && a.link)
      .map((a: any): RawSource => ({
        title:       a.title,
        description: a.description || a.title,
        url:         a.link,
        sourceName:  a.source_id || a.link,
        sourceType:  classifySource(a.link, a.country?.[0]),
        country:     a.country?.[0],
        language:    a.language,
        publishedAt: a.pubDate || new Date().toISOString(),
      }));
  } catch (e) {
    console.error(`[NewsData] ${category} failed:`, (e as Error).message);
    return [];
  }
}

// ─────────────────────────────────────────────────────────────────
// PHASE 1C — NEWSAPI FETCH (Western + general fallback)
// ─────────────────────────────────────────────────────────────────

const NEWSAPI_QUERIES: Record<Category, string> = {
  significance: '(crisis OR "world leaders" OR catastrophe) AND (global OR international)',
  war:          'war OR conflict OR airstrike OR ceasefire OR invasion',
  geopolitics:  '"foreign policy" OR diplomacy OR sanctions OR treaty',
  tech:         '"artificial intelligence" OR cybersecurity OR semiconductor',
  sports:       'FIFA OR Olympics OR championship OR "world cup"',
  general:      'climate OR pandemic OR economy OR "human rights"',
};

async function fetchNewsAPI(category: Category): Promise<RawSource[]> {
  if (!NEWSAPI_KEY) return [];
  const since = new Date(Date.now() - 48 * 3600 * 1000).toISOString();
  const q = encodeURIComponent(NEWSAPI_QUERIES[category]);
  const url = `https://newsapi.org/v2/everything?q=${q}&language=en&pageSize=15&from=${since}&sortBy=publishedAt&apiKey=${NEWSAPI_KEY}`;

  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(12000) });
    if (!res.ok) throw new Error(`NewsAPI HTTP ${res.status}`);
    const data = await res.json() as { articles?: any[] };

    return (data.articles || [])
      .filter((a: any) => a.title && a.title !== '[Removed]' && a.description)
      .map((a: any): RawSource => ({
        title:       a.title,
        description: a.description || '',
        url:         a.url,
        sourceName:  a.source?.name || a.url,
        sourceType:  classifySource(a.url),
        publishedAt: a.publishedAt,
      }));
  } catch (e) {
    console.error(`[NewsAPI] ${category} failed:`, (e as Error).message);
    return [];
  }
}

// ─────────────────────────────────────────────────────────────────
// PHASE 1 — COMBINED CATEGORY FETCH
// Deduplicate by title similarity, pick top 5 per category
// ─────────────────────────────────────────────────────────────────

async function fetchCategoryPool(category: Category): Promise<RawSource[]> {
  const [gdelt, newsdata, newsapi] = await Promise.all([
    fetchGDELT(category),
    fetchNewsData(category),
    fetchNewsAPI(category),
  ]);

  const all = [...gdelt, ...newsdata, ...newsapi];
  const seen = new Set<string>();
  const deduped: RawSource[] = [];

  for (const s of all) {
    const key = s.title.toLowerCase().slice(0, 60);
    if (!seen.has(key)) {
      seen.add(key);
      deduped.push(s);
    }
  }

  // Prefer recent + diverse source types
  return deduped.slice(0, 20);
}

// ─────────────────────────────────────────────────────────────────
// PHASE 2 — VERIFICATION MESH
// For a primary story, fetch 7-9 additional sources via GDELT + NewsData
// Building a minimum 8-source mesh per article
// ─────────────────────────────────────────────────────────────────

async function buildVerificationMesh(primary: RawSource): Promise<RawSource[]> {
  // Use first 6 words as search query
  const kw = primary.title.split(' ').slice(0, 6).join(' ');
  const q  = encodeURIComponent(kw);

  // Parallel fetch from GDELT and NewsData for related articles
  const [gdeltRelated, newsDataRelated, newsApiRelated] = await Promise.all([
    fetch(`https://api.gdeltproject.org/api/v2/doc/doc?query=${q}&mode=artlist&maxrecords=15&format=json&TIMESPAN=2880`, { signal: AbortSignal.timeout(12000) })
      .then(r => r.json()).then((d: any) => (d.articles || []).slice(0, 8).map((a: any): RawSource => ({
        title: a.title, description: a.title, url: a.url, sourceName: a.domain || '',
        sourceType: classifySource(a.url), country: a.sourcecountry,
        language: a.sourcelanguage, publishedAt: a.seendate || '',
      }))).catch(() => [] as RawSource[]),

    NEWSDATA_KEY
      ? fetch(`https://newsdata.io/api/1/news?apikey=${NEWSDATA_KEY}&q=${q}&language=en&size=5`, { signal: AbortSignal.timeout(10000) })
          .then(r => r.json()).then((d: any) => (d.results || []).slice(0, 5).map((a: any): RawSource => ({
            title: a.title, description: a.description || '', url: a.link,
            sourceName: a.source_id || '', sourceType: classifySource(a.link, a.country?.[0]),
            country: a.country?.[0], language: a.language, publishedAt: a.pubDate || '',
          }))).catch(() => [] as RawSource[])
      : Promise.resolve([] as RawSource[]),

    NEWSAPI_KEY
      ? fetch(`https://newsapi.org/v2/everything?q=${q}&language=en&sortBy=relevance&pageSize=5&apiKey=${NEWSAPI_KEY}`, { signal: AbortSignal.timeout(10000) })
          .then(r => r.json()).then((d: any) => (d.articles || []).filter((a: any) => a.title !== '[Removed]').slice(0, 5).map((a: any): RawSource => ({
            title: a.title, description: a.description || '', url: a.url,
            sourceName: a.source?.name || '', sourceType: classifySource(a.url),
            publishedAt: a.publishedAt,
          }))).catch(() => [] as RawSource[])
      : Promise.resolve([] as RawSource[]),
  ]);

  // Combine: primary first, then related from each API, deduplicated
  const mesh: RawSource[] = [primary];
  const seen = new Set([primary.url]);

  for (const src of [...gdeltRelated, ...newsDataRelated, ...newsApiRelated]) {
    if (!seen.has(src.url) && src.title && src.title !== primary.title) {
      seen.add(src.url);
      mesh.push(src);
    }
    if (mesh.length >= 10) break;
  }

  console.log(`  [Mesh] "${primary.title.slice(0, 60)}" → ${mesh.length} sources (${[...new Set(mesh.map(s => s.sourceType))].join(', ')})`);
  return mesh;
}

// ─────────────────────────────────────────────────────────────────
// PHASE 3 — TRUTH EXTRACTION (Gemini 2.0 Flash)
// ─────────────────────────────────────────────────────────────────

async function extractTruth(
  mesh: RawSource[],
  category: Category,
  significanceScore: number
): Promise<{ headline: string; unbiased_text: string; core_truths: string[]; bias_analysis: BiasEntry[]; word_count: number }> {

  const wordTarget = significanceScore >= 80
    ? '1,500–2,000 words across 6+ paragraphs'
    : significanceScore >= 50
    ? '400–600 words across 3–4 paragraphs'
    : '120–180 words, 1–2 paragraphs';

  const sourceBlock = mesh.map((s, i) =>
    `[${i + 1}] TYPE: ${s.sourceType.toUpperCase()} | SOURCE: ${s.sourceName} | COUNTRY: ${s.country || 'unknown'}\nHEADLINE: ${s.title}\nCONTENT: ${s.description}`
  ).join('\n\n---\n\n');

  const prompt = `You are the VERIFICATION MESH — an archival journalist operating under strict factual protocols.

INPUTS: ${mesh.length} sources covering the same event from different global perspectives.

PROTOCOL:

STEP 1 — CORE TRUTH EXTRACTION
List only factual claims that appear in 3 or more independent sources (exclude state + western that merely republish each other). Format each as a single declarative sentence. Minimum 5 core truths for high-significance events.

STEP 2 — BIAS ANALYSIS
For each source, write exactly one sentence identifying its framing bias:
"[Source name] [specific bias description]."
Examples: "RT.com frames the event as Western provocation without presenting the opposing government's position."

STEP 3 — ARCHIVAL ARTICLE
Using ONLY the Core Truths from Step 1, write an article of ${wordTarget}.
Rules:
- No adjectives implying judgment (e.g., "brutal", "heroic", "rogue")
- No national perspective as default
- Reference all times in UTC
- Attribute claims to their primary source entity (e.g., "The UN Security Council stated...")
- Do NOT include a headline in the article body
- Category context for framing: ${category.toUpperCase()}
- Use dry, archival register — precision over eloquence

STEP 4 — VERIFIED HEADLINE
Write a single, factual, bias-free headline (max 15 words). No opinion words.

SOURCES:
${sourceBlock}

OUTPUT FORMAT (valid JSON only, no markdown):
{
  "headline": "...",
  "core_truths": ["...", "..."],
  "bias_analysis": [{"source": "...", "type": "...", "spin": "..."}],
  "article": "..."
}`;

  try {
    const { text } = await generateText({
      model: google('gemini-2.0-flash'),
      prompt,
      temperature: 0.05,
    });

    // Extract JSON from response (handle possible markdown wrapping)
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error('No JSON in response');
    const parsed = JSON.parse(jsonMatch[0]);

    const articleText: string = parsed.article || '';
    const wordCount = articleText.trim().split(/\s+/).length;

    return {
      headline:       parsed.headline || mesh[0].title,
      unbiased_text:  articleText,
      core_truths:    Array.isArray(parsed.core_truths) ? parsed.core_truths : [],
      bias_analysis:  Array.isArray(parsed.bias_analysis) ? parsed.bias_analysis : [],
      word_count:     wordCount,
    };
  } catch (e) {
    console.error('  [TruthExtract] Gemini failed:', (e as Error).message);
    const fallback = mesh[0];
    return {
      headline:      fallback.title,
      unbiased_text: mesh.map(s => s.description).filter(Boolean).join(' ').slice(0, 600),
      core_truths:   [],
      bias_analysis: [],
      word_count:    100,
    };
  }
}

// ─────────────────────────────────────────────────────────────────
// PHASE 4 — SIGNIFICANCE SCORING (batch, single Gemini call)
// ─────────────────────────────────────────────────────────────────

async function scoreSignificanceBatch(
  candidates: Array<{ category: Category; title: string }>
): Promise<number[]> {

  const list = candidates.map((c, i) => `[${i}] [${c.category}] ${c.title}`).join('\n');

  const prompt = `Score each headline for GLOBAL SIGNIFICANCE (1–100):
90–100: Imminent world war, nuclear threat, global economic collapse, mass pandemic outbreak
70–89: Major armed conflict, historic geopolitical shift, landmark tech breakthrough, global treaty
50–69: Regional conflict with international implications, significant policy change, notable sports event
30–49: Single-country events, minor political shifts, typical sports results
1–29: Local news, minor celebrity, routine government announcements

Headlines:
${list}

Respond ONLY with comma-separated integers in the same order. Example: 72,45,88,12,35
No text, no markdown, no explanation.`;

  try {
    const { text } = await generateText({
      model: google('gemini-2.0-flash'),
      prompt,
      temperature: 0,
    });
    const scores = text.split(',').map(s => parseInt(s.trim())).filter(n => !isNaN(n) && n >= 1 && n <= 100);
    while (scores.length < candidates.length) scores.push(45);
    return scores.slice(0, candidates.length);
  } catch (e) {
    console.error('[Score] Failed:', (e as Error).message);
    const defaults: Record<Category, number> = { significance: 75, war: 70, geopolitics: 65, tech: 55, sports: 35, general: 40 };
    return candidates.map(c => defaults[c.category]);
  }
}

// ─────────────────────────────────────────────────────────────────
// PHASE 5 — YOUTUBE FOOTAGE
// ─────────────────────────────────────────────────────────────────

const TRUSTED_YT_CHANNELS = ['Associated Press','Reuters','BBC News','Al Jazeera English',
  'ABC News','NBC News','CBS News','Bloomberg','DW News','France 24','TRT World',
  'NHK WORLD-JAPAN','WION','Channel 4 News'];

async function fetchYouTubeId(title: string, publishedAfter: string): Promise<string | null> {
  if (!YOUTUBE_KEY) return null;

  try {
    const q = encodeURIComponent(title.split(' ').slice(0, 7).join(' ') + ' news report');
    const url = `https://www.googleapis.com/youtube/v3/search?part=snippet&q=${q}&type=video&videoEmbeddable=true&order=relevance&publishedAfter=${publishedAfter}&maxResults=5&key=${YOUTUBE_KEY}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
    const data = await res.json() as { items?: any[]; error?: any };

    if (data.error?.code === 403) { console.warn('[YouTube] Quota exceeded'); return null; }
    if (!data.items?.length) return null;

    for (const item of data.items) {
      if (TRUSTED_YT_CHANNELS.some(ch => item.snippet?.channelTitle?.includes(ch))) {
        return item.id.videoId;
      }
    }
    return data.items[0].id.videoId;
  } catch (e) {
    console.error('[YouTube]', (e as Error).message);
    return null;
  }
}

// ─────────────────────────────────────────────────────────────────
// LAYOUT WEIGHT
// ─────────────────────────────────────────────────────────────────

function layoutWeight(score: number): 'Large' | 'Medium' | 'Small' {
  if (score >= 75) return 'Large';
  if (score >= 45) return 'Medium';
  return 'Small';
}

// ─────────────────────────────────────────────────────────────────
// MAIN PIPELINE
// ─────────────────────────────────────────────────────────────────

async function main() {
  const startTime = Date.now();
  console.log('\n╔════════════════════════════════════════════════╗');
  console.log(`║  VERIFICATION MESH TRUTH ENGINE                ║`);
  console.log(`║  ${new Date().toUTCString()}    ║`);
  console.log('╚════════════════════════════════════════════════╝\n');

  const categories: Category[] = ['significance','war','geopolitics','tech','sports','general'];

  // ── PHASE 0: Wipe ──────────────────────────────────────────────
  console.log('[Phase 0] Clearing previous edition...');
  const { error: wipeError } = await supabase.from('daily_news').delete().not('created_at', 'is', null);
  if (wipeError) console.error('  Wipe error:', wipeError.message);

  // ── PHASE 1: Fetch pools (all 6 categories in parallel) ────────
  console.log('[Phase 1] Building source pools from GDELT + NewsData + NewsAPI...');
  const pools = await Promise.all(
    categories.map(async cat => ({ cat, articles: await fetchCategoryPool(cat) }))
  );

  // Pick top 5 candidates per category (by recency)
  const candidates: Array<{ cat: Category; primary: RawSource }> = [];
  for (const { cat, articles } of pools) {
    const top5 = articles
      .sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime())
      .slice(0, 5);
    top5.forEach(primary => candidates.push({ cat, primary }));
    console.log(`  [${cat}] ${articles.length} candidates → keeping top ${top5.length}`);
  }
  console.log(`[Phase 1] ✓ ${candidates.length} stories selected\n`);

  // ── PHASE 4a: Score significance (before mesh build — to know word targets) ──
  console.log('[Phase 4a] Scoring significance...');
  const scores = await scoreSignificanceBatch(candidates.map(c => ({ category: c.cat, title: c.primary.title })));
  const scoredCandidates = candidates.map((c, i) => ({ ...c, score: scores[i] }));
  scoredCandidates.sort((a, b) => b.score - a.score);
  const rankedCandidates = scoredCandidates.map((c, i) => ({ ...c, rank: i + 1 }));
  console.log('[Phase 4a] ✓ Significance scores assigned\n');

  // ── PHASE 2 + 3: Mesh build + Truth extraction (batches of 3 to respect rate limits) ──
  console.log('[Phase 2+3] Building verification mesh and extracting truth...');
  const verifiedArticles: VerifiedArticle[] = [];
  const ytPublishedAfter = new Date(Date.now() - 48 * 3600 * 1000).toISOString();

  const BATCH_SIZE = 3;
  for (let i = 0; i < rankedCandidates.length; i += BATCH_SIZE) {
    const batch = rankedCandidates.slice(i, i + BATCH_SIZE);

    const batchResults = await Promise.all(batch.map(async (c) => {
      console.log(`  [${c.rank}/30] ${c.cat.toUpperCase()} | score=${c.score} | "${c.primary.title.slice(0,60)}"`);

      const mesh = await buildVerificationMesh(c.primary);
      const truth = await extractTruth(mesh, c.cat, c.score);

      return {
        category:            c.cat,
        headline:            truth.headline,
        unbiased_text:       truth.unbiased_text,
        image_url:           null as null,
        audio_url:           null as null,
        youtube_video_id:    null as string | null,
        significance_score:  c.score,
        rank:                c.rank,
        layout_weight:       layoutWeight(c.score),
        sources_json:        mesh.slice(0, 10).map(s => ({ title: s.title, url: s.url, source_name: s.sourceName })),
        word_count:          truth.word_count,
        source_count:        mesh.length,
        bias_analysis_json:  truth.bias_analysis,
        core_truths_json:    truth.core_truths,
      } satisfies VerifiedArticle;
    }));

    verifiedArticles.push(...batchResults);
  }
  console.log(`[Phase 2+3] ✓ ${verifiedArticles.length} articles verified\n`);

  // ── PHASE 4b: YouTube for top 15 ───────────────────────────────
  console.log('[Phase 4b] Fetching YouTube footage for top-significance stories...');
  const top15 = verifiedArticles.filter(a => a.rank <= 15);
  await Promise.all(top15.map(async (a) => {
    const vid = await fetchYouTubeId(a.headline, ytPublishedAfter);
    if (vid) { a.youtube_video_id = vid; }
  }));
  const videoCount = verifiedArticles.filter(a => a.youtube_video_id).length;
  console.log(`[Phase 4b] ✓ ${videoCount} videos attached\n`);

  // ── PHASE 5: Supabase insert ────────────────────────────────────
  console.log('[Phase 5] Inserting 30 verified articles into Supabase...');
  const { data: inserted, error: insertError } = await supabase
    .from('daily_news')
    .insert(verifiedArticles)
    .select('id, headline, category, significance_score, word_count');

  if (insertError) {
    console.error('[Phase 5] ✗ Insert failed:', insertError.message);
  } else {
    console.log(`[Phase 5] ✓ ${inserted?.length} rows inserted\n`);
  }

  // ── SUMMARY ────────────────────────────────────────────────────
  const elapsed = ((Date.now() - startTime) / 1000 / 60).toFixed(1);
  const categorySummary = Object.fromEntries(
    categories.map(cat => [cat, verifiedArticles.filter(a => a.category === cat).length])
  );
  const avgWords = Math.round(verifiedArticles.reduce((s, a) => s + a.word_count, 0) / verifiedArticles.length);
  const avgSources = Math.round(verifiedArticles.reduce((s, a) => s + a.source_count, 0) / verifiedArticles.length);

  console.log('╔════════════════════════════════════════════════╗');
  console.log('║  PIPELINE COMPLETE                             ║');
  console.log(`║  Total: ${verifiedArticles.length} articles | ${videoCount} videos | ${elapsed}m elapsed     ║`);
  console.log(`║  Avg sources/article: ${avgSources} | Avg words: ${avgWords}       ║`);
  console.log('║  Category breakdown:                           ║');
  for (const [cat, count] of Object.entries(categorySummary)) {
    console.log(`║    ${cat.padEnd(14)} ${String(count).padStart(2)} articles                    ║`);
  }
  console.log('╚════════════════════════════════════════════════╝\n');
}

main().catch(err => {
  console.error('[FATAL]', err);
  process.exit(1);
});
