import react from "@vitejs/plugin-react";
import path from "node:path";
import { defineConfig } from "vite";

/** The engine repository: the app imports its domain contracts and brand tokens from ../src. */
const repoRoot = path.resolve(import.meta.dirname, "..");

export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  resolve: { alias: { "@engine": path.join(repoRoot, "src") } },
  server: {
    port: 1420,
    strictPort: true,
    fs: { allow: [repoRoot] },
    watch: { ignored: ["**/src-tauri/**"] },
  },
  build: { target: "chrome120", outDir: "dist", emptyOutDir: true },
});
