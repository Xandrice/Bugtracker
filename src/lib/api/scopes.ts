// Shared by the Settings UI and the API server. No server-only imports here.

export type ApiScopeGroup = "work" | "operations" | "staff" | "admin" | "danger";

export type ApiScopeDefinition = {
  key: string;
  label: string;
  description: string;
  group: ApiScopeGroup;
  /** Ticked by default in the create-token form. Admin areas and game-affecting writes are not. */
  defaultOn: boolean;
};

export const API_SCOPES: ApiScopeDefinition[] = [
  { key: "issues:read", label: "Issues: read", description: "Issues, subtasks, comments, links, watchers, change log, backlog, board, saved views, notifications, home counts.", group: "work", defaultOn: true },
  { key: "issues:write", label: "Issues: write", description: "Create and edit issues, claim, comment, subtasks, links, watch, Discord threads, ordering, triage bulk edits, saved views, mark notifications read.", group: "work", defaultOn: true },
  { key: "roadmap:read", label: "Roadmap: read", description: "Milestones, categories and the schedule.", group: "work", defaultOn: true },
  { key: "roadmap:write", label: "Roadmap: write", description: "Create and edit milestones and categories, move scheduled items.", group: "work", defaultOn: true },
  { key: "playbooks:read", label: "Playbooks: read", description: "Team notes folders, threads, replies and search.", group: "work", defaultOn: true },
  { key: "playbooks:write", label: "Playbooks: write", description: "Create, edit and reply to playbook threads.", group: "work", defaultOn: true },
  { key: "incidents:read", label: "Incidents: read", description: "List and search incidents.", group: "operations", defaultOn: true },
  { key: "incidents:write", label: "Incidents: write", description: "Create incidents and change their status.", group: "operations", defaultOn: true },
  { key: "modlog:read", label: "Mod log: read", description: "List and search mod-log entries.", group: "operations", defaultOn: true },
  { key: "modlog:write", label: "Mod log: write", description: "Create mod-log entries (posts to the mod-log channel) and change status or assignee.", group: "operations", defaultOn: true },
  { key: "logs:read", label: "Logs: read", description: "Guided log search, player log search and CSV export.", group: "operations", defaultOn: true },
  { key: "logs:advanced", label: "Logs: advanced", description: "LogsQL queries, tenant switching, unredacted fields and the event catalog.", group: "operations", defaultOn: false },
  { key: "staff:read", label: "Staff tools: read", description: "Analytics, snapshots, economy totals, player and vehicle search, player profiles, staff audit.", group: "staff", defaultOn: true },
  { key: "staff:write", label: "Staff tools: maintenance", description: "Capture a metrics snapshot and refresh the FiveM schema cache.", group: "staff", defaultOn: false },
  { key: "compensation:read", label: "Compensation: read", description: "List and view compensation requests.", group: "staff", defaultOn: true },
  { key: "players:write", label: "Players: write (game)", description: "Toggle ban and whitelist in the live game database.", group: "staff", defaultOn: false },
  { key: "vehicles:write", label: "Vehicles: write (game)", description: "Put vehicles away and toggle stored state in the live game database.", group: "staff", defaultOn: false },
  { key: "compensation:write", label: "Compensation: write (game)", description: "File, assign, approve, deny and mark compensation paid.", group: "staff", defaultOn: false },
  { key: "members:read", label: "Members: read", description: "Members, staff roles and permissions.", group: "admin", defaultOn: false },
  { key: "members:write", label: "Members: write", description: "Add and remove members, change roles, staff role permissions and overrides.", group: "admin", defaultOn: false },
  { key: "settings:read", label: "Settings: read", description: "Discord forum and mod-log channel settings, issue templates (including archived).", group: "admin", defaultOn: false },
  { key: "settings:write", label: "Settings: write", description: "Change Discord settings and manage issue templates.", group: "admin", defaultOn: false },
  { key: "export:read", label: "Data export", description: "Download the full project export (issues, comments, members). Includes member emails.", group: "admin", defaultOn: false },
  { key: "delete", label: "Allow deletes", description: "Required in addition to the area's write scope to delete issues, comments, milestones, schedule categories, playbook threads and replies, members and staff roles.", group: "danger", defaultOn: false },
];

export const API_SCOPE_KEYS = API_SCOPES.map((scope) => scope.key);
const SCOPE_SET = new Set(API_SCOPE_KEYS);

export const API_SCOPE_GROUP_LABELS: Record<ApiScopeGroup, string> = {
  work: "Work",
  operations: "Operations",
  staff: "Staff tools",
  admin: "Admin areas",
  danger: "Destructive",
};

export const DEFAULT_API_TOKEN_ROLES = ["Owner", "Admin"] as const;
export const API_TOKEN_DEFAULT_DAYS = 90;
export const API_TOKEN_MAX_DAYS = 365;
export const API_TOKEN_ROLES_SETTING = "api.tokenRoles";

export function normalizeScopes(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((entry): entry is string => typeof entry === "string" && SCOPE_SET.has(entry)))].sort();
}

/** `x:write` implies `x:read`; `logs:advanced` implies `logs:read`. */
export function expandScopes(scopes: string[]): Set<string> {
  const set = new Set(scopes);
  for (const scope of scopes) {
    if (scope.endsWith(":write")) set.add(scope.replace(/:write$/, ":read"));
    if (scope === "logs:advanced") set.add("logs:read");
  }
  return set;
}
