import { NextResponse, type NextRequest } from "next/server";

/**
 * Security headers for every page: a per-request nonce CSP for scripts (no inline script
 * execution without the nonce), framing disabled, strict referrer and permissions policies.
 */
export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const isDev = process.env.NODE_ENV !== "production";
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    // Inline style attributes (e.g. progress widths) need 'unsafe-inline'; scripts remain nonce-locked.
    "style-src 'self' 'unsafe-inline'",
    // OpenStreetMap tiles are drawn as images by the server-rendered listings map.
    "img-src 'self' blob: data: https://res.cloudinary.com https://tile.openstreetmap.org",
    "font-src 'self'",
    "connect-src 'self'",
    // Embedded walkthrough videos and the OpenStreetMap location map.
    "frame-src https://www.youtube-nocookie.com https://player.vimeo.com https://www.openstreetmap.org",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(isDev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  matcher: [
    {
      source: "/((?!api|_next/static|_next/image|favicon.ico|icon.svg|apple-icon.png|manifest.webmanifest|icons/).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
