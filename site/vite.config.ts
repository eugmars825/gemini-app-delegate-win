import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig({
  base: "/gemini-app-delegate-win/",
  plugins: [react()],
  build: {
    target: "es2020",
    rollupOptions: {
      output: { manualChunks: { three: ["three"], motion: ["motion", "animejs", "ola"] } },
    },
  },
});
