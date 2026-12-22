import { createHash } from "node:crypto";
import { defaultSupabaseUrl, defaultSupabaseAnonKey } from "../src/lib/supabaseDefaults.js";

export async function authorizeUpload(
  request: { method?: string; headers: Record<string, string | string[] | undefined> },
  response: { status: (code: number) => { json: (body: unknown) => void } },
  env: Record<string, string | undefined>,
) {
  const {
    VITE_CLOUDINARY_API_KEY: API_KEY,
    CLOUDINARY_API_SECRET: API_SECRET,
  } = env;
  const SUPABASE_URL = env.VITE_SUPABASE_URL || defaultSupabaseUrl;
  const SUPABASE_ANON_KEY = env.VITE_SUPABASE_ANON_KEY || defaultSupabaseAnonKey;
  // Only use the site's existing public upload configuration for its own production project.
  const siteDefaults = env.VERCEL_ENV === "production" && SUPABASE_URL === defaultSupabaseUrl;
  const CLOUD_NAME = env.VITE_CLOUDINARY_CLOUD_NAME || env.CLOUDINARY_CLOUD_NAME ||
    (siteDefaults ? "dsueag1er" : undefined);
  const uploadPreset = env.CLOUDINARY_UPLOAD_PRESET || env.VITE_CLOUDINARY_UPLOAD_PRESET ||
    (siteDefaults && CLOUD_NAME === "dsueag1er" && !API_KEY && !API_SECRET ? "melamina_unsigned" : undefined);
  const signed = Boolean(API_KEY && API_SECRET);
  if (request.method !== "POST") {
    response.status(405).json({ error: "Method not allowed" });
    return;
  }

  if (!CLOUD_NAME || (!signed && !uploadPreset)) {
    response.status(500).json({ error: !CLOUD_NAME ? "Missing Cloudinary cloud name" : "Missing Cloudinary keys or preset" });
    return;
  }

  const authorization = request.headers.authorization;
  if (typeof authorization !== "string" || !authorization.startsWith("Bearer ")) {
    response.status(401).json({ error: "Unauthorized" });
    return;
  }

  const userResponse = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: SUPABASE_ANON_KEY, authorization },
  }).catch(() => null);
  if (!userResponse) {
    response.status(502).json({ error: "Supabase unavailable" });
    return;
  }
  if (!userResponse.ok) {
    response.status(401).json({ error: "Unauthorized" });
    return;
  }

  if (!signed) {
    response.status(200).json({ cloudName: CLOUD_NAME, uploadPreset });
    return;
  }

  const timestamp = Math.floor(Date.now() / 1000);
  const folder = "husheniid/portfolio";
  const signature = createHash("sha1")
    .update(`folder=${folder}&timestamp=${timestamp}${API_SECRET}`)
    .digest("hex");

  response.status(200).json({
    apiKey: API_KEY,
    cloudName: CLOUD_NAME,
    folder,
    signature,
    timestamp,
  });
}

export default function handler(
  request: Parameters<typeof authorizeUpload>[0],
  response: Parameters<typeof authorizeUpload>[1],
) {
  return authorizeUpload(request, response, process.env);
}
