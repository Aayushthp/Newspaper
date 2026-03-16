"use client";

import { useState, useRef } from "react";
import { PlayCircle, PauseCircle } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import nextDynamic from "next/dynamic";

const YouTubePlayer = nextDynamic(() => import("@/components/YouTubePlayer"), {
  ssr: false,
  loading: () => <div className="w-full aspect-video bg-ink/10 animate-pulse" />,
});

// ── Category visual config ────────────────────────────────────────────────────
const CATEGORY_CONFIG: Record<string, { label: string; dot: string; text: string; bg: string }> = {
  significance: { label: "TOP STORY",   dot: "bg-accent",     text: "text-accent",    bg: "bg-accent/10" },
  war:          { label: "WAR",         dot: "bg-red-700",    text: "text-red-700",   bg: "bg-red-700/10" },
  geopolitics:  { label: "GEOPOLITICS", dot: "bg-amber-700",  text: "text-amber-700", bg: "bg-amber-700/10" },
  tech:         { label: "TECH",        dot: "bg-blue-700",   text: "text-blue-700",  bg: "bg-blue-700/10" },
  sports:       { label: "SPORTS",      dot: "bg-green-700",  text: "text-green-700", bg: "bg-green-700/10" },
  general:      { label: "GENERAL",     dot: "bg-stone-500",  text: "text-stone-600", bg: "bg-stone-500/10" },
};

export interface ArticleProps {
  id: string;
  headline?: string;
  unbiased_text?: string;
  title?: string;
  content?: string;
  image_url?: string;
  audio_url?: string;
  video_url?: string;
  youtube_video_id?: string;
  date?: string;
  layout_weight?: string;
  category?: string;
  significance_score?: number;
  sources_json?: Array<{ title: string; url: string; source_name: string }>;
  created_at?: string;
}

export default function ArticleCard({
  id,
  headline,
  unbiased_text,
  title,
  content,
  image_url,
  audio_url,
  youtube_video_id,
  date,
  layout_weight = "Small",
  category = "general",
  significance_score,
  created_at,
}: ArticleProps) {
  const resolvedTitle   = headline   || title   || "Untitled Dispatch";
  const resolvedContent = unbiased_text || content || "";

  const [isPlaying, setIsPlaying] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const togglePlay = () => {
    if (!audio_url) return;
    if (isPlaying) { audioRef.current?.pause(); }
    else           { audioRef.current?.play();  }
    setIsPlaying(!isPlaying);
  };

  const isLarge  = layout_weight === "Large";
  const isMedium = layout_weight === "Medium";
  const isSmall  = layout_weight === "Small";

  const catConfig = CATEGORY_CONFIG[category] || CATEGORY_CONFIG.general;

  // Significance dots (out of 5)
  const sigDots = significance_score != null
    ? Math.round((significance_score / 100) * 5)
    : null;

  // Publish date
  const pubDate = created_at
    ? new Date(created_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })
    : date;

  // Headline sizes
  let headlineClass = "text-xl md:text-2xl font-bold leading-snug";
  if (isLarge) headlineClass = "text-4xl md:text-5xl lg:text-6xl font-black leading-none";
  else if (isMedium) headlineClass = "text-2xl md:text-3xl font-bold leading-tight";

  return (
    <Link href={`/articles/${id}`} className="block group cursor-pointer">
      <article className="flex flex-col gap-3 pb-6 border-b border-agedborder/40 transition-opacity duration-200 group-hover:opacity-75">

        {/* ── Category badge + significance + date ── */}
        <div className="flex items-center gap-2 flex-wrap">
          <span className={`inline-flex items-center gap-1 text-[10px] font-sans font-bold uppercase tracking-widest px-2 py-0.5 rounded-sm ${catConfig.bg} ${catConfig.text}`}>
            <span className={`w-1.5 h-1.5 rounded-full ${catConfig.dot} flex-shrink-0`} />
            {catConfig.label}
          </span>

          {sigDots != null && (
            <span className="flex gap-0.5 items-center" aria-label={`Significance ${significance_score}/100`}>
              {Array.from({ length: 5 }).map((_, i) => (
                <span
                  key={i}
                  className={`w-1.5 h-1.5 rounded-full ${i < sigDots ? catConfig.dot : "bg-ink/15"}`}
                />
              ))}
            </span>
          )}

          {pubDate && (
            <span className="text-[10px] font-sans uppercase tracking-widest text-ink/40 ml-auto">
              {pubDate}
            </span>
          )}
        </div>

        {/* ── Headline ── */}
        <h2 className={`${headlineClass} uppercase tracking-tight text-ink`}>
          {resolvedTitle}
        </h2>

        {/* ── Media block ── */}
        {isLarge && youtube_video_id ? (
          <div className="w-full">
            <YouTubePlayer videoId={youtube_video_id} />
          </div>
        ) : !isSmall && image_url ? (
          <div className={`relative w-full overflow-hidden ${isLarge ? "aspect-video" : "aspect-[16/10]"}`}>
            <Image
              src={image_url}
              alt={resolvedTitle}
              fill
              className="object-cover grayscale sepia-[0.2] contrast-[1.1] transition-transform duration-500 group-hover:scale-[1.02]"
              sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
            />
            <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-paper to-transparent" />
          </div>
        ) : null}

        {/* ── Body excerpt ── */}
        {!isSmall && (
          <div className={`article-body leading-relaxed text-ink/80 ${isLarge ? "text-base md:columns-2 gap-8" : "text-sm"}`}>
            {isLarge ? resolvedContent : resolvedContent.slice(0, 220) + (resolvedContent.length > 220 ? "…" : "")}
          </div>
        )}

        {isSmall && (
          <p className="text-sm font-serif text-ink/70 leading-relaxed line-clamp-3">
            {resolvedContent}
          </p>
        )}

        {/* ── Audio player ── */}
        {audio_url && (
          <div className="flex items-center mt-1">
            <button
              onClick={(e) => { e.preventDefault(); togglePlay(); }}
              className="flex items-center gap-1.5 text-xs font-sans font-bold uppercase tracking-widest text-accent hover:text-accent/70 transition-colors"
              aria-label={isPlaying ? "Pause" : "Listen"}
            >
              {isPlaying ? <PauseCircle size={15} /> : <PlayCircle size={15} />}
              {isPlaying ? "Pause" : "Listen"}
            </button>
            <audio ref={audioRef} src={audio_url} onEnded={() => setIsPlaying(false)} className="hidden" />
          </div>
        )}
      </article>
    </Link>
  );
}
