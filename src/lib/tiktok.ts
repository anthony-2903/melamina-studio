export function parseTikTok(value: string) {
  if (!/^https:\/\//i.test(value.trim())) return null;
  try {
    const url = new URL(value.trim());
    if (url.username || url.password || url.port) return null;
    const web = ["www.tiktok.com", "tiktok.com", "m.tiktok.com"].includes(url.hostname);
    const match = web && url.pathname.match(/^\/@([\w.]{1,30})\/video\/(\d{15,21})\/?$/);
    if (match) {
      const [, author, id] = match;
      return { author, id, url: "https://www.tiktok.com/@" + author + "/video/" + id };
    }
    const short = ["vm.tiktok.com", "vt.tiktok.com"].includes(url.hostname)
      ? /^\/[\w-]{5,32}\/?$/.test(url.pathname)
      : web && /^\/t\/[\w-]{5,32}\/?$/.test(url.pathname);
    return short ? { url: url.origin + url.pathname, id: null, author: null } : null;
  } catch {
    return null;
  }
}

export async function resolveTikTok(value: string) {
  const link = parseTikTok(value);
  if (!link) throw new Error("Pega el enlace de un video de TikTok, no el perfil.");
  if (link.id) return link;
  const res = await fetch("/api/tiktok?url=" + encodeURIComponent(link.url));
  const data = res.ok ? await res.json() as { url?: string } : null;
  const video = parseTikTok(data?.url ?? "");
  if (!video?.id) throw new Error("Abre el video en el navegador y pega el enlace completo con /video/.");
  return video;
}

// The existing portfolio schema has a single media URL. Keep the optional
// Cloudinary attachment in its fragment, never in requests to TikTok.
export function getTikTokAttachment(value: string) {
  if (!parseTikTok(value)?.id) return null;
  const media = new URLSearchParams(new URL(value).hash.slice(1)).get("media");
  if (!media) return null;
  try {
    const url = new URL(media);
    if (url.origin !== "https://res.cloudinary.com" || url.username || url.password) return null;
    const type = url.pathname.match(/^\/[\w-]+\/(image|video)\/upload\/.+/)?.[1];
    if (type !== "image" && type !== "video") return null;
    return { type, src: url.href };
  } catch {
    return null;
  }
}

export function attachTikTokMedia(link: string, src: string) {
  const value = link + "#" + new URLSearchParams({ media: src });
  if (!getTikTokAttachment(value)) throw new Error("Archivo de Cloudinary no válido.");
  return value;
}
