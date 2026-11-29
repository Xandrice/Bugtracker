import { db } from "@/lib/db";
import { getStaffUsers } from "@/lib/staff";
import { ISSUE_ENUMS } from "@/lib/issue-validation";
import { formatIssueRef } from "@/lib/issue-ids";
import { issueAssigneeInclude } from "@/lib/issue-assignees";
import { NOTE_THREAD_CATEGORIES } from "@/lib/note-categories";
import { ROADMAP_STATUSES } from "@/lib/roadmap";
import { COMPENSATION_STATUSES } from "@/lib/compensation";
import { ensureDefaultIssueTemplates } from "@/lib/issue-template-store";
import {
  canAccessSettings, canAccessStaffTools, canAssignIssues, canDeleteIssues, canExportData, canManageCompensation,
  canManageIncidents, canManageMembers, canManageReports, canManageRoadmap, canManageStaffPlayers, canManageStaffVehicles,
  canRefreshStaffSchema, canUseAdvancedLogs, canViewCompensation, canViewLogs, canViewStaffEconomy, canViewStaffPlayers, canViewStaffVehicles,
} from "@/lib/permissions";
import { ApiError, badRequest } from "../http";
import { route, type RouteDef } from "../router";
import { issueSummary, user } from "../serializers";
import { pageLimit } from "./paging";

export const INCIDENT_STATUSES = ["INVESTIGATING", "IDENTIFIED", "MONITORING", "RESOLVED"] as const;
export const INCIDENT_SEVERITIES = ["MINOR", "MAJOR", "CRITICAL"] as const;
export const MODLOG_CATEGORIES = ["CONDUCT", "WARNING", "TOXICITY", "HARASSMENT", "CHEATING", "OTHER"] as const;
export const MODLOG_STATUSES = ["OPEN", "IN_REVIEW", "ACTION_TAKEN", "CLOSED"] as const;

// Which scope lets a token see each change-feed entity. Private entities are also
// limited to the token's own member.
const EVENT_SCOPES: Record<string, string> = {
  issue: "issues:read", issue_assignee: "issues:read", issue_watcher: "issues:read", issue_link: "issues:read", issue_category: "issues:read",
  comment: "issues:read", issue_template: "issues:read", saved_view: "issues:read", notification: "issues:read",
  milestone: "roadmap:read", milestone_issue: "roadmap:read", milestone_category: "roadmap:read", schedule_category: "roadmap:read",
  playbook: "playbooks:read", incident: "incidents:read", modlog: "modlog:read", compensation: "compensation:read",
  member: "members:read", staff_role: "members:read", setting: "settings:read",
};
const PRIVATE_EVENTS = new Set(["notification", "saved_view"]);
const ISSUE_EVENTS = new Set(["issue", "issue_assignee", "issue_watcher", "issue_link", "issue_category", "comment"]);
// Rows are visible after this delay, so a slow transaction cannot commit behind a client's cursor.
const SETTLE_MS = 5_000;

