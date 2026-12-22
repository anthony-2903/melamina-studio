import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { useMediaPreferences } from "@/hooks/use-media-preferences";
import TikTokIcon from "@/components/icons/TikTokIcon";
import { parseTikTok } from "@/lib/tiktok";

export function TikTokCover({ url }: { url: string }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 bg-gradient-to-br from-[#88745e] via-[#413b36] to-[#201e1c] pb-20 text-white">
      <span className="flex items-center gap-2 text-sm font-semibold"><TikTokIcon /> TikTok</span>
      <span className="rounded-full border border-white/50 bg-white/15 p-5 transition-transform group-hover:scale-110">
        <Play className="ml-1 fill-current" />
      </span>
      <span className="text-sm">@{parseTikTok(url)?.author}</span>
    </div>
  );
}

export function TikTokPreview({ url, title, paused }: { url: string; title: string; paused: boolean }) {
  const container = useRef<HTMLDivElement>(null);
  const [loaded, setLoaded] = useState(false);
  const [visible, setVisible] = useState(false);
  const { reduceMotion, saveData } = useMediaPreferences();

  useEffect(() => {
    if (reduceMotion || saveData || !container.current) return;
    if (!window.IntersectionObserver) {
      setLoaded(true);
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => {
      const inView = Boolean(entry && entry.intersectionRatio >= 0.25);
      if (inView) setLoaded(true);
      setVisible(inView);
    }, { threshold: 0.25 });
    observer.observe(container.current);
    return () => observer.disconnect();
  }, [reduceMotion, saveData]);

  return (
    <div ref={container} className="h-full w-full" aria-hidden="true">
      {loaded && !reduceMotion && !saveData
        ? <TikTokPlayer url={url} title={title} preview active={visible && !paused} />
        : <TikTokCover url={url} />}
    </div>
  );
}

const origin = "https://www.tiktok.com";
let limitedUntil = 0;

function send(player: HTMLIFrameElement | null, type: "play" | "pause" | "mute") {
  player?.contentWindow?.postMessage({ "x-tiktok-player": true, type }, origin);
}

export function TikTokPlayer({ url, title, preview = false, active = true }: {
  url: string; title: string; preview?: boolean; active?: boolean;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [playing, setPlaying] = useState(false);
  const [failure, setFailure] = useState(() => Date.now() < limitedUntil ? "limited" : "");
  const { reduceMotion } = useMediaPreferences();
  const video = parseTikTok(url);
  const autoplay = active && !reduceMotion;
  useEffect(() => {
    if (failure) return;
    const sync = () => {
      if (autoplay && !document.hidden) {
        send(frame.current, "mute");
        send(frame.current, "play");
      } else {
        send(frame.current, "pause");
      }
    };
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== origin || event.source !== frame.current?.contentWindow ||
          !event.data?.["x-tiktok-player"]) return;
      const { type, value } = event.data;
      if (type === "onPlayerReady") sync();
      if (type === "onStateChange") setPlaying(value === 1 || value === 3);
      if (type === "onPlayerError") {
        if (value?.errorCode === 2005 || value?.errorType === "TOO_MANY_REQUESTS") {
          limitedUntil = Date.now() + 60_000;
          setFailure("limited");
        } else if (value?.errorType !== "AUTOPLAY_ERROR") {
          setFailure("unavailable");
        }
      }
    };
    window.addEventListener("message", onMessage);
    document.addEventListener("visibilitychange", sync);
    sync();
    return () => {
      window.removeEventListener("message", onMessage);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [autoplay, failure]);

  if (!video?.id) return null;
  if (failure) return (
    <div role="status" className="flex h-full flex-col items-center justify-center gap-4 bg-[#413b36] px-6 pb-16 text-center text-white">
      <TikTokIcon size={32} />
      <p className="max-w-xs text-sm">{failure === "limited"
        ? "TikTok limitó temporalmente la reproducción. Inténtalo más tarde."
        : "Este video no está disponible en TikTok."}</p>
      {!preview && <button type="button" className="rounded-full border px-4 py-2" onClick={() => setFailure("")}>Reintentar</button>}
    </div>
  );
  return (
    <div className="relative h-full w-full bg-black">
      <iframe
        ref={frame}
        className="pointer-events-none h-full w-full border-0"
        tabIndex={-1}
        title={(preview ? "Portada · " : "TikTok · ") + title}
        src={origin + "/player/v1/" + video.id + "?autoplay=" + (reduceMotion ? 0 : 1) + "&loop=1&force_muted=1&controls=0"}
        allow="autoplay"
        sandbox="allow-scripts allow-same-origin"
      />
      {!preview && (
        <button type="button" aria-label={playing ? "Pausar video" : "Reproducir video"}
          className="absolute bottom-5 left-1/2 -translate-x-1/2 rounded-full bg-black/70 p-3 text-white"
          onClick={() => send(frame.current, playing ? "pause" : "play")}>
          {playing ? <Pause /> : <Play />}
        </button>
      )}
    </div>
  );
}
