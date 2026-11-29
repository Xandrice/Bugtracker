import type { PermissionContext } from "@/lib/permissions";
import type { ApiRequestContext } from "./context";
import type { JsonSchema } from "./schema";

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export type QueryParamDoc = { name: string; description: string; schema?: JsonSchema; required?: boolean };

export type RouteInput = {
  req: Request;
  params: Record<string, string>;
  query: URLSearchParams;
  // Validated against `route.body` before the handler runs.
  body: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  api: ApiRequestContext;
  /** The member's permissions, narrowed by the token's scopes (same checks as the UI). */
  permissions: PermissionContext;
  /** Set by handlers so the audit log knows what was written. */
  target: { type?: string; id?: string };
};

export type RouteResult = { status?: number; body?: unknown; headers?: Record<string, string> } | Response;

export type RouteDef = {
  method: HttpMethod;
  /** OpenAPI-style path relative to /api/v1, e.g. "/issues/{key}". */
  path: string;
  /** Every listed scope is required. */
  scopes: string[];
  /** Also requires the separate "delete" scope. */
  destructive?: boolean;
  /** POST that creates something: honours Idempotency-Key. */
  creates?: boolean;
  tag: string;
  summary: string;
  description?: string;
  query?: QueryParamDoc[];
  body?: JsonSchema;
  response?: JsonSchema;
  /** Non-JSON response type (e.g. text/csv). */
  produces?: string;
  public?: boolean;
  handler: (input: RouteInput) => Promise<RouteResult>;
};

export function route(def: RouteDef): RouteDef {
  return def;
}

type Compiled = { def: RouteDef; regex: RegExp; names: string[] };
let compiled: Compiled[] | null = null;

function compile(routes: RouteDef[]): Compiled[] {
  return routes.map((def) => {
    const names: string[] = [];
    const pattern = def.path.replace(/\{([A-Za-z]+)\}/g, (_match, name: string) => {
      names.push(name);
      return "([^/]+)";
    });
    return { def, regex: new RegExp(`^${pattern}$`), names };
  });
}

export function matchRoute(routes: RouteDef[], method: string, path: string): { def: RouteDef; params: Record<string, string> } | { allowed: string[] } | null {
  compiled ??= compile(routes);
  const allowed: string[] = [];
  for (const entry of compiled) {
    const match = entry.regex.exec(path);
    if (!match) continue;
    if (entry.def.method !== method) {
      allowed.push(entry.def.method);
      continue;
    }
    const params: Record<string, string> = {};
    entry.names.forEach((name, index) => {
      params[name] = decodeURIComponent(match[index + 1]);
    });
    return { def: entry.def, params };
  }
  return allowed.length ? { allowed } : null;
}
