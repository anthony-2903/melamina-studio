import { createHash } from "node:crypto";

export async function authorizeUpload(
  request: { method?: string; headers: Record<string, string | string[] | undefined> },
  response: { status: (code: number) => { json: (body: unknown) => void } },
  env: Record<string, string | undefined>,
  developmentPreset?: string,
) {
  const {
    VITE_CLOUDINARY_CLOUD_NAME: CLOUD_NAME,
    VITE_CLOUDINARY_API_KEY: API_KEY,
    CLOUDINARY_API_SECRET: API_SECRET,
    VITE_SUPABASE_URL: SUPABASE_URL,
    VITE_SUPABASE_ANON_KEY: SUPABASE_ANON_KEY,
  } = env;
  if (request.method !== "POST") {
    response.status(405).json({ error: "Method not allowed" });
    return;
  }

  if (!CLOUD_NAME || ((!API_KEY || !API_SECRET) && !developmentPreset) || !SUPABASE_URL || !SUPABASE_ANON_KEY) {
    response.status(500).json({ error: "Cloudinary is not configured" });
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

  if (!API_KEY || !API_SECRET) {
    response.status(200).json({ cloudName: CLOUD_NAME, uploadPreset: developmentPreset });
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
