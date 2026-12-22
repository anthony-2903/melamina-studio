import { afterEach, expect, it, vi } from "vitest";
import { authorizeUpload } from "./cloudinary-signature";

const env = {
  VITE_SUPABASE_URL: "https://example.test",
  VITE_SUPABASE_ANON_KEY: "public",
  VITE_CLOUDINARY_CLOUD_NAME: "demo",
};

async function request(valid: boolean, preset?: string, keys = {}) {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: valid }));
  const json = vi.fn();
  const status = vi.fn(() => ({ json }));
  await authorizeUpload(
    { method: "POST", headers: { authorization: "Bearer test" } },
    { status }, { ...env, VITE_CLOUDINARY_UPLOAD_PRESET: preset, ...keys },
  );
  return { status, json };
}

afterEach(() => { vi.unstubAllGlobals(); });

it("requires a valid session even in development", async () => {
  const { status } = await request(false, "local");
  expect(status).toHaveBeenCalledWith(401);
});

it("allows the explicitly configured development preset", async () => {
  const { json } = await request(true, "local");
  expect(json).toHaveBeenCalledWith({ cloudName: "demo", uploadPreset: "local" });
});

it("accepts a server-configured preset after verifying the session", async () => {
  const { json } = await request(true, undefined, { CLOUDINARY_UPLOAD_PRESET: "portfolio" });
  expect(json).toHaveBeenCalledWith({ cloudName: "demo", uploadPreset: "portfolio" });
});

it("fails closed without signing keys or a preset", async () => {
  const { status } = await request(true);
  expect(status).toHaveBeenCalledWith(500);
});

it("prefers signed uploads when keys are available", async () => {
  const { json } = await request(true, "local", {
    VITE_CLOUDINARY_API_KEY: "key", CLOUDINARY_API_SECRET: "secret",
  });
  expect(json).toHaveBeenCalledWith({
    cloudName: "demo", apiKey: "key", folder: "husheniid/portfolio",
    signature: expect.any(String), timestamp: expect.any(Number),
  });
});
