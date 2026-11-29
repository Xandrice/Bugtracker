import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { getPermissionContext } from "@/lib/permissions";
import { apiVia, runWithApiContext, type ApiRequestContext } from "./context";
import { assertHttps, authenticate, rateHeaders, rejectTokenInUrl, type AuthenticatedToken } from "./authenticate";
import { ApiError, errorResponse, json, toJson } from "./http";
import { matchRoute, type RouteDef, type RouteInput } from "./router";
import { validate } from "./schema";

const MAX_BODY_BYTES = 1_000_000;
const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;
const MAINTENANCE_INTERVAL_MS = 10 * 60 * 1000;
let lastMaintenance = 0;

export type HandlerOptions = {
  /** Defer work until after the response (Next's `after`). */
  defer?: (task: () => Promise<void>) => void;
};

function requestPath(req: Request): string {
  const path = new URL(req.url).pathname.replace(/^\/api\/v1/, "") || "/";
  return path.length > 1 ? path.replace(/\/+$/, "") : path;
}

async function readBody(req: Request, def: RouteDef): Promise<Record<string, unknown>> {
  if (req.method === "GET" || (req.method === "DELETE" && !def.body)) return {};
  const text = await req.text();
  if (text.length > MAX_BODY_BYTES) throw new ApiError(413, "payload_too_large", "Request bodies are limited to 1 MB.");
  if (!text.trim()) {
    if (def.body?.required?.length) throw new ApiError(400, "invalid_request", "A JSON body is required.");
    return {};
  }
  const type = req.headers.get("content-type") || "";
  if (!/^application\/json\b/i.test(type)) throw new ApiError(415, "unsupported_media_type", "Send JSON with `Content-Type: application/json`.");
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new ApiError(400, "invalid_json", "The request body is not valid JSON.");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new ApiError(400, "invalid_request", "The request body must be a JSON object.");
  return parsed as Record<string, unknown>;
}

function missingScopes(def: RouteDef, token: AuthenticatedToken): string[] {
  const needed = [...def.scopes, ...(def.destructive ? ["delete"] : [])];
  return needed.filter((scope) => !token.scopes.has(scope));
}

async function beginIdempotent(tokenId: string, key: string, requestHash: string): Promise<Response | null> {
  try {
    await db.apiIdempotencyKey.create({ data: { tokenId, key, requestHash } });
    return null;
  } catch (error) {
    if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")) throw error;
  }
  const existing = await db.apiIdempotencyKey.findUnique({ where: { tokenId_key: { tokenId, key } } });
  if (!existing) throw new ApiError(409, "idempotency_in_progress", "A request with this Idempotency-Key is still being processed. Retry shortly.");
  if (existing.requestHash !== requestHash) throw new ApiError(422, "idempotency_key_reused", "This Idempotency-Key was already used with a different request.");
  if (existing.statusCode == null) throw new ApiError(409, "idempotency_in_progress", "A request with this Idempotency-Key is still being processed. Retry shortly.");
  return new Response(existing.responseBody == null ? null : JSON.stringify(existing.responseBody), {
    status: existing.statusCode,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "Idempotent-Replayed": "true" },
  });
}

async function finishIdempotent(tokenId: string, key: string, response: Response) {
  // Server errors free the key so the client can retry; everything else is stored.
  if (response.status >= 500) {
    await db.apiIdempotencyKey.deleteMany({ where: { tokenId, key } });
    return;
  }
  const text = await response.clone().text();
  let body: Prisma.InputJsonValue | typeof Prisma.JsonNull = Prisma.JsonNull;
  try {
    body = text ? JSON.parse(text) : Prisma.JsonNull;
  } catch {
    body = Prisma.JsonNull;
  }
  await db.apiIdempotencyKey.update({ where: { tokenId_key: { tokenId, key } }, data: { statusCode: response.status, responseBody: body } });
}

async function audit(entry: { token: AuthenticatedToken | null; def: RouteDef | null; req: Request; path: string; status: number; errorCode?: string; target?: { type?: string; id?: string } }) {
  if (entry.req.method === "GET" || !entry.token) return;
  try {
    await db.apiAuditEvent.create({
      data: {
        tokenId: entry.token.tokenId,
        tokenName: entry.token.tokenName,
        userId: entry.token.user.id,
        method: entry.req.method,
        route: entry.def ? `${entry.def.method} ${entry.def.path}` : entry.path,
        path: entry.path.slice(0, 500),
        targetType: entry.target?.type ?? null,
        targetId: entry.target?.id ?? null,
        status: entry.status,
        errorCode: entry.errorCode ?? null,
      },
    });
  } catch (error) {
    console.error("[api] audit write failed", error instanceof Error ? error.message : error);
  }
}

