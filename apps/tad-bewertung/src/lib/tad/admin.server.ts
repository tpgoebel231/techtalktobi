import { getIdentity } from "../../../cursor/identity.ts";
import { COMMENT_ID_RE, LIMITS } from "./catalog.ts";
import { ownerMayModerate } from "./owner.ts";
import { TadUnavailable, tadStoreFromEnv, type TadStore } from "./store.server.ts";

const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "private, no-store",
  "x-content-type-options": "nosniff",
};

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
}

async function requireOwner(request: Request): Promise<Response | null> {
  const identity = await getIdentity(request);
  const published = Boolean(process.env.CURSOR_APP_ID?.trim() || process.env.VERCEL?.trim());
  if (!ownerMayModerate(identity, published)) {
    const status = identity.verified && identity.kind === "person" ? 403 : 401;
    return json(status, {
      error: status === 403 ? "forbidden" : "unauthorized",
      message: "Nur der angemeldete Inhaber darf moderieren.",
    });
  }
  return null;
}

async function readJson(request: Request): Promise<unknown> {
  const text = await request.text();
  if (text.length > LIMITS.bodyBytes) throw Object.assign(new Error("too_large"), { status: 413 });
  return JSON.parse(text);
}

export async function handleAdminRequest(
  request: Request,
  store: TadStore = tadStoreFromEnv(),
): Promise<Response> {
  try {
    const denied = await requireOwner(request);
    if (denied) return denied;
    const method = request.method.toUpperCase();
    if (method === "GET") {
      return json(200, { comments: await store.listAdminComments() });
    }
    if (method === "POST") {
      const body = (await readJson(request)) as { commentId?: unknown; action?: unknown };
      const commentId = typeof body.commentId === "string" ? body.commentId.trim() : "";
      const action = typeof body.action === "string" ? body.action : "";
      if (!COMMENT_ID_RE.test(commentId)) return json(400, { message: "Unbekannter Kommentar." });
      if (action === "hide") {
        const ok = await store.setCommentHidden(commentId, true);
        return ok ? json(200, { ok: true }) : json(404, { message: "Kommentar nicht gefunden." });
      }
      if (action === "show") {
        const ok = await store.setCommentHidden(commentId, false);
        return ok ? json(200, { ok: true }) : json(404, { message: "Kommentar nicht gefunden." });
      }
      if (action === "delete") {
        const ok = await store.deleteComment(commentId);
        return ok ? json(200, { ok: true }) : json(404, { message: "Kommentar nicht gefunden." });
      }
      return json(400, { message: "Unbekannte Aktion." });
    }
    return new Response(null, { status: 405, headers: { allow: "GET, POST", "cache-control": "private, no-store" } });
  } catch (error) {
    if (error instanceof TadUnavailable) {
      return json(503, { message: "Die Bewertung ist auf diesem Server noch nicht eingerichtet." });
    }
    console.error("[tad] admin request failed");
    return json(500, { message: "Etwas ist schiefgelaufen." });
  }
}
