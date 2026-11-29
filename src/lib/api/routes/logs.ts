import { searchLogPlayers, searchLogsAction } from "@/app/logs/actions";
import { exportLogs, logEventCatalog } from "@/lib/log-service";
import { queryVictoriaLogs } from "@/lib/victorialogs";
import { EVENT_CATALOG, LOG_CATEGORIES } from "@/lib/log-events";
import { LOG_RANGES, type PlayerLogParams } from "@/lib/player-logs";
import { canAccessSettings, canUseAdvancedLogs, canViewLogs } from "@/lib/permissions";
import { ApiError, badRequest, forbidden } from "../http";
import { actionError, runAction } from "../bridge";
import { route, type RouteDef, type RouteInput } from "../router";

const LOG_PARAMS = ["q", "range", "duration", "start", "end", "player", "category", "resource", "event", "excludeResource", "excludeEvent", "before", "offset", "mode", "raw", "accountId", "projectId"];

function logParams(input: RouteInput): PlayerLogParams {
  const params: PlayerLogParams = {};
  for (const key of LOG_PARAMS) {
    const value = input.query.get(key);
    if (value !== null) params[key] = value;
  }
  const advanced = params.mode === "advanced" || !!params.accountId || !!params.projectId;
  if (advanced && !input.api.scopes.has("logs:advanced")) throw new ApiError(403, "insufficient_scope", "LogsQL and tenant switching need the logs:advanced scope.", { required: ["logs:advanced"] });
  return params;
}

const logQuery = [
  { name: "mode", description: "`guided` (default) or `advanced` (LogsQL in `raw`; needs logs:advanced and the Advanced logs permission)." },
  { name: "q", description: "Guided: words to match." },
  { name: "raw", description: "Advanced: a LogsQL query." },
  { name: "range", description: `Preset range: ${LOG_RANGES.map(([value]) => value).join(", ")}. Default 1h.` },
  { name: "start", description: "Custom range start (ISO 8601)." },
  { name: "end", description: "Custom range end (ISO 8601)." },
  { name: "player", description: "Citizen id; needs player view permission." },
  { name: "category", description: LOG_CATEGORIES.join(", ") },
  { name: "resource", description: "Exact resource." },
  { name: "event", description: "Exact event." },
  { name: "excludeResource", description: "Resource to leave out." },
  { name: "excludeEvent", description: "Event to leave out." },
  { name: "before", description: "Paging: `next.before` from the previous page." },
  { name: "offset", description: "Paging: `next.offset` from the previous page." },
  { name: "accountId", description: "Tenant (advanced only)." },
  { name: "projectId", description: "Tenant (advanced only)." },
];

async function logCall<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof ApiError) throw error;
    // log-service throws plain, user-facing validation and permission messages.
    if (error instanceof Error && error.constructor === Error) throw actionError(error.message);
    throw error;
  }
}

export const logRoutes: RouteDef[] = [
  route({
    method: "GET", path: "/logs/search", scopes: ["logs:read"], tag: "Logs", summary: "Search game logs (guided or LogsQL)",
    description: "Same search as the Logs page: 200 entries per page, newest first. Sensitive fields are redacted unless the member has Advanced logs and the token has logs:advanced.",
    query: [...logQuery, { name: "older", description: "`true` to fetch only the next page of entries (no timeline or facets)." }],
    handler: async (input) => {
      if (!canViewLogs(input.permissions)) throw forbidden("You do not have permission to view logs.");
      const params = logParams(input);
      const { result } = await runAction(input.api, () => logCall(() => searchLogsAction(params, undefined, input.query.get("older") === "true")));
      if (result?.error) throw new ApiError(502, "logs_unavailable", result.error);
      return { body: result };
    },
  }),
  route({
    method: "GET", path: "/logs/export", scopes: ["logs:read"], tag: "Logs", summary: "Export a log search as CSV (up to 1,000 rows)", produces: "text/csv",
    query: logQuery.filter((q) => !["before", "offset"].includes(q.name)),
    handler: async (input) => {
      const params = logParams(input);
      const csv = await logCall(() => exportLogs(params, input.permissions));
      return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": "attachment; filename=tracker-logs.csv", "Cache-Control": "no-store" } });
    },
  }),
  route({
    method: "GET", path: "/logs/players", scopes: ["logs:read", "staff:read"], tag: "Logs", summary: "Find players for a log search",
    query: [{ name: "q", description: "At least 2 characters.", required: true }],
    handler: async (input) => {
      const q = input.query.get("q") ?? "";
      if (q.length > 100) throw badRequest("q must be 100 characters or fewer.");
      const { result } = await runAction(input.api, () => searchLogPlayers(q));
      return { body: { items: result ?? [] } };
    },
  }),
  route({
    method: "GET", path: "/logs/catalog", scopes: ["logs:advanced"], tag: "Logs", summary: "Event catalog (resource/event pairs seen in the last 7 days)",
    description: "Needs Settings access and Advanced logs, as on the catalog page. Pass `resource` and `event` to also get one sample entry.",
    query: [{ name: "page", description: "1-1000; 1,000 pairs per page." }, { name: "resource", description: "Sample: resource." }, { name: "event", description: "Sample: event." }],
    handler: async (input) => {
      if (!canAccessSettings(input.permissions) || !canUseAdvancedLogs(input.permissions)) throw forbidden("Administrator and advanced log access are required.");
      const page = Math.trunc(Math.max(1, Math.min(1000, Number(input.query.get("page")) || 1)));
      const catalog = await logEventCatalog((page - 1) * 1000);
      if (catalog.error) throw new ApiError(502, "logs_unavailable", catalog.error);
      const resource = input.query.get("resource");
      const event = input.query.get("event");
      const sample = resource !== null && event !== null ? await queryVictoriaLogs({ query: "* | sort by (_time) desc limit 1", start: "7d", end: "now", limit: 1, extraFilters: { resource, event } }) : null;
      return { body: {
        page,
        pairs: catalog.pairs.map((pair) => ({ ...pair, hasFriendlySummary: !!EVENT_CATALOG[`${pair.resource}:${pair.event}`] })),
        hasMore: catalog.pairs.length === 1000,
        sample: sample ? { entry: sample.entries[0] ?? null, error: sample.error ?? null } : null,
      } };
    },
  }),
];
