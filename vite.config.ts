import { defineConfig, loadEnv } from "vite";
import { authorizeUpload } from "./api/cloudinary-signature";
import resolveTikTokLink from "./api/tiktok";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";
import { homeSeo, projectsSeo, servicePages, SITE_URL } from "./src/lib/seoContent";

const publicPages = [homeSeo, projectsSeo, ...servicePages];

function renderSeo(html: string, page: typeof homeSeo) {
  const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  return html
    .replaceAll("__SEO_TITLE__", () => escape(page.title))
    .replaceAll("__SEO_DESCRIPTION__", () => escape(page.description))
    .replaceAll("__SEO_URL__", SITE_URL + page.slug);
}

export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
  },
  plugins: [
    {
      name: "route-seo",
      enforce: "post",
      transformIndexHtml(html, context) {
        if (!context.server) return html;
        const route = context.originalUrl?.split("?")[0];
        return renderSeo(html, publicPages.find(page => page.slug === route) ?? homeSeo);
      },
      generateBundle: {
        order: "post",
        handler(_, bundle) {
          const index = bundle["index.html"];
          if (index?.type !== "asset" || typeof index.source !== "string") {
            this.error("Missing HTML template for public routes");
          }
          const template = index.source;
          index.source = renderSeo(template, homeSeo);
          for (const page of publicPages.slice(1)) {
            this.emitFile({
              type: "asset",
              fileName: page.slug.slice(1) + ".html",
              source: renderSeo(template, page),
            });
          }
        },
      },
    },
    {
      name: "local-media-api",
      configureServer(server) {
        server.middlewares.use("/api/tiktok", (req, res, next) => {
          void resolveTikTokLink(req, res).catch(next);
        });
        const env = loadEnv(mode, process.cwd(), ["VITE_", "CLOUDINARY_"]);
        server.middlewares.use("/api/cloudinary-signature", (req, res, next) => {
          void authorizeUpload(req, {
            status(code) {
              res.statusCode = code;
              res.setHeader("Content-Type", "application/json");
              res.setHeader("Cache-Control", "no-store");
              return { json: body => res.end(JSON.stringify(body)) };
            },
          }, env).catch(next);
        });
      },
    },
    react(),
    mode === "development" && componentTagger(),
  ],

  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      react: path.resolve(__dirname, "node_modules/react"),
      "react-dom": path.resolve(__dirname, "node_modules/react-dom"),
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          react: ["react", "react-dom", "react-router-dom"],
          motion: ["framer-motion"],
          supabase: ["@supabase/supabase-js"],
        },
      },
    },
  },
}));
