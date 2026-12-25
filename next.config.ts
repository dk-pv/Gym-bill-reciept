import type { NextConfig } from "next";

function resolveApiOrigin(): string | null {
  const raw =
    process.env.NEXT_PUBLIC_API_URL?.trim() ||
    (process.env.NODE_ENV === "production" ? "" : "http://127.0.0.1:4000/api/v1");
  if (!raw || (!raw.startsWith("http://") && !raw.startsWith("https://"))) {
    return null;
  }
  try {
    return new URL(raw).origin;
  } catch {
    return null;
  }
}

function buildReportOnlyCsp(): string {
  const isProd = process.env.NODE_ENV === "production";
  const apiOrigin = resolveApiOrigin();
  const apiSrc = apiOrigin ? ` ${apiOrigin}` : "";
  const scriptEval = isProd ? "" : " 'unsafe-eval'";

  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${scriptEval}`,
    "style-src 'self' 'unsafe-inline'",
    `font-src 'self' data:${apiSrc}`,
    `img-src 'self' data: blob:${apiSrc}`,
    `connect-src 'self'${apiSrc}`,
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
}

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  async headers() {
    const isProd = process.env.NODE_ENV === "production";
    const securityHeaders = [
      { key: "X-Frame-Options", value: "DENY" },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      {
        key: "Permissions-Policy",
        value: "camera=(), microphone=(), geolocation=()",
      },
      {
        key: "Content-Security-Policy-Report-Only",
        value: buildReportOnlyCsp(),
      },
      ...(isProd
        ? [
            {
              key: "Strict-Transport-Security",
              value: "max-age=31536000; includeSubDomains",
            },
          ]
        : []),
    ];
    return [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
    ];
  },
  async rewrites() {
    // Opt-in same-origin API proxy for Vercel: set BACKEND_API_URL to the Render origin
    // and NEXT_PUBLIC_API_URL=/api/v1 so session cookies become strictly first-party.
    const rawBackend = process.env.BACKEND_API_URL?.trim();
    if (!rawBackend) return [];
    let parsed: URL;
    try {
      parsed = new URL(rawBackend);
    } catch {
      throw new Error("BACKEND_API_URL must be a valid http(s) URL");
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      throw new Error("BACKEND_API_URL must use http or https");
    }
    const backend = parsed.toString().replace(/\/$/, "");
    return [
      {
        source: "/api/v1/:path*",
        destination: `${backend}/api/v1/:path*`,
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
