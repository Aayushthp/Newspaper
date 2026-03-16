"use client";

import { useEffect, useRef, useState } from "react";
import { Volume2, VolumeX } from "lucide-react";

// ── Minimal inline YT types (avoids need for @types/youtube) ──────────────
interface YTPlayerOptions {
  videoId: string;
  playerVars?: Record<string, string | number>;
  events?: {
    onReady?: (event: { target: YTPlayer }) => void;
    onStateChange?: (event: { data: number; target: YTPlayer }) => void;
  };
}

interface YTPlayer {
  playVideo(): void;
  pauseVideo(): void;
  stopVideo(): void;
  mute(): void;
  unMute(): void;
  setVolume(volume: number): void;
  seekTo(seconds: number, allowSeekAhead?: boolean): void;
  destroy(): void;
}

interface YTPlayerConstructor {
  new (el: HTMLElement, options: YTPlayerOptions): YTPlayer;
}

interface YTNamespace {
  Player: YTPlayerConstructor;
  PlayerState: {
    ENDED: number;
    PLAYING: number;
    PAUSED: number;
    BUFFERING: number;
    CUED: number;
  };
}

declare global {
  interface Window {
    YT: YTNamespace;
    onYouTubeIframeAPIReady: () => void;
  }
}
// ─────────────────────────────────────────────────────────────────────────────

interface YouTubePlayerProps {
  videoId: string;
}

// Singleton: track whether the API <script> tag is injected and ready
let apiLoaded = false;
const readyCallbacks: Array<() => void> = [];

function loadYouTubeAPI(cb: () => void) {
  if (apiLoaded) {
    cb();
    return;
  }
  readyCallbacks.push(cb);
  if (document.getElementById("yt-iframe-api-script")) return;

  const tag = document.createElement("script");
  tag.id = "yt-iframe-api-script";
  tag.src = "https://www.youtube.com/iframe_api";
  document.head.appendChild(tag);

  window.onYouTubeIframeAPIReady = () => {
    apiLoaded = true;
    readyCallbacks.forEach((fn) => fn());
    readyCallbacks.length = 0;
  };
}

export default function YouTubePlayer({ videoId }: YouTubePlayerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YTPlayer | null>(null);
  const [isMuted, setIsMuted] = useState(true);
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    let player: YTPlayer;

    loadYouTubeAPI(() => {
      if (!containerRef.current) return;

      player = new window.YT.Player(containerRef.current, {
        videoId,
        playerVars: {
          autoplay: 1,
          mute: 1,
          controls: 0,
          loop: 1,
          playlist: videoId,
          modestbranding: 1,
          rel: 0,
          playsinline: 1,
          iv_load_policy: 3,
          disablekb: 1,
        },
        events: {
          onReady: (event) => {
            // Store the player instance immediately on ready
            playerRef.current = event.target;
            event.target.mute();
            event.target.playVideo();
            setIsMuted(true);
            setIsReady(true);
          },
          onStateChange: (event) => {
            if (event.data === 0) {
              event.target.seekTo(0, true);
              event.target.playVideo();
            }
          },
        },
      });

      // Also assign immediately (before onReady fires) so toggleMute works right away
      playerRef.current = player;
    });

    return () => {
      playerRef.current?.destroy();
      playerRef.current = null;
    };
  }, [videoId]);

  const toggleMute = () => {
    const p = playerRef.current;
    if (!p) return;
    if (isMuted) {
      p.unMute();
      p.setVolume(80);
    } else {
      p.mute();
    }
    setIsMuted(!isMuted);
  };

  return (
    <div className="relative w-full aspect-video bg-ink overflow-hidden group">
      {/* YouTube IFrame target div — the API replaces this with an <iframe> */}
      <div ref={containerRef} className="absolute inset-0 w-full h-full" />

      {/* Cinematic bottom fade – blends video into the article below */}
      <div className="absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-[var(--color-paper)] to-transparent pointer-events-none z-10" />

      {/* Top vignette */}
      <div className="absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-black/40 to-transparent pointer-events-none z-10" />

      {/* Floating Mute / Unmute toggle — always visible, glows on hover */}
      <button
        onClick={toggleMute}
        className={[
          "absolute bottom-4 right-4 z-20",
          "flex items-center gap-2 px-3 py-2 rounded-full",
          "text-xs font-sans font-bold uppercase tracking-widest",
          "border backdrop-blur-md shadow-lg",
          "transition-all duration-200 ease-in-out",
          "hover:scale-105 active:scale-95",
          isMuted
            ? "bg-black/60 border-white/20 text-white opacity-70 hover:opacity-100"
            : "bg-white/90 border-white text-black opacity-90 hover:opacity-100 ring-2 ring-white/50",
          !isReady ? "pointer-events-none opacity-30" : "",
        ].join(" ")}
        aria-label={isMuted ? "Unmute video" : "Mute video"}
        title={isMuted ? "Click to unmute" : "Click to mute"}
      >
        {isMuted ? <VolumeX size={13} /> : <Volume2 size={13} />}
        <span>{isMuted ? "Unmute" : "Mute"}</span>
      </button>

      {/* Loading shimmer */}
      {!isReady && (
        <div className="absolute inset-0 bg-ink/80 animate-pulse z-0" />
      )}
    </div>
  );
}
