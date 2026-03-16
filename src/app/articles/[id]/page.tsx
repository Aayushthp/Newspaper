import { getSupabaseAdmin } from "@/lib/supabase";
import { notFound } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { ArrowLeft } from "lucide-react";
import VideoBlock from "@/components/VideoBlock";
import SourcesPanel from "@/components/SourcesPanel";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const CATEGORY_CONFIG: Record<string, { label: string; text: string; bg: string }> = {
  significance: { label: "TOP STORY",   text: "text-accent",    bg: "bg-accent/10" },
  war:          { label: "WAR",         text: "text-red-700",   bg: "bg-red-700/10" },
  geopolitics:  { label: "GEOPOLITICS", text: "text-amber-700", bg: "bg-amber-700/10" },
  tech:         { label: "TECH",        text: "text-blue-700",  bg: "bg-blue-700/10" },
  sports:       { label: "SPORTS",      text: "text-green-700", bg: "bg-green-700/10" },
  general:      { label: "GENERAL",     text: "text-stone-600", bg: "bg-stone-500/10" },
};

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function ArticlePage({ params }: PageProps) {
  const { id } = await params;

  const supabase = getSupabaseAdmin();
  const { data: article, error } = await supabase
    .from("daily_news")
    .select("*")
    .eq("id", id)
    .single();

  if (error || !article) notFound();

  const resolvedTitle   = article.headline   || article.title   || "Untitled Dispatch";
  const resolvedContent = article.unbiased_text || article.content || "";

  const category   = article.category || "general";
  const catConfig  = CATEGORY_CONFIG[category] || CATEGORY_CONFIG.general;

  const sigScore   = article.significance_score;
  const sigDots    = sigScore != null ? Math.round((sigScore / 100) * 5) : null;

  const publishedDate = article.created_at
    ? new Date(article.created_at).toLocaleDateString("en-US", {
        weekday: "long", year: "numeric", month: "long", day: "numeric",
      })
    : "Latest Dispatch";

  const sources: Array<{ title: string; url: string; source_name: string }>
    = Array.isArray(article.sources_json) ? article.sources_json : [];

  return (
    <div className="max-w-4xl mx-auto">
      {/* Back */}
      <div className="px-6 pt-6 pb-2">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-xs font-sans uppercase tracking-widest text-ink/40 hover:text-accent transition-colors group"
        >
          <ArrowLeft size={13} className="transition-transform group-hover:-translate-x-1" />
          The Daily Aegis
        </Link>
      </div>

      {/* Cinematic video / image */}
      {article.youtube_video_id ? (
        <div className="w-full">
          <VideoBlock videoId={article.youtube_video_id} />
        </div>
      ) : article.image_url ? (
        <div className="relative w-full aspect-video overflow-hidden">
          <Image
            src={article.image_url}
            alt={resolvedTitle}
            fill
            className="object-cover grayscale sepia-[0.2]"
            sizes="100vw"
            priority
          />
          <div className="absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-[var(--color-paper)] to-transparent" />
        </div>
      ) : null}

      <div className="px-6 md:px-8">
        {/* Category + significance + date */}
        <div className="flex items-center gap-3 flex-wrap border-y border-ink/20 py-2 my-4">
          <span className={`inline-flex items-center text-[10px] font-sans font-bold uppercase tracking-widest px-2 py-0.5 rounded-sm ${catConfig.bg} ${catConfig.text}`}>
            {catConfig.label}
          </span>

          {sigDots != null && (
            <div className="flex gap-0.5 items-center">
              {Array.from({ length: 5 }).map((_, i) => (
                <span key={i} className={`w-2 h-2 rounded-full ${i < sigDots ? "bg-accent" : "bg-ink/15"}`} />
              ))}
              <span className="text-[10px] font-sans text-ink/40 ml-1">{sigScore}/100</span>
            </div>
          )}

          <span className="ml-auto text-xs font-sans uppercase tracking-widest text-ink/40">{publishedDate}</span>
        </div>

        {/* Headline */}
        <h1 className="text-4xl md:text-5xl lg:text-6xl font-black leading-none uppercase tracking-tight mb-6 mt-4">
          {resolvedTitle}
        </h1>

        {/* Divider */}
        <div className="flex items-center gap-3 mb-8">
          <div className="h-px flex-1 bg-ink" />
          <span className="text-ink/30 text-xs font-sans uppercase tracking-widest px-2">✦</span>
          <div className="h-px flex-1 bg-ink" />
        </div>

        {/* Body */}
        <div className="article-body text-lg leading-relaxed md:columns-2 gap-8 mb-12">
          {resolvedContent}
        </div>

        {/* Sources panel */}
        <SourcesPanel sources={sources} />

        {/* Footer */}
        <div className="border-t-2 border-ink py-4 mb-12 flex justify-between items-center text-xs font-sans uppercase tracking-widest text-ink/30">
          <span>The Daily Aegis</span>
          <Link href="/" className="hover:text-accent transition-colors">← All Dispatches</Link>
        </div>
      </div>
    </div>
  );
}
