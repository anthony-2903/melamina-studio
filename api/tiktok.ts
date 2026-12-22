import type { IncomingMessage, ServerResponse } from "node:http";
import { parseTikTok } from "../src/lib/tiktok.js";

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  if (req.method !== "GET") return res.writeHead(405).end();
  const value = new URL(req.url ?? "/", "https://localhost").searchParams.get("url");
  let link = parseTikTok(value ?? "");
  if (!link || link.id) return res.writeHead(400).end();

  // Only follow redirects to recognized TikTok paths. Never fetch the destination video.
  const signal = AbortSignal.timeout(6000);
  try {
    for (let i = 0; i < 3 && link; i++) {
      const response = await fetch(link.url, { redirect: "manual", signal });
      const location = response.headers.get("location");
      await response.body?.cancel();
      if (!location || response.status < 300 || response.status >= 400) break;
      link = parseTikTok(new URL(location, link.url).href);
      if (link?.id) {
        res.setHeader("Content-Type", "application/json");
        res.setHeader("Cache-Control", "public, max-age=3600");
        return res.end(JSON.stringify({ url: link.url }));
      }
    }
  } catch {
    return res.writeHead(502).end();
  }
  return res.writeHead(422).end();
}
