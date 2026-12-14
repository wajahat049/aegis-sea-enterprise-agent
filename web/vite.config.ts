import { resolve } from "node:path";
import { defineConfig } from "vite";

export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        chat: resolve(import.meta.dirname, "index.html"),
        voice: resolve(import.meta.dirname, "voice.html"),
        howItWorks: resolve(import.meta.dirname, "how-it-works.html"),
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      "/v1": "http://localhost:3001",
      "/health": "http://localhost:3001",
    },
  },
});
