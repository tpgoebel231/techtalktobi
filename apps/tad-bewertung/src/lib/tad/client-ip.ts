/**
 * Client address for rate limits.
 *
 * Grok Build's published-app docs do not name a client-address header.
 * The host already forwards x-forwarded-host and x-forwarded-proto, so the
 * address is taken from x-forwarded-for. A caller can prepend hops, so only
 * the rightmost hop is used: that is the address the proxy appended.
 * x-vercel-forwarded-for and x-real-ip are ignored.
 */
export function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (!forwarded) return "unknown";
  const hops = forwarded
    .split(",")
    .map((part) => cleanIp(part))
    .filter(Boolean);
  return hops[hops.length - 1] ?? "unknown";
}

function cleanIp(value: string | null): string {
  return (value ?? "").trim().slice(0, 64);
}
