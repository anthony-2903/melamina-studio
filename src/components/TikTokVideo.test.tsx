import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { TikTokPlayer, VideoCover } from "./TikTokVideo";
import { afterEach, expect, it, vi } from "vitest";
import AdminPortfolio from "@/components/admin/AdminPortfolio";
import Portfolio from "@/components/Portfolio";
import { attachTikTokMedia, getTikTokAttachment, parseTikTok, resolveTikTok } from "@/lib/tiktok";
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
  const preview = await screen.findByText("Probar enlace de TikTok", {}, { timeout: 3000 });
  expect(document.querySelector("iframe")).toBeNull();
  fireEvent.click(preview);
  expect(screen.getByTitle("TikTok · Vista previa")).toBeInTheDocument();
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

it("only loads a video inside the open dialog, even across gallery switches", async () => {
  render(<Portfolio />);
  await screen.findByLabelText("Reproducir TikTok de Cocina");
  fireEvent.click(screen.getByText("Galería"));
  const card = await screen.findByLabelText("Reproducir TikTok de Cocina");
  expect(card.querySelector("img")).toBeInTheDocument();
  expect(document.querySelector("iframe,video")).toBeNull();
  fireEvent.click(card);
  const player = screen.getByTitle("TikTok · Cocina") as HTMLIFrameElement;
  expect(player.src).toContain("autoplay=1&loop=1&force_muted=1");
  expect(document.querySelectorAll("iframe")).toHaveLength(1);
  expect(document.querySelector('a[href*="tiktok.com"]')).toBeNull();
  const send = vi.spyOn(player.contentWindow!, "postMessage");
  fireEvent(window, new MessageEvent("message", {
    source: player.contentWindow, origin: "https://www.tiktok.com",
    data: { "x-tiktok-player": true, type: "onPlayerReady" },
  }));
  expect(send).toHaveBeenLastCalledWith({ "x-tiktok-player": true, type: "play" }, "https://www.tiktok.com");
  send.mockClear();
  fireEvent.click(screen.getByLabelText("Reproducir video"));
  expect(send).toHaveBeenCalledWith({ "x-tiktok-player": true, type: "play" }, "https://www.tiktok.com");
  fireEvent.click(screen.getByLabelText("Cerrar detalles del proyecto"));
  await waitFor(() => expect(document.querySelector("iframe,video")).toBeNull());
});

it("uses the attached original first and switches to TikTok on media failure", () => {
  const original = "https://res.cloudinary.com/demo/video/upload/v1/file.mp4";
  const saved = attachTikTokMedia(url, original);
  expect(getTikTokAttachment(saved)?.src).toBe(original);
  expect(parseTikTok(saved)?.url).toBe(url);
  render(<><VideoCover url={saved} /><TikTokPlayer url={saved} title="Sala" /></>);
  expect(document.querySelector("img")?.src).toContain("file.jpg");
  expect(document.querySelector("iframe")).toBeNull();
  const video = screen.getByLabelText("Sala");
  expect(video).toHaveAttribute("src", original);
  fireEvent.error(video);
  expect(screen.getByTitle("TikTok · Sala")).toBeInTheDocument();
});

it("uses a custom cover without loading a player or accepting unrelated hosts", () => {
  const cover = "https://res.cloudinary.com/demo/image/upload/v1/file.jpg";
  render(<VideoCover url={attachTikTokMedia(url, cover)} />);
  expect(document.querySelector("img")?.src).toBe(cover);
  expect(document.querySelector("iframe,video")).toBeNull();
  expect(() => attachTikTokMedia(url, "https://example.org/demo/image/upload/file.jpg")).toThrow();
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
  fireEvent.click(card);
  const frame = await screen.findByTitle("TikTok · Cocina") as HTMLIFrameElement;
  fireEvent(window, new MessageEvent("message", {
    source: frame.contentWindow, origin: "https://www.tiktok.com",
    data: { "x-tiktok-player": true, type: "onPlayerError", value: { errorCode: 2005 } },
  }));
  expect(screen.getByText(/limitado temporalmente/)).toBeInTheDocument();
  expect(document.querySelector("iframe")).toBeNull();
  const other = render(<TikTokPlayer url="https://www.tiktok.com/@husheniid/video/7371631379618090245" title="Tienda" />);
  expect(screen.getByTitle("TikTok · Tienda")).toBeInTheDocument();
  other.unmount();
  fireEvent.click(screen.getByText("Reintentar"));
  expect(screen.getByTitle("TikTok · Cocina")).toBeInTheDocument();
});
