import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["favicon.ico"],
      manifest: {
        name: "OmniSign",
        short_name: "OmniSign",
        description: "Real-time text and sign translation with avatar output",
        theme_color: "#0f3d6e",
        background_color: "#f3efe4",
        display: "standalone",
        start_url: "/",
        icons: []
      }
    })
  ],
  server: {
    host: "0.0.0.0",
    port: 5173
  }
});
