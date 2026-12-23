import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const backendTarget = "http://localhost:3000";
const localCacheDirectory = fileURLToPath(
  new URL("./node_modules/.vite", import.meta.url),
);

export default defineConfig({
  cacheDir: localCacheDirectory,
  plugins: [react()],
  server: {
    proxy: {
      "/api": {
        target: backendTarget,
        changeOrigin: true,
      },
      "/socket.io": {
        target: backendTarget,
        ws: true,
      },
    },
  },
});
