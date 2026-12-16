import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { attachStudio } from "./engine/derstu/server.mjs";

const local = { host: "127.0.0.1", port: 4317, cors: false };
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: "derstu-local-engine",
      configureServer: attachStudio,
      configurePreviewServer: attachStudio,
    },
  ],
  server: { ...local, fs: { strict: true, allow: [process.cwd()] } },
  preview: local,
  optimizeDeps: {
    include: [
      "react",
      "react-dom/client",
      "react/jsx-runtime",
      "@remotion/player",
      "remotion",
      "@radix-ui/react-dialog",
      "zustand",
    ],
  },
});
