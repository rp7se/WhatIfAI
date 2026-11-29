import "dotenv/config";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export const apiProxy={target:`http://127.0.0.1:${Number(process.env.PORT || 3001)}`,changeOrigin:false};
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: { "/api": apiProxy },
  },
  build: {
    rollupOptions: {
      output: { manualChunks: { phaser: ["phaser"], charts: ["recharts"] } },
    },
  },
});
