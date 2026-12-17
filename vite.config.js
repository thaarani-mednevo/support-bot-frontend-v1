import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  return {
    base: "/support/",
    plugins: [react()],
    server: {
  proxy: {
    "/support/api": { target: "http://127.0.0.1:8000", changeOrigin: false }, // bot server
    "/api": { target: env.VITE_PROXY_TARGET, changeOrigin: true }, // main backend
  },
},
  };
});