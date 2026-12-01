import { defineConfig } from "vite";

// The picker: built into dist/picker and served by the local server; `npx vite` runs it with live reload.
export default defineConfig({
  root: "src/picker",
  build: { outDir: "../../dist/picker", emptyOutDir: true },
  server: {
    port: 5171,
    proxy: { "/api": "http://127.0.0.1:5170", "/media": "http://127.0.0.1:5170" },
  },
});
