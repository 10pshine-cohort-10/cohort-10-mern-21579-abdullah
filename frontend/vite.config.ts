import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const backendTarget = "http://localhost:3000";

export default defineConfig({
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
