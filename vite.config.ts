import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => {
  // Read PORT from .env too, so moving the API port (PORT=3002) keeps the proxy working
  const env = { ...loadEnv(mode, process.cwd(), ""), ...process.env };
  const apiPort = Number(env.PORT) || 3001;

  return {
    plugins: [react()],
    server: {
      port: Number(env.VITE_PORT) || 5173,
      strictPort: false,
      proxy: {
        "/api": {
          // 127.0.0.1 (not "localhost") avoids IPv6 ::1 resolution mismatches on Windows/Node 18+
          target: `http://127.0.0.1:${apiPort}`,
          changeOrigin: true,
        },
      },
    },
  };
});
