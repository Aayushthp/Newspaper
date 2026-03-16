"use client";

import { useState } from "react";
import ArticleCard from "@/components/ArticleCard";

type Category = "all" | "significance" | "war" | "geopolitics" | "tech" | "sports" | "general";

const CATEGORY_META: Record<string, { label: string; activeClass: string }> = {
  all:          { label: "All Dispatches", activeClass: "border-ink text-ink" },
  significance: { label: "Top Stories",    activeClass: "border-[#8B0000] text-[#8B0000]" },
  war:          { label: "War & Conflict", activeClass: "border-rose-800 text-rose-800" },
  geopolitics:  { label: "Geopolitics",    activeClass: "border-amber-800 text-amber-800" },
  tech:         { label: "Technology",     activeClass: "border-blue-800 text-blue-800" },
  sports:       { label: "Sports",         activeClass: "border-emerald-800 text-emerald-800" },
  general:      { label: "General",        activeClass: "border-stone-500 text-stone-600" },
};

export default function ArticleGrid({ articles }: { articles: any[] }) {
  const [activeCategory, setActiveCategory] = useState<Category>("all");

  const filtered = activeCategory === "all"
    ? articles
    : articles.filter(a => a.category === activeCategory);

  const counts = Object.fromEntries(
    Object.keys(CATEGORY_META)
      .filter(k => k !== "all")
      .map(k => [k, articles.filter(a => a.category === k).length])
  );

  // Compute col-span per article: Large=3, Medium=2, Small=1
  function getColSpan(layout: string) {
    if (layout === "Large")  return "col-span-3";
    if (layout === "Medium") return "col-span-3 md:col-span-2";
    return "col-span-3 md:col-span-1";
  }

  return (
    <div>
      {/* ── Sticky category tabs ── */}
      <div className="sticky top-0 z-30 bg-[#F9F7F2]/95 backdrop-blur-sm border-b border-gray-300 -mx-6 px-6 mb-8">
        <div className="max-w-7xl mx-auto overflow-x-auto">
          <div className="flex min-w-max">
            {Object.entries(CATEGORY_META).map(([key, { label, activeClass }]) => {
              const isActive = activeCategory === key;
              const count = key === "all" ? articles.length : (counts[key] || 0);
              return (
                <button
                  key={key}
                  onClick={() => setActiveCategory(key as Category)}
                  className={[
                    "px-4 py-3 text-xs font-sans font-bold uppercase tracking-widest",
                    "border-b-2 transition-all duration-150 whitespace-nowrap flex items-center gap-1.5",
                    isActive
                      ? activeClass + " border-current"
                      : "text-ink/35 border-transparent hover:text-ink/60 hover:border-gray-300",
                  ].join(" ")}
                >
                  {label}
                  <span className={`text-[10px] tabular-nums ${isActive ? "" : "opacity-50"}`}>
                    ({count})
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* ── Asymmetrical grid ── */}
      {filtered.length > 0 ? (
        <div className="grid grid-cols-3 border-t border-l border-gray-300">
          {filtered.map((article: any, index: number) => {
            const layout = article.layout_weight || "Small";
            const span = getColSpan(layout);
            return (
              <div
                key={article.id || index}
                className={`${span} border-r border-b border-gray-300 p-6`}
              >
                <ArticleCard {...article} />
              </div>
            );
          })}
        </div>
      ) : (
        <div className="py-24 text-center text-ink/40 border border-dashed border-gray-300">
          <p className="font-serif text-2xl mb-2">No Dispatches</p>
          <p className="text-sm font-sans uppercase tracking-widest">
            {activeCategory === "all"
              ? <>Trigger <code className="bg-ink/10 px-1">/api/cron/publish</code> to populate.</>
              : `No ${CATEGORY_META[activeCategory]?.label} stories today.`
            }
          </p>
        </div>
      )}
    </div>
  );
}