export const coreRoutes: RouteDef[] = [
  route({
    method: "GET", path: "/me", scopes: [], tag: "Core", summary: "The token's member, role, permissions and scopes",
    handler: async (input) => {
      const p = input.permissions;
      const token = await db.apiToken.findUniqueOrThrow({ where: { id: input.api.tokenId }, select: { id: true, name: true, tokenPrefix: true, expiresAt: true, createdAt: true, scopes: true } });
      return { body: {
        member: { id: input.api.userId, name: input.api.userName, image: input.api.userImage },
        role: p.role,
        staffRole: p.staffRole ? { id: p.staffRole.id, name: p.staffRole.name } : null,
        token: { id: token.id, name: token.name, prefix: token.tokenPrefix, scopes: token.scopes, expiresAt: token.expiresAt, createdAt: token.createdAt },
        // Effective = what the member may do AND what the token's scopes allow.
        permissions: {
          issues: { edit: true, assign: canAssignIssues(p), delete: canDeleteIssues(p) && input.api.scopes.has("delete") },
          roadmap: { manage: canManageRoadmap(p) },
          incidents: { manage: canManageIncidents(p) },
          modlog: { manage: canManageReports(p) },
          logs: { view: canViewLogs(p), advanced: canUseAdvancedLogs(p) },
          staffTools: {
            any: canAccessStaffTools(p), playersView: canViewStaffPlayers(p), playersManage: canManageStaffPlayers(p),
            vehiclesView: canViewStaffVehicles(p), vehiclesManage: canManageStaffVehicles(p), economyView: canViewStaffEconomy(p), schemaRefresh: canRefreshStaffSchema(p),
          },
          compensation: { view: canViewCompensation(p) && input.api.scopes.has("compensation:read"), manage: canManageCompensation(p) && input.api.scopes.has("compensation:write") },
          members: { manage: canManageMembers(p) && input.api.scopes.has("members:write") },
          settings: { access: canAccessSettings(p) && input.api.scopes.has("settings:read") },
          export: canExportData(p) && input.api.scopes.has("export:read"),
        },
        rateLimitPerMinute: 120,
      } };
    },
  }),
  route({
    method: "GET", path: "/meta", scopes: [], tag: "Core", summary: "Enumerations, categories, templates and assignable members",
    handler: async () => {
      await ensureDefaultIssueTemplates();
      const [categories, templates, staff] = await Promise.all([
        db.scheduleCategory.findMany({ orderBy: { name: "asc" } }),
        db.issueTemplate.findMany({ where: { archivedAt: null }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
        getStaffUsers(),
      ]);
      return { body: {
        issue: { statuses: ISSUE_ENUMS.status, types: ISSUE_ENUMS.type, priorities: ISSUE_ENUMS.priority, severities: ISSUE_ENUMS.severity, linkTypes: ["BLOCKS", "BLOCKED_BY", "RELATES_TO", "DUPLICATES"] },
        categories: categories.map((c) => ({ id: c.id, name: c.name, color: c.color, updatedAt: c.updatedAt, version: c.version })),
        issueTemplates: templates.map((t) => ({ id: t.id, slug: t.slug, name: t.name, description: t.description, type: t.type, priority: t.priority, severity: t.severity, titleHint: t.titleHint, title: t.title, body: t.body, reproductionSteps: t.reproductionSteps, expectedBehavior: t.expectedBehavior, resourceName: t.resourceName, sortOrder: t.sortOrder, updatedAt: t.updatedAt, version: t.version })),
        assignableMembers: staff.map((m) => ({ id: m.id, name: m.name, image: m.image, discordId: m.discordId })),
        playbookFolders: NOTE_THREAD_CATEGORIES,
        roadmapStatuses: ROADMAP_STATUSES,
        incident: { statuses: INCIDENT_STATUSES, severities: INCIDENT_SEVERITIES },
        modlog: { categories: MODLOG_CATEGORIES, statuses: MODLOG_STATUSES },
        compensationStatuses: COMPENSATION_STATUSES,
      } };
    },
  }),
  route({
    method: "GET", path: "/home", scopes: ["issues:read"], tag: "Core", summary: "Home dashboard counts and recent activity",
    handler: async (input) => {
      const userId = input.api.userId;
      const [active, backlog, urgent, unassigned, mine, unreadNotifications, recent, incidents] = await Promise.all([
        db.issue.count({ where: { status: { in: ["OPEN", "IN_PROGRESS", "REVIEW"] } } }),
        db.issue.count({ where: { status: "BACKLOG" } }),
        db.issue.count({ where: { priority: "URGENT", status: { not: "DONE" } } }),
        db.issue.count({ where: { assignees: { none: {} }, status: "OPEN" } }),
        db.issue.count({ where: { assignees: { some: { userId } }, status: { not: "DONE" } } }),
        db.notification.count({ where: { userId, readAt: null } }),
        db.issue.findMany({ take: 8, orderBy: { updatedAt: "desc" }, include: { assignees: issueAssigneeInclude, parentIssue: { select: { id: true, publicKey: true } } } }),
        input.api.scopes.has("incidents:read") ? db.incident.findMany({ where: { status: { not: "RESOLVED" } }, take: 3, orderBy: { updatedAt: "desc" }, include: { assignee: { select: { id: true, name: true, image: true } } } }) : Promise.resolve([]),
      ]);
      return { body: {
        counts: { activeWorkItems: active, backlog, urgentNotDone: urgent, unassignedOpen: unassigned, assignedToMeNotDone: mine, unreadNotifications },
        recentIssues: recent.map(issueSummary),
        activeIncidents: incidents.map((i) => ({ id: i.id, title: i.title, status: i.status, severity: i.severity, assignee: user(i.assignee), updatedAt: i.updatedAt, version: i.version })),
      } };
    },
  }),
  route({
    method: "GET", path: "/events", scopes: [], tag: "Core", summary: "Change feed for polling",
    description: [
      "Every insert, update and delete (from the UI, Discord or the API) in order, including unassignments (`issue_assignee.delete`) and deletions.",
      "Call without `cursor` to get the current position, then poll with the returned `nextCursor`. Delivery is at-least-once; events become visible about 5 seconds after the change.",
      "Only entities your scopes can read are returned; notifications and saved views only for the token's member. Events are kept 30 days; an older cursor returns 410 and you should resync with list endpoints.",
    ].join(" "),
    query: [
      { name: "cursor", description: "nextCursor from the previous call." },
      { name: "since", description: "ISO 8601 timestamp to start from instead of a cursor (first sync)." },
      { name: "limit", description: "1-500, default 100." },
    ],
    handler: async (input) => {
      const limit = pageLimit(input.query, 100, 500);
      const visibleBefore = new Date(Date.now() - SETTLE_MS);
      const rawCursor = input.query.get("cursor");
      const since = input.query.get("since");
      let after: bigint | null = null;
      if (rawCursor !== null) {
        if (!/^\d{1,19}$/.test(rawCursor)) throw badRequest("cursor must be the nextCursor value from a previous call.");
        after = BigInt(rawCursor);
        const oldest = await db.changeEvent.findFirst({ orderBy: { id: "asc" }, select: { id: true } });
        if (oldest && after < oldest.id - BigInt(1)) throw new ApiError(410, "cursor_expired", "Events this old are no longer kept. Resync with the list endpoints, then poll from a fresh cursor.");
      } else if (since) {
        const at = new Date(since);
        if (!Number.isFinite(at.getTime())) throw badRequest("since must be an ISO 8601 timestamp.");
        const first = await db.changeEvent.findFirst({ where: { createdAt: { gt: at } }, orderBy: { id: "asc" }, select: { id: true } });
        after = first ? first.id - BigInt(1) : null;
        if (!first) {
          const latest = await db.changeEvent.findFirst({ where: { createdAt: { lte: visibleBefore } }, orderBy: { id: "desc" }, select: { id: true } });
          return { body: { events: [], nextCursor: (latest?.id ?? BigInt(0)).toString(), hasMore: false } };
        }
      } else {
        const latest = await db.changeEvent.findFirst({ where: { createdAt: { lte: visibleBefore } }, orderBy: { id: "desc" }, select: { id: true } });
        return { body: { events: [], nextCursor: (latest?.id ?? BigInt(0)).toString(), hasMore: false } };
      }

      const from = after ?? BigInt(0);
      // Scan in batches so filtered-out rows still advance the cursor.
      const allowed = Object.entries(EVENT_SCOPES).filter(([, scope]) => input.api.scopes.has(scope)).map(([entity]) => entity);
      const rows = await db.changeEvent.findMany({ where: { id: { gt: from }, createdAt: { lte: visibleBefore } }, orderBy: { id: "asc" }, take: limit + 1 });
      const page = rows.slice(0, limit);
      const visible = page.filter((row) => allowed.includes(row.entity) && (!PRIVATE_EVENTS.has(row.entity) || row.userId === input.api.userId));
      const issueIds = [...new Set(visible.filter((row) => ISSUE_EVENTS.has(row.entity)).map((row) => (row.entity === "issue" ? row.entityId : row.parentId)).filter((id): id is string => !!id))];
      const keys = new Map((await db.issue.findMany({ where: { id: { in: issueIds } }, select: { id: true, publicKey: true } })).map((row) => [row.id, formatIssueRef(row.publicKey, row.id)]));
      const nextCursor = (page.at(-1)?.id ?? from).toString();
      return { body: {
        events: visible.map((row) => {
          const issueId = ISSUE_EVENTS.has(row.entity) ? (row.entity === "issue" ? row.entityId : row.parentId) : null;
          return {
            id: row.id.toString(),
            type: `${row.entity}.${row.op}`,
            entity: row.entity,
            entityId: row.entityId,
            op: row.op,
            parentId: row.parentId,
            issueKey: issueId ? keys.get(issueId) ?? issueId : null,
            userId: row.userId,
            at: row.createdAt,
          };
        }),
        nextCursor,
        hasMore: rows.length > limit,
      } };
    },
  }),
];
