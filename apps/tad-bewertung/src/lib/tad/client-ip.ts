/**
 * Client address for rate limits. Prefer headers the host sets.
 * A caller-supplied X-Forwarded-For is only a fallback, and then only
 * the rightmost hop, which a trusted proxy appends.
 */
export function clientIp(request: Request): string {
  const vercel = firstHop(request.headers.get("x-vercel-forwarded-for"));
  if (vercel) return vercel;
  const real = cleanIp(request.headers.get("x-real-ip"));
  if (real) return real;
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const hops = forwarded.split(",").map((part) => cleanIp(part)).filter(Boolean);
    const last = hops[hops.length - 1];
    if (last) return last;
  }
  return "unknown";
}

function firstHop(value: string | null): string {
  if (!value) return "";
  return cleanIp(value.split(",")[0] ?? "");
}

function cleanIp(value: string | null): string {
  return (value ?? "").trim().slice(0, 64);
}
