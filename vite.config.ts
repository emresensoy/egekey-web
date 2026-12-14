import { defineConfig } from "vite";

// /t3n/* is relayed to the T3N testnet node (it sends no CORS headers, so the browser
// must stay same-origin). nginx does the same in production; see deploy/nginx-egekey.conf.
const t3nProxy = {
  "/t3n": {
    target: "https://cn-api.sg.testnet.t3n.terminal3.io",
    changeOrigin: true,
    rewrite: (p: string) => p.replace(/^\/t3n/, ""),
  },
};

// Same policy as deploy/nginx-egekey.conf (keep the two in step). The SDK compiles its
// WASM component, hence 'wasm-unsafe-eval'; every network call goes to /t3n on this origin.
export const CSP =
  "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self' data:; " +
  "connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

export default defineConfig({
  build: { target: "es2022" },
  server: { proxy: t3nProxy },
  preview: { proxy: t3nProxy, headers: { "Content-Security-Policy": CSP } },
});
