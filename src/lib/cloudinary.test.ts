import { describe, expect, it } from "vitest";
import { getOptimizedSrcSet, getOptimizedUrl, getOptimizedVideoUrl, getVideoPosterUrl } from "@/lib/cloudinary";

const video = "https://res.cloudinary.com/demo/video/upload/v1/project.mp4";

describe("cloudinary media helpers", () => {
  it("serves site assets and external images directly", () => {
    const external = "https://example.supabase.co/storage/v1/object/public/img/a%20b.jpg";
    expect(getOptimizedUrl(external, 640)).toBe(external);
    expect(getOptimizedUrl("/assets/logo.png", 300)).toBe("/assets/logo.png");
  });

  it("resizes Cloudinary uploads without fetching them again", () => {
    const src = "https://res.cloudinary.com/demo/image/upload/v1/photo.jpg";
    expect(getOptimizedUrl(src, 480)).toBe(
      "https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,w_480,c_limit/v1/photo.jpg",
    );
  });

  it("creates responsive image candidates", () => {
    expect(getOptimizedSrcSet("/image.webp", [320, 640])).toContain("320w");
  });

  it("encodes spaces so srcset candidates remain valid", () => {
    const srcSet = getOptimizedSrcSet("/materials/highi gloss/sample.webp", [320, 640]);

    expect(srcSet).toContain("highi%20gloss/sample.webp");
    expect(srcSet).not.toContain("highi gloss");
  });

  it("creates an optimized video URL", () => {
    expect(getOptimizedVideoUrl(video, 900)).toContain("q_auto:eco,vc_auto,w_900");
  });

  it("creates a poster from the first video frame", () => {
    expect(getVideoPosterUrl(video, 600)).toContain("so_0");
    expect(getVideoPosterUrl(video, 600)).toMatch(/\.jpg$/);
  });
});
