/**
 * Client address for login rate limits.
 * Grok Build's proxy appends the connecting address to X-Forwarded-For,
 * so only the right-most hop is trusted. Earlier hops are caller-controlled.
 */
export function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (!forwarded) return "unknown";
  const hops = forwarded
    .split(",")
    .map((part) => part.trim().slice(0, 64))
    .filter(Boolean);
  return hops[hops.length - 1] || "unknown";
}