async function maintenance() {
  const now = Date.now();
  if (now - lastMaintenance < MAINTENANCE_INTERVAL_MS) return;
  lastMaintenance = now;
  await Promise.allSettled([
    db.apiRateLimit.deleteMany({ where: { windowStart: { lt: new Date(now - 10 * 60_000) } } }),
    db.apiIdempotencyKey.deleteMany({ where: { createdAt: { lt: new Date(now - IDEMPOTENCY_TTL_MS) } } }),
    db.changeEvent.deleteMany({ where: { createdAt: { lt: new Date(now - 30 * 24 * 60 * 60_000) } } }),
  ]);
}

function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2025") return new ApiError(404, "not_found", "The record was not found or has been removed.");
    if (error.code === "P2002") return new ApiError(409, "conflict", "A record with these values already exists.");
    if (error.code === "P2003") return new ApiError(422, "unprocessable", "A referenced record does not exist.");
  }
  // Never echo request headers or unknown error text.
  console.error("[api] unhandled error", error instanceof Error ? `${error.name}: ${error.message}` : "unknown");
  return new ApiError(500, "internal_error", "Something went wrong. The change may not have been saved; fetch the record before retrying.");
}

export async function handleApiRequest(req: Request, routes: RouteDef[], options: HandlerOptions = {}): Promise<Response> {
  const path = requestPath(req);
  let token: AuthenticatedToken | null = null;
  let def: RouteDef | null = null;
  let input: RouteInput | null = null;
  let response: Response;
  let idempotency: { tokenId: string; key: string } | null = null;

  try {
    assertHttps(req);
    await rejectTokenInUrl(req);
    const matched = matchRoute(routes, req.method, path);
    if (!matched) throw new ApiError(404, "route_not_found", `No endpoint at ${req.method} /api/v1${path}.`);
    if ("allowed" in matched) throw new ApiError(405, "method_not_allowed", `Use ${matched.allowed.join(", ")} for this endpoint.`, null, { Allow: matched.allowed.join(", ") });
    def = matched.def;

    if (def.public) {
      const result = await def.handler({ req, params: matched.params, query: new URL(req.url).searchParams, body: {}, api: null as never, permissions: null as never, target: {} });
      return result instanceof Response ? result : json(result.body, result.status ?? 200, result.headers);
    }

    token = await authenticate(req);
    const missing = missingScopes(def, token);
    if (missing.length) throw new ApiError(403, "insufficient_scope", `This token is missing the scope(s): ${missing.join(", ")}.`, { required: missing });

    const body = await readBody(req, def);
    if (def.body) {
      const problems = validate(def.body, body);
      if (Object.keys(problems).length) throw new ApiError(400, "invalid_request", "Check the highlighted fields.", { fields: problems });
    }

    if (def.creates) {
      const key = req.headers.get("idempotency-key");
      if (key !== null) {
        if (!/^[\x21-\x7e]{1,255}$/.test(key)) throw new ApiError(400, "invalid_idempotency_key", "Idempotency-Key must be 1-255 visible ASCII characters.");
        const requestHash = createHash("sha256").update(`${req.method} ${path}\n${toJson(body)}`).digest("hex");
        const replay = await beginIdempotent(token.tokenId, key, requestHash);
        if (replay) return replay;
        idempotency = { tokenId: token.tokenId, key };
      }
    }

    const api: ApiRequestContext = {
      tokenId: token.tokenId,
      tokenName: token.tokenName,
      userId: token.user.id,
      userName: token.user.name,
      userEmail: token.user.email,
      userImage: token.user.image,
      scopes: token.scopes,
      via: apiVia(token.tokenName),
      created: [],
      expectedVersion: null,
      versionConflict: false,
    };
    const authed = token;
    const result = await runWithApiContext(api, async () => {
      const permissions = await getPermissionContext(authed.user.id);
      if (!permissions) throw new ApiError(401, "unauthenticated", "The token's member could not be signed in.");
      input = { req, params: matched.params, query: new URL(req.url).searchParams, body, api, permissions, target: {} };
      return def!.handler(input);
    });
    response = result instanceof Response ? result : json(result.body ?? null, result.status ?? 200, result.headers);
  } catch (error) {
    response = errorResponse(toApiError(error));
  }

  if (token) for (const [name, value] of Object.entries(rateHeaders(token.rate))) if (!response.headers.has(name)) response.headers.set(name, value);
  if (idempotency) await finishIdempotent(idempotency.tokenId, idempotency.key, response).catch(() => undefined);

  let errorCode: string | undefined;
  if (response.status >= 400 && req.method !== "GET") {
    try {
      errorCode = (JSON.parse(await response.clone().text()) as { error?: { code?: string } }).error?.code;
    } catch {
      errorCode = undefined;
    }
  }
  await audit({ token, def, req, path, status: response.status, errorCode, target: (input as RouteInput | null)?.target });
  options.defer?.(maintenance);
  return response;
}
