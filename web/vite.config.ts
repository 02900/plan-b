import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// `pnpm dev` serves the page with hot reload and sends API and media requests to the server
// started with `pnpm serve`. The proxy speaks to it as its own page would: its Host and its
// Origin, or the server refuses the request.
const server = `http://127.0.0.1:${process.env.PORT ?? 4320}`;
const proxy = {
  target: server,
  changeOrigin: true,
  configure: (p: { on: (event: "proxyReq", fn: (req: { setHeader: (k: string, v: string) => void; getHeader: (k: string) => unknown }) => void) => void }) =>
    p.on("proxyReq", (req) => {
      if (req.getHeader("origin")) req.setHeader("origin", server);
    }),
};

export default defineConfig({
  root: import.meta.dirname,
  plugins: [react(), tailwindcss()],
  build: { outDir: "dist", emptyOutDir: true, chunkSizeWarningLimit: 1500 },
  server: { proxy: { "/api": proxy, "/media": proxy } },
});
