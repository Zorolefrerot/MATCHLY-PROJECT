import { defineConfig } from "vite";
export default defineConfig({
  server: { host: "0.0.0.0", allowedHosts: true },
  preview: { host: "0.0.0.0", allowedHosts: true },
  base: "./",
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.endsWith("/three.core.js")) return "three-core";
          if (id.includes("/node_modules/three/")) return "three-renderer";
        },
      },
    },
  },
});
