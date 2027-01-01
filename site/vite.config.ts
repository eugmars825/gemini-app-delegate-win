import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig({
  base: process.env.VITE_BASE_PATH || "./",
  plugins: [react()],
  build: {
    target: "es2020",
    rollupOptions: {
      output: { manualChunks: { motion: ["motion", "animejs"] } },
    },
  },
});
