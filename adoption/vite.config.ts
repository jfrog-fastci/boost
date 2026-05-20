import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

type ProxyRequest = {
  setHeader(name: string, value: string): void;
};

type DevProxyServer = {
  on(event: "proxyReq", listener: (proxyReq: ProxyRequest) => void): void;
};

// All trace queries leave the browser as `POST /api/mcp` (Groundcover)
// or `POST /api/cx/...` (Coralogix DataPrime) so the API keys never
// land in the bundle. The Vite proxy forwards each prefix and attaches
// the right Authorization / backend headers from `.env`.
//
// The Coralogix route is opt-in from the UI (`Load Coralogix` toggle)
// because users still on pre-migration Boost binaries keep shipping
// there and the long-tail volume can trip Coralogix's per-key rate
// limit if we always-on it.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const gcApiKey = env.VITE_GC_API_KEY || "";
  const gcBackendId = env.VITE_GC_BACKEND_ID || "";
  const gcEndpoint = env.VITE_GC_ENDPOINT || "https://mcp.groundcover.com";

  const cxToken = env.VITE_CX_TOKEN || "";
  const cxEndpoint =
    env.VITE_CX_ENDPOINT || "https://ng-api-http.us1.coralogix.com";

  const proxyConfig = {
    // /api/cx/ -> Coralogix DataPrime (strip the prefix on the way out)
    "/api/cx": {
      target: cxEndpoint,
      changeOrigin: true,
      secure: true,
      rewrite: (p: string) => p.replace(/^\/api\/cx/, ""),
      configure: (proxy: DevProxyServer) => {
        proxy.on("proxyReq", (proxyReq) => {
          if (cxToken) {
            proxyReq.setHeader("Authorization", `Bearer ${cxToken}`);
          }
          proxyReq.setHeader("Content-Type", "application/json");
          proxyReq.setHeader("Accept", "application/json");
        });
      },
    },
    // /api/mcp -> Groundcover MCP (default; matches everything else
    // under /api).
    "/api": {
      target: gcEndpoint,
      changeOrigin: true,
      secure: true,
      configure: (proxy: DevProxyServer) => {
        proxy.on("proxyReq", (proxyReq) => {
          if (gcApiKey) {
            proxyReq.setHeader("Authorization", `Bearer ${gcApiKey}`);
          }
          if (gcBackendId) {
            proxyReq.setHeader("X-Backend-Id", gcBackendId);
          }
          proxyReq.setHeader("Accept", "application/json, text/event-stream");
        });
      },
    },
  };

  return {
    plugins: [react()],
    server: {
      port: 5181,
      proxy: proxyConfig,
    },
    preview: {
      host: "0.0.0.0",
      port: 9090,
      allowedHosts: true,
      proxy: proxyConfig,
    },
  };
});
