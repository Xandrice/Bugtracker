import { getAppBaseUrl } from "@/lib/discord";
import { API_SCOPES } from "./scopes";
import { RATE_LIMIT_PER_MINUTE } from "./authenticate";
import type { RouteDef } from "./router";
import type { JsonSchema } from "./schema";

const ERROR_CODES: Record<string, string> = {
  "400": "Invalid request (`invalid_request`, `invalid_json`, `token_in_url`, ...).",
  "401": "Missing, invalid, expired or revoked token (`unauthenticated`, `invalid_token`, `token_expired`, `token_revoked`, `member_removed`).",
  "403": "Not allowed (`forbidden`, `insufficient_scope`, `role_not_allowed`, `https_required`).",
  "404": "Not found.",
  "409": "Conflict (`version_conflict`, `already_assigned`, `conflict`, `idempotency_in_progress`).",
  "422": "The panel refused the change (`unprocessable`, `idempotency_key_reused`).",
  "429": "Rate limited. Wait `Retry-After` seconds.",
};

function errorResponses(def: RouteDef) {
  const codes = ["400", "401", "403", "429"];
  if (def.path.includes("{")) codes.push("404");
  if (def.method !== "GET") codes.push("409", "422");
  return Object.fromEntries(codes.sort().map((code) => [code, { $ref: `#/components/responses/E${code}` }]));
}

export function buildOpenApi(routes: RouteDef[]) {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const def of routes) {
    if (def.public) continue;
    const params = [...def.path.matchAll(/\{([A-Za-z]+)\}/g)].map((match) => ({ name: match[1], in: "path", required: true, schema: { type: "string" } }));
    const query = (def.query ?? []).map((q) => ({ name: q.name, in: "query", required: !!q.required, description: q.description, schema: q.schema ?? { type: "string" } }));
    const scopes = [...def.scopes, ...(def.destructive ? ["delete"] : [])];
    const headers = def.creates ? [{ name: "Idempotency-Key", in: "header", required: false, description: "Retry-safe key (1-255 ASCII). Repeating it with the same body replays the first response for 24 hours.", schema: { type: "string", maxLength: 255 } }] : [];
    const success = def.produces
      ? { "200": { description: "OK", content: { [def.produces]: { schema: { type: "string" } } } } }
      : def.method === "DELETE" || /\/read(-all)?$/.test(def.path)
        ? { "204": { description: "Done" }, "200": { description: "OK", content: { "application/json": { schema: def.response ?? { type: "object" } } } } }
        : { [def.creates ? "201" : "200"]: { description: def.creates ? "Created" : "OK", content: { "application/json": { schema: def.response ?? { type: "object" } } } } };
    paths[def.path] ??= {};
    paths[def.path][def.method.toLowerCase()] = {
      tags: [def.tag],
      summary: def.summary,
      description: [def.description, `**Scopes:** ${scopes.length ? scopes.map((scope) => `\`${scope}\``).join(", ") : "any valid token"}.`].filter(Boolean).join("\n\n"),
      operationId: `${def.method.toLowerCase()}${def.path.replace(/\{([A-Za-z]+)\}/g, "By_$1").replace(/[^A-Za-z0-9]+(.)?/g, (_m, c: string | undefined) => (c ? c.toUpperCase() : ""))}`,
      "x-required-scopes": scopes,
      parameters: [...params, ...query, ...headers],
      ...(def.body ? { requestBody: { required: !!def.body.required?.length, content: { "application/json": { schema: def.body } } } } : {}),
      responses: { ...success, ...errorResponses(def) },
    };
  }

  const errorSchema: JsonSchema = {
    type: "object",
    required: ["error"],
    properties: {
      error: {
        type: "object",
        required: ["code", "message", "details"],
        properties: { code: { type: "string", example: "version_conflict" }, message: { type: "string" }, details: { type: ["object", "array", "null"] as unknown as "object" } },
      },
    },
  };

  return {
    openapi: "3.1.0",
    info: {
      title: "Renegade Ops Staff Panel API",
      version: "1.0.0",
      description: [
        "Acts as the member who owns the token, with the same permission checks as the panel, narrowed by the token's scopes.",
        "All times are ISO 8601 UTC. Calendar dates are `YYYY-MM-DD`. Every record has `updatedAt` and `version`; edits must send `version` and get 409 `version_conflict` when it is stale.",
        `Rate limit: ${RATE_LIMIT_PER_MINUTE} requests per minute per token (\`X-RateLimit-*\` headers; 429 with \`Retry-After\`).`,
        "Poll `GET /events` for changes, including deletions and unassignments.",
      ].join("\n\n"),
    },
    servers: [{ url: `${getAppBaseUrl()}/api/v1` }],
    security: [{ bearerAuth: [] }],
    tags: [...new Set(routes.filter((r) => !r.public).map((r) => r.tag))].map((name) => ({ name })),
    paths,
    components: {
      securitySchemes: {
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          description: "Personal access token from Settings > API tokens, sent as `Authorization: Bearer <token>`. Never put it in a URL.",
        },
      },
      schemas: { Error: errorSchema },
      responses: Object.fromEntries(Object.entries(ERROR_CODES).map(([code, description]) => [`E${code}`, { description, content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } }])),
    },
    "x-scopes": API_SCOPES.map(({ key, label, description, defaultOn }) => ({ key, label, description, defaultOn })),
  };
}
