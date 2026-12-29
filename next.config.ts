import type { NextConfig } from "next";

const dev = process.env.NODE_ENV !== "production";
// Le navigateur ne parle qu'à Jigi, au serveur vidéo et au service temps réel.
const media = process.env.LIVEKIT_URL ? [process.env.LIVEKIT_URL, process.env.LIVEKIT_URL.replace(/^ws/, "http"), ...(process.env.LIVEKIT_URL.includes(".livekit.cloud") ? ["wss://*.livekit.cloud", "https://*.livekit.cloud"] : [])] : [];
// Fichiers joints : envoi direct et aperçu des images, écoute des messages vocaux.
const files = process.env.S3_ENDPOINT ? [new URL(process.env.S3_ENDPOINT).origin] : [];
const csp = [
  "default-src 'self'", `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${dev ? " 'unsafe-eval'" : ""}`, "style-src 'self' 'unsafe-inline'", `img-src ${["'self'", "data:", "blob:", ...files].join(" ")}`, "font-src 'self' data:",
  `connect-src 'self' ${[...media, ...files, "https://realtime.ably.io", ...(dev ? ["ws:"] : [])].join(" ")}`,
  `media-src ${["'self'", "blob:", ...files].join(" ")}`, "worker-src 'self' blob:", "manifest-src 'self'", "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'",
  ...(process.env.VERCEL ? ["upgrade-insecure-requests"] : []),
].join("; ");

// La page de présentation n'est proposée aux moteurs de recherche qu'à l'adresse définitive ; le reste, jamais.
const PRIVATE = process.env.APP_URL?.startsWith("https://jigi.erpkudi.com") ? "/((?!presentation$).*)" : "/(.*)";

export default {
  poweredByHeader: false,
  // Visiteur jamais connecté : la présentation plutôt que la connexion.
  async redirects() { return [{ source: "/", missing: ["jigi_session", "__Host-jigi_session"].map((key) => ({ type: "cookie" as const, key })), destination: "/presentation", permanent: false }]; },
  async headers() {
    return [{ source: "/(.*)", headers: [
      { key: "Content-Security-Policy", value: csp }, { key: "X-Frame-Options", value: "DENY" }, { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" }, { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
      { key: "Permissions-Policy", value: "camera=(self), microphone=(self), display-capture=(self), geolocation=(self)" }
    ] }, { source: "/vision/:file*", headers: [{ key: "Cache-Control", value: "public, max-age=604800" }] }, { source: PRIVATE, headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] }];
  },
} satisfies NextConfig;
