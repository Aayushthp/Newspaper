"use client";

interface SourceRef {
  title: string;
  url: string;
  source_name: string;
}

export default function SourcesPanel({ sources }: { sources: SourceRef[] }) {
  if (!sources || sources.length === 0) return null;

  return (
    <details className="mb-12 border border-agedborder/60 rounded-sm group">
      <summary className="cursor-pointer px-4 py-3 text-xs font-sans font-bold uppercase tracking-widest text-ink/50 hover:text-ink transition-colors select-none flex items-center gap-2">
        <span className="flex-1">Sources Consulted ({sources.length})</span>
        <span className="text-ink/30 group-open:rotate-180 transition-transform duration-200">▾</span>
      </summary>
      <div className="border-t border-agedborder/40 divide-y divide-agedborder/20">
        {sources.map((s, i) => (
          <a
            key={i}
            href={s.url}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-start gap-3 px-4 py-3 hover:bg-ink/5 transition-colors group/link"
          >
            <span className="text-xs font-sans text-ink/30 mt-0.5 tabular-nums w-4 flex-shrink-0">{i + 1}.</span>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-bold uppercase tracking-widest text-ink/50 mb-0.5">{s.source_name}</p>
              <p className="text-sm font-serif text-ink/80 leading-snug line-clamp-2">{s.title}</p>
            </div>
            <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-ink/20 flex-shrink-0 mt-1 group-hover/link:text-accent transition-colors">
              <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/>
            </svg>
          </a>
        ))}
      </div>
    </details>
  );
}
