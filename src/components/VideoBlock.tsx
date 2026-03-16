"use client";

import nextDynamic from "next/dynamic";

// Dynamically loaded only on client — avoids SSR issues with window.YT
const YouTubePlayer = nextDynamic(() => import("@/components/YouTubePlayer"), {
  ssr: false,
  loading: () => (
    <div className="w-full aspect-video bg-ink/10 animate-pulse" />
  ),
});

export default function VideoBlock({ videoId }: { videoId: string }) {
  return <YouTubePlayer videoId={videoId} />;
}
