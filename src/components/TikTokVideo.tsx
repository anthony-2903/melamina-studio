import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { useMediaPreferences } from "@/hooks/use-media-preferences";
import { getVideoPosterUrl } from "@/lib/cloudinary";
import { getTikTokAttachment, parseTikTok } from "@/lib/tiktok";

export function VideoCover({ url }: { url: string }) {
  const [broken, setBroken] = useState(false);
  const media = getTikTokAttachment(url);
  const poster = media?.type === "image" ? media.src : getVideoPosterUrl(media?.src ?? url);
  return (
    <div aria-hidden="true" className="relative flex h-full w-full items-center justify-center bg-[#413b36]">
      <img src={poster && !broken ? poster : "/og-image.webp"} alt="" loading="lazy" decoding="async"
        onError={() => setBroken(true)} className="absolute inset-0 h-full w-full object-cover" />
      <span className="relative z-10 rounded-full border border-white/70 bg-black/45 p-5 text-white shadow-lg transition-transform group-hover:scale-110">
        <Play className="ml-1 fill-current" />
      </span>
    </div>
  );
}

const origin = "https://www.tiktok.com";
const limitedUntil = new Map<string, number>();

function send(player: HTMLIFrameElement | null, type: "play" | "pause" | "mute") {
  player?.contentWindow?.postMessage({ "x-tiktok-player": true, type }, origin);
}

type PlayerProps = { url: string; title: string };

export function TikTokPlayer({ url, title }: PlayerProps) {
  const [failedCopy, setFailedCopy] = useState(false);
  const media = getTikTokAttachment(url);
  const { reduceMotion } = useMediaPreferences();
  if (media?.type === "video" && !failedCopy) {
    return (
      <video className="h-full w-full bg-black object-contain" src={media.src} aria-label={title}
        poster={getVideoPosterUrl(media.src)} autoPlay={!reduceMotion} playsInline controls muted loop
        onError={() => setFailedCopy(true)} />
    );
  }
  return <EmbeddedPlayer key={url} url={url} title={title} />;
}

function EmbeddedPlayer({ url, title }: PlayerProps) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [playing, setPlaying] = useState(false);
  const videoId = parseTikTok(url)?.id ?? "";
  const [failure, setFailure] = useState(() => Date.now() < (limitedUntil.get(videoId) ?? 0) ? "limited" : "");
  const [ready, setReady] = useState(false);
  const { reduceMotion } = useMediaPreferences();
  useEffect(() => {
    if (failure) return;
    const timeout = window.setTimeout(() => setFailure("timeout"), 18000);
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== origin || event.source !== frame.current?.contentWindow ||
          !event.data?.["x-tiktok-player"]) return;
      const { type, value } = event.data;
      if (type === "onPlayerReady" || type === "onStateChange") {
        window.clearTimeout(timeout);
        setReady(true);
      }
      if (type === "onPlayerReady" && !reduceMotion && !document.hidden) {
        send(frame.current, "mute");
        send(frame.current, "play");
      }
      if (type === "onStateChange") {
        if (value === 1) limitedUntil.delete(videoId);
        setPlaying(value === 1);
      }
      if (type === "onPlayerError") {
        if (value?.errorCode === 2005 || value?.errorType === "TOO_MANY_REQUESTS") {
          limitedUntil.set(videoId, Date.now() + 60_000);
          setFailure("limited");
        } else if (value?.errorType === "AUTOPLAY_ERROR" || value?.errorCode === 3002) {
          window.clearTimeout(timeout);
          setReady(true);
          setPlaying(false);
        } else {
          setFailure("unavailable");
        }
      }
    };
    const pauseWhenHidden = () => { if (document.hidden) send(frame.current, "pause"); };
    window.addEventListener("message", onMessage);
    document.addEventListener("visibilitychange", pauseWhenHidden);
    return () => {
      window.clearTimeout(timeout);
      window.removeEventListener("message", onMessage);
      document.removeEventListener("visibilitychange", pauseWhenHidden);
    };
  }, [failure, reduceMotion, videoId]);

  if (!videoId) return null;
  if (failure) return (
    <div role="status" className="relative h-full w-full bg-black text-white">
      <VideoCover url={url} />
      <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-4 bg-black/80 p-6 text-center">
        <p>{failure === "limited" ? "TikTok ha limitado temporalmente este video." : "El video no está disponible en este momento."}</p>
        <button type="button" className="rounded-full border px-4 py-2" onClick={() => {
          setReady(false);
          setPlaying(false);
          setFailure("");
        }}>Reintentar</button>
      </div>
    </div>
  );
  return (
    <div className="relative h-full w-full bg-black">
      <iframe
        ref={frame}
        className="pointer-events-none h-full w-full border-0"
        tabIndex={-1}
        title={"TikTok · " + title}
        src={origin + "/player/v1/" + videoId + "?autoplay=" + (reduceMotion ? 0 : 1) + "&loop=1&force_muted=1&controls=0"}
        allow="autoplay"
        sandbox="allow-scripts allow-same-origin"
        onError={() => setFailure("unavailable")}
      />
      {!ready && <span role="status" className="absolute inset-0 grid place-items-center bg-black text-white">Cargando video…</span>}
      <button type="button" aria-label={playing ? "Pausar video" : "Reproducir video"}
        className="absolute bottom-5 left-1/2 -translate-x-1/2 rounded-full bg-black/70 p-3 text-white"
        onClick={() => send(frame.current, playing ? "pause" : "play")}>
        {playing ? <Pause /> : <Play />}
      </button>
    </div>
  );
}
