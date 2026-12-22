import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { TikTokPreview } from "./TikTokVideo";
import { afterEach, expect, it, vi } from "vitest";
import AdminPortfolio from "@/components/admin/AdminPortfolio";
import Portfolio from "@/components/Portfolio";
import { parseTikTok, resolveTikTok } from "@/lib/tiktok";
import { uploadToCloudinary } from "@/lib/uploadToCloudinary";

const { insert, url } = vi.hoisted(() => ({
  insert: vi.fn().mockResolvedValue({ error: null }),
  url: "https://www.tiktok.com/@scout2015/video/6718335390845095173",
}));

vi.mock("@/lib/supabaseClient", () => ({
  supabase: { from: () => ({
    insert,
    select: () => ({ order: async () => ({ data: [] }) }),
  }) },
}));
vi.mock("@/lib/uploadToCloudinary", () => ({ uploadToCloudinary: vi.fn() }));
vi.mock("@/hooks/use-media-preferences", () => ({
  useMediaPreferences: () => ({ isMobile: true, reduceMotion: false }),
}));
vi.mock("@/lib/portfolio", () => ({
  PORTFOLIO_PAGE_SIZE: 12,
  fetchCategories: async () => [],
  fetchPortfolioPage: async () => [{ id: "1", title: "Cocina", image_url: url, media_type: "video" }],
}));

afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });

it("saves only the canonical TikTok link without uploading a file", async () => {
  render(<AdminPortfolio />);
  fireEvent.change(screen.getByLabelText("Título del proyecto"), { target: { value: "Cocina" } });
  fireEvent.click(screen.getByText("Enlace de TikTok"));
  fireEvent.change(screen.getByLabelText("Enlace del video público"), { target: { value: url + "?lang=es" } });
  await screen.findByTitle("TikTok · Vista previa", {}, { timeout: 3000 });
  fireEvent.click(screen.getByText("Publicar Proyecto"));
  await waitFor(() => expect(insert).toHaveBeenCalledWith(expect.objectContaining({
    image_url: url, media_type: "video", cloudinary_public_id: null,
  })));
  expect(uploadToCloudinary).not.toHaveBeenCalled();
});

it("still uploads files through Cloudinary", async () => {
  vi.stubGlobal("URL", class extends URL { static createObjectURL() { return "blob:test"; } static revokeObjectURL() {} });
  vi.mocked(uploadToCloudinary).mockResolvedValueOnce({
    secureUrl: "https://example.org/photo.jpg", mediaType: "image", publicId: "test",
    width: 20, height: 20, duration: null,
  });
  render(<AdminPortfolio />);
  fireEvent.change(screen.getByLabelText("Título del proyecto"), { target: { value: "Cocina" } });
  const file = new File(["test"], "photo.jpg", { type: "image/jpeg" });
  fireEvent.change(screen.getByLabelText("Seleccionar imagen o video del proyecto"), { target: { files: [file] } });
  fireEvent.click(screen.getByText("Publicar Proyecto"));
  await waitFor(() => expect(insert).toHaveBeenCalledWith(expect.objectContaining({ media_type: "image" })));
});

it("autoplays muted inline and keeps playback inside the project", async () => {
  render(<Portfolio />);
  const card = await screen.findByLabelText("Reproducir TikTok de Cocina");
  const preview = await screen.findByTitle("Portada · Cocina");
  expect(preview).toHaveAttribute("allow", "autoplay");
  expect(preview).toHaveAttribute("src", expect.stringContaining("autoplay=1&loop=1&force_muted=1"));
  fireEvent.click(card);
  const player = screen.getByTitle("TikTok · Cocina") as HTMLIFrameElement;
  expect(player.src).toBe(preview.getAttribute("src"));
  expect(document.querySelector('a[href*="tiktok.com"]')).toBeNull();
  const send = vi.spyOn(player.contentWindow!, "postMessage");
  fireEvent.click(screen.getByLabelText("Reproducir video"));
  expect(send).toHaveBeenCalledWith({ "x-tiktok-player": true, type: "play" }, "https://www.tiktok.com");
  fireEvent.click(screen.getByLabelText("Cerrar detalles del proyecto"));
  await waitFor(() => expect(player).not.toBeInTheDocument());
  expect(await screen.findByTitle("Portada · Cocina")).toBe(preview);
});

it("pauses offscreen and reuses the same iframe on the next carousel pass", () => {
  let change: (ratio: number) => void;
  vi.stubGlobal("IntersectionObserver", class {
    constructor(callback: (entries: { intersectionRatio: number }[]) => void) {
      change = ratio => callback([{ intersectionRatio: ratio }]);
    }
    observe() {}
    disconnect() {}
  });
  render(<TikTokPreview url={url} title="Sala" paused={false} />);
  expect(document.querySelector("iframe")).toBeNull();
  act(() => change(1));
  const frame = screen.getByTitle("Portada · Sala") as HTMLIFrameElement;
  const send = vi.spyOn(frame.contentWindow!, "postMessage");
  act(() => change(0));
  expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ type: "pause" }), "https://www.tiktok.com");
  act(() => change(1));
  expect(screen.getByTitle("Portada · Sala")).toBe(frame);
  expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ type: "play" }), "https://www.tiktok.com");
});

it("accepts short links and rejects unrelated URLs", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ url }) }));
  expect((await resolveTikTok("https://vm.tiktok.com/ABC123/")).url).toBe(url);
  expect(parseTikTok(url.replace("tiktok.com", "tiktok.com.example.org"))).toBeNull();
  expect(parseTikTok("https://www.tiktok.com/@scout2015")).toBeNull();
  expect(parseTikTok("https://vt.tiktok.com/ABC123/")?.url).toBeTruthy();
});

it("handles TikTok rate limits and offers a manual retry within the page", async () => {
  render(<Portfolio />);
  const card = await screen.findByLabelText("Reproducir TikTok de Cocina");
  const frame = await screen.findByTitle("Portada · Cocina") as HTMLIFrameElement;
  fireEvent(window, new MessageEvent("message", {
    source: frame.contentWindow, origin: "https://www.tiktok.com",
    data: { "x-tiktok-player": true, type: "onPlayerError", value: { errorCode: 2005 } },
  }));
  expect(screen.getByText(/TikTok limitó/)).toBeInTheDocument();
  fireEvent.click(card);
  expect(document.querySelector("iframe")).toBeNull();
  fireEvent.click(screen.getByText("Reintentar"));
  expect(screen.getByTitle("TikTok · Cocina")).toBeInTheDocument();
});
