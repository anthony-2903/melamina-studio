import { defineConfig, loadEnv } from "vite";
import { authorizeUpload } from "./api/cloudinary-signature";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";

export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
  },
  plugins: [
    {
      name: "local-cloudinary-signature",
      configureServer(server) {
        const env = loadEnv(mode, process.cwd(), ["VITE_", "CLOUDINARY_"]);
        server.middlewares.use("/api/cloudinary-signature", (req, res, next) => {
          void authorizeUpload(req, {
            status(code) {
              res.statusCode = code;
              res.setHeader("Content-Type", "application/json");
              res.setHeader("Cache-Control", "no-store");
              return { json: body => res.end(JSON.stringify(body)) };
            },
          }, env, env.VITE_CLOUDINARY_UPLOAD_PRESET).catch(next);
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
