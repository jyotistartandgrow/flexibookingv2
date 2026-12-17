import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import process from "node:process";

// Writes dist/i18n/strings.json (the translation manifest WordPress reads)
// after every production build. A failure fails the build: the plugin would
// reject an invalid manifest and the frontend would lose its translations.
const translationManifest = () => ({
  name: "flexibooking-translation-manifest",
  apply: "build",
  closeBundle() {
    execFileSync(
      process.execPath,
      [fileURLToPath(new URL("./scripts/extract-i18n.mjs", import.meta.url))],
      { stdio: "inherit" },
    );
  },
});

// Dev server only: proxy the REST root (/wp-json) to the WordPress site in VITE_API_URL, so
// the app talks to it same-origin (localhost:5173). Cookies then work, which
// FlexiCart needs (the WooCommerce session set by /addtocart proves the
// booking key is this visitor's). The app gets the relative API path through
// `define` (process.env is left alone, so a config reload still sees the
// absolute URL); see toSameOrigin in src/Utils/flexicart.js for the absolute
// FlexiCart URLs. Set VITE_DEV_PROXY=false in .env to call the API directly.
const devApiProxy = (mode) => {
  const env = loadEnv(mode, process.cwd(), "");
  if (env.VITE_DEV_PROXY === "false") return {};
  let api;
  try {
    api = new URL(env.VITE_API_URL);
  } catch {
    return {}; // already relative, or unset
  }
  // Proxy everything under the site's REST root (/wp-json, or e.g.
  // /wordpress/wp-json for a WordPress in a subfolder).
  const restRoot =
    api.pathname.match(/^(.*?\/wp-json)(?:\/|$)/)?.[1] ||
    api.pathname.replace(/\/$/, "") ||
    "/";
  return {
    define: {
      "import.meta.env.VITE_API_URL": JSON.stringify(
        `${api.pathname}${api.search}`,
      ),
    },
    server: {
      proxy: {
        [restRoot]: {
          target: api.origin,
          changeOrigin: true,
          secure: true,
          // Keep WordPress cookies on localhost instead of the remote domain.
          cookieDomainRewrite: { "*": "" },
          // The dev server is plain http: drop "Secure" so every browser
          // keeps the cookies.
          configure: (proxy) => {
            proxy.on("proxyRes", (proxyRes) => {
              const cookies = proxyRes.headers["set-cookie"];
              if (Array.isArray(cookies)) {
                proxyRes.headers["set-cookie"] = cookies.map((cookie) =>
                  cookie.replace(/;\s*secure\b/gi, ""),
                );
              }
            });
          },
        },
      },
    },
  };
};

export default defineConfig(({ command, mode }) => ({
  ...(command === "serve" ? devApiProxy(mode) : {}),
  base: './', // ✅ Use relative path instead of absolute
  plugins: [react(), translationManifest()],
  build: {
    manifest: true, // ✅ This creates the manifest.json
    outDir: "dist", // Default output directory
    assetsDir: "assets", // Folder for assets (CSS, JS)
    emptyOutDir: true,
  },
}));
