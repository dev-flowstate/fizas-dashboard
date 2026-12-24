import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// "npm run dev" serves the built app and the Worker together on 5183.
// "npm run dev:ui" adds instant reloads on 5184 and passes API calls to that Worker.
const worker = "http://localhost:5183";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { port: 5184, strictPort: true, proxy: { "/api": { target: worker, changeOrigin: true, headers: { origin: worker } } } },
});
