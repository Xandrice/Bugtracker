import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import {
  bulkUpdateIssues,
  createIssue,
  createIssueLink,
  createSubtask,
  createTeamNote,
  deleteIssue,
  deleteIssueComment,
  deleteIssueLink,
  markAllNotificationsRead,
  markNotificationRead,
  reorderBacklogIssue,
  toggleIssueWatch,
  unlinkSubtask,
  updateIssue,
  updateIssueAssignees,
  updateIssueComment,
  updateIssueWorkflow,
} from "@/app/actions";
import { deleteSavedView, globalSearch, saveSavedView } from "@/app/staff-actions";
import { retryDiscordComment, startIssueDiscordThread } from "@/app/issues/discord-actions";
import { saveTaskSchedule } from "@/app/roadmap/schedule-actions";
import { canAssignIssues, canDeleteIssues } from "@/lib/permissions";
import { issueAssigneeInclude } from "@/lib/issue-assignees";
import { ISSUE_ENUMS } from "@/lib/issue-validation";
import { formatIssueRef } from "@/lib/issue-ids";
import { loadIssueComments } from "@/lib/issue-comments";
import { ensureMissingBacklogRanks } from "@/lib/issue-backlog";
import { issueFormPrefillFromTemplate } from "@/lib/issue-templates";
import { badRequest, conflict, forbidden, notFound, ApiError } from "../http";
import { createdId, expectVersion, formData, resolveIssue, runAction } from "../bridge";
import { route, type RouteDef, type RouteInput } from "../router";
import { s } from "../schema";
import { activity, comment, discordThreadUrl, issueSummary, user, versioned } from "../serializers";
import { decodeCursor, encodeCursor, pageLimit } from "./paging";

const LINK_TYPES = ["BLOCKS", "BLOCKED_BY", "RELATES_TO", "DUPLICATES"] as const;

const summaryInclude = {
  assignees: issueAssigneeInclude,
  parentIssue: { select: { id: true, publicKey: true } },
  categories: { select: { id: true, name: true, color: true }, orderBy: { name: "asc" as const } },
  _count: { select: { subtasks: true } },
} satisfies Prisma.IssueInclude;

const issueFieldProps = {
  title: s.str({ minLength: 1, maxLength: 300 }),
  description: s.nullableStr({ maxLength: 50000 }),
  type: s.enum(ISSUE_ENUMS.type),
  priority: s.enum(ISSUE_ENUMS.priority),
  severity: s.enum(ISSUE_ENUMS.severity),
  status: s.enum(ISSUE_ENUMS.status),
  environment: s.nullableStr({ maxLength: 2000 }),
  tags: s.nullableStr({ maxLength: 2000, description: "Comma-separated tags." }),
  resourceName: s.nullableStr({ maxLength: 200 }),
  serverVersion: s.nullableStr({ maxLength: 200 }),
  reproductionSteps: s.nullableStr({ maxLength: 50000 }),
  expectedBehavior: s.nullableStr({ maxLength: 50000 }),
  label: s.nullableStr({ maxLength: 200 }),
  storyPoints: s.nullableInt({ minimum: 0, maximum: 2147483647 }),
  dueDate: s.date(),
  startDate: s.date("Scheduled start (YYYY-MM-DD). Requires a due date on or after it."),
  categoryIds: s.arr(s.str({ maxLength: 100 }), { maxItems: 100, description: "Schedule category ids (see GET /meta). Replaces the current set." }),
  assigneeIds: s.arr(s.str({ maxLength: 200 }), { maxItems: 100, description: "Member user ids (see GET /meta). Replaces all assignees; [] unassigns." }),
  discordPost: s.nullableStr({ maxLength: 300, description: "Discord forum post link or id to link; empty or null unlinks." }),
};

// ---------- helpers ----------

function text(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  return value === null ? "" : String(value);
}

function issueTextFields(body: Record<string, unknown>) {
  const fields: Record<string, string> = {};
  for (const key of ["title", "description", "type", "priority", "severity", "status", "environment", "tags", "resourceName", "serverVersion", "reproductionSteps", "expectedBehavior", "label", "storyPoints", "dueDate"]) {
    const value = text(body[key]);
    if (value !== undefined) fields[key] = value;
  }
  return fields;
}

function requireAssignPermission(input: RouteInput, ids: unknown) {
  if (ids !== undefined && !canAssignIssues(input.permissions)) throw forbidden("You do not have permission to assign issues.");
}

async function applySchedule(input: RouteInput, issueId: string, body: Record<string, unknown>) {
  if (!("startDate" in body) && !("categoryIds" in body)) return;
  const current = await db.issue.findUniqueOrThrow({ where: { id: issueId }, select: { startDate: true, dueDate: true, categories: { select: { id: true } } } });
  const day = (date: Date | null) => (date ? date.toISOString().slice(0, 10) : "");
  const start = "startDate" in body ? (body.startDate as string | null) ?? "" : day(current.startDate);
  const due = "dueDate" in body ? (body.dueDate as string | null) ?? "" : day(current.dueDate);
  const categories = "categoryIds" in body ? (body.categoryIds as string[]) : current.categories.map((c) => c.id);
  if (start && (!due || start > due)) throw badRequest("startDate requires a dueDate on or after it.", { fields: { "body.startDate": "Start date requires a due date on or after it." } });
  await runAction(input.api, () => saveTaskSchedule(formData({ id: issueId, startDate: start, dueDate: due, categoryId: categories })));
}

export async function loadIssueSummary(id: string) {
  const issue = await db.issue.findUnique({ where: { id }, include: summaryInclude });
  if (!issue) throw notFound("Issue");
  return issueSummary(issue);
}

async function loadIssueDetail(id: string) {
  const issue = await db.issue.findUnique({
    where: { id },
    include: {
      ...summaryInclude,
      reporter: { select: { id: true, name: true, image: true } },
      subtasks: { include: { assignees: issueAssigneeInclude, parentIssue: { select: { id: true, publicKey: true } }, _count: { select: { subtasks: true } } }, orderBy: { createdAt: "asc" } },
      outgoingLinks: { include: { target: { select: { id: true, publicKey: true, title: true, status: true } } }, orderBy: { createdAt: "asc" } },
      watchers: { include: { user: { select: { id: true, name: true, image: true } } }, orderBy: { createdAt: "asc" } },
      releaseIssues: { include: { release: { select: { id: true, name: true, status: true, targetDate: true } } } },
      parentIssue: { select: { id: true, publicKey: true, title: true } },
    },
  });
  if (!issue) throw notFound("Issue");
  // Same loader as the issue page (it also schedules the Discord catch-up sync).
  const { notes } = await loadIssueComments(issue.id, true);
  const activities = await db.issueActivity.findMany({
    where: { issueId: issue.id },
    include: { actor: { select: { id: true, name: true, image: true } } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 51,
  });
  const comments = notes.map((note) => comment(note as Parameters<typeof comment>[0], issue));
  const guildFromComments = notes.map((note) => (note.discordDelivery as { guildId?: unknown } | null)?.guildId).find((value): value is string => typeof value === "string");
  return {
    ...issueSummary(issue),
    parent: issue.parentIssue ? { key: formatIssueRef(issue.parentIssue.publicKey, issue.parentIssue.id), title: issue.parentIssue.title } : null,
    description: issue.description,
    reproductionSteps: issue.reproductionSteps,
    expectedBehavior: issue.expectedBehavior,
    environment: issue.environment,
    serverVersion: issue.serverVersion,
    reporter: user(issue.reporter),
    watchers: issue.watchers.map((row) => user(row.user)),
    implicitWatchers: "Reporter and assignees get status-change notifications without a watcher row.",
    subtasks: issue.subtasks.map((sub) => issueSummary(sub)),
    links: issue.outgoingLinks.map((link) => ({
      id: link.id,
      type: link.type,
      issue: { key: formatIssueRef(link.target.publicKey, link.target.id), title: link.target.title, status: link.target.status },
      createdAt: link.createdAt,
    })),
    milestones: issue.releaseIssues.map((row) => ({ id: row.release.id, name: row.release.name, status: row.release.status, targetDate: row.release.targetDate ? row.release.targetDate.toISOString().slice(0, 10) : null })),
    backlogRank: issue.backlogRank,
    discord: {
      threadId: issue.discordThreadId,
      channelId: issue.discordChannelId,
      threadUrl: discordThreadUrl(issue.discordThreadId, guildFromComments),
      syncedAt: issue.discordSyncedAt,
    },
    comments,
    attachments: comments.flatMap((c) => c.attachments.map((url) => ({ url, commentId: c.id }))),
    changeLog: activities.slice(0, 50).map(activity),
    changeLogNextCursor: activities.length > 50 ? activities[49].id : null,
  };
}

function issueWhere(input: RouteInput): Prisma.IssueWhereInput {
  const q = input.query;
  const and: Prisma.IssueWhereInput[] = [];
  const list = (name: string, allowed: readonly string[]) => {
    const raw = q.get(name);
    if (!raw) return undefined;
    const values = raw.split(",").map((v) => v.trim().toUpperCase()).filter(Boolean);
    const bad = values.filter((v) => !allowed.includes(v));
    if (bad.length) throw badRequest(`Unknown ${name}: ${bad.join(", ")}.`, { allowed });
    return values;
  };
  const statuses = q.get("status")?.toUpperCase() === "ACTIVE" ? ISSUE_ENUMS.status.filter((v) => v !== "DONE") : list("status", ISSUE_ENUMS.status);
  if (statuses) and.push({ status: { in: [...statuses] } });
  const types = list("type", ISSUE_ENUMS.type);
  if (types) and.push({ type: { in: types } });
  const priorities = list("priority", ISSUE_ENUMS.priority);
  if (priorities) and.push({ priority: { in: priorities } });
  const severities = list("severity", ISSUE_ENUMS.severity);
  if (severities) and.push({ severity: { in: severities } });

  const assignee = q.get("assignee");
  if (assignee === "me") and.push({ assignees: { some: { userId: input.api.userId } } });
  else if (assignee === "unassigned") and.push({ assignees: { none: {} } });
  else if (assignee) and.push({ assignees: { some: { userId: assignee } } });
  if (q.get("watching") === "true") and.push({ watchers: { some: { userId: input.api.userId } } });
  if (q.get("reporter") === "me") and.push({ reporterId: input.api.userId });

  const dateParam = (name: string) => {
    const raw = q.get(name);
    if (!raw) return undefined;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) throw badRequest(`${name} must be YYYY-MM-DD.`);
    return new Date(`${raw}T00:00:00.000Z`);
  };
  const dueBefore = dateParam("dueBefore");
  const dueAfter = dateParam("dueAfter");
  if (dueBefore) and.push({ dueDate: { lte: dueBefore } });
  if (dueAfter) and.push({ dueDate: { gte: dueAfter } });
  if (q.get("hasDueDate") === "true") and.push({ dueDate: { not: null } });
  if (q.get("hasDueDate") === "false") and.push({ dueDate: null });

  const since = q.get("updatedSince");
  if (since) {
    const date = new Date(since);
    if (!Number.isFinite(date.getTime())) throw badRequest("updatedSince must be an ISO 8601 timestamp.");
    and.push({ updatedAt: { gt: date } });
  }
  const search = q.get("search")?.trim();
  if (search) {
    if (search.length > 200) throw badRequest("search must be 200 characters or fewer.");
    and.push({ OR: [{ title: { contains: search, mode: "insensitive" } }, { description: { contains: search, mode: "insensitive" } }, { publicKey: { contains: search.toLowerCase() } }] });
  }
  const subtasks = q.get("subtasks") ?? "include";
  if (subtasks === "exclude") and.push({ parentIssueId: null });
  else if (subtasks === "only") and.push({ parentIssueId: { not: null } });
  else if (subtasks !== "include") throw badRequest("subtasks must be include, exclude or only.");
  return { AND: and };
}

/** Keyset pagination on (updatedAt, id). Stable under concurrent writes. */
async function listIssues(input: RouteInput, base: Prisma.IssueWhereInput = {}) {
  const limit = pageLimit(input.query, 50, 200);
  const ascending = (input.query.get("order") ?? "updated_desc") === "updated_asc";
  const cursor = decodeCursor<{ u: string; id: string }>(input.query.get("cursor"));
  const where: Prisma.IssueWhereInput = { AND: [base, issueWhere(input)] };
  if (cursor) {
    const at = new Date(cursor.u);
    (where.AND as Prisma.IssueWhereInput[]).push(ascending
      ? { OR: [{ updatedAt: { gt: at } }, { updatedAt: at, id: { gt: cursor.id } }] }
      : { OR: [{ updatedAt: { lt: at } }, { updatedAt: at, id: { lt: cursor.id } }] });
  }
  const direction = ascending ? "asc" : "desc";
  const rows = await db.issue.findMany({ where, include: summaryInclude, orderBy: [{ updatedAt: direction }, { id: direction }], take: limit + 1 });
  const page = rows.slice(0, limit);
  const last = page.at(-1);
  return {
    items: page.map(issueSummary),
    nextCursor: rows.length > limit && last ? encodeCursor({ u: last.updatedAt.toISOString(), id: last.id }) : null,
  };
}

const issueListQuery = [
  { name: "assignee", description: "`me`, `unassigned`, or a member user id." },
  { name: "status", description: "Comma-separated statuses, or `ACTIVE` (everything but DONE)." },
  { name: "type", description: "Comma-separated types." },
  { name: "priority", description: "Comma-separated priorities." },
  { name: "severity", description: "Comma-separated severities." },
  { name: "dueBefore", description: "Due on or before (YYYY-MM-DD)." },
  { name: "dueAfter", description: "Due on or after (YYYY-MM-DD)." },
  { name: "hasDueDate", description: "`true` or `false`." },
  { name: "updatedSince", description: "ISO 8601 timestamp; only issues updated after it. Use GET /events for deletions and unassignments." },
  { name: "search", description: "Matches title, description or key." },
  { name: "watching", description: "`true` for issues I explicitly watch." },
  { name: "reporter", description: "`me` for issues I reported." },
  { name: "subtasks", description: "`include` (default; subtasks are separate items with parentKey), `exclude` or `only`." },
  { name: "order", description: "`updated_desc` (default) or `updated_asc`." },
  { name: "cursor", description: "nextCursor from the previous page." },
  { name: "limit", description: "1-200, default 50." },
];

// ---------- routes ----------

export const issueRoutes: RouteDef[] = [
  route({
    method: "GET", path: "/issues", scopes: ["issues:read"], tag: "Issues", summary: "List issues and subtasks",
    query: issueListQuery,
    handler: async (input) => ({ body: await listIssues(input) }),
  }),
  route({
    method: "POST", path: "/issues", scopes: ["issues:write"], creates: true, tag: "Issues", summary: "Create an issue",
    description: "Runs the same code as the New issue form. If `discordPost` is already linked to an issue, that issue is returned with `existing: true`. Optional `templateSlug` fills any field you leave out from that issue template.",
    body: s.obj({ ...issueFieldProps, templateSlug: s.str({ maxLength: 100 }) }, []),
    handler: async (input) => {
      const body = { ...input.body };
      if (body.templateSlug) {
        const template = await db.issueTemplate.findFirst({ where: { slug: body.templateSlug, archivedAt: null } });
        if (!template) throw notFound("Issue template");
        const prefill = issueFormPrefillFromTemplate(template);
        for (const [field, value] of Object.entries({ type: prefill.type, priority: prefill.priority, severity: prefill.severity, title: prefill.title, description: prefill.description, reproductionSteps: prefill.reproductionSteps, expectedBehavior: prefill.expectedBehavior, resourceName: prefill.resourceName })) {
          if (body[field] === undefined && value) body[field] = value;
        }
      }
      if (!body.title?.trim()) throw badRequest("Check the highlighted fields.", { fields: { "body.title": "Required." } });
      requireAssignPermission(input, body.assigneeIds);
      if (body.startDate && (!body.dueDate || body.startDate > body.dueDate)) throw badRequest("startDate requires a dueDate on or after it.");
      const fields = issueTextFields(body);
      if (body.discordPost) fields.discordPostId = body.discordPost;
      const outcome = await runAction(input.api, () => createIssue(formData(fields)));
      let id = createdId(input.api, "Issue");
      if (!id && outcome.redirectedTo) {
        const ref = outcome.redirectedTo.split("/issues/")[1]?.split(/[?#]/)[0];
        if (ref) id = (await resolveIssue(decodeURIComponent(ref))).id;
        input.target = { type: "issue", id: id ?? undefined };
        return { status: 200, body: { existing: true, issue: id ? await loadIssueSummary(id) : null } };
      }
      if (!id) throw new ApiError(500, "internal_error", "The issue was not created.");
      input.target = { type: "issue", id };
      if (body.assigneeIds?.length) await runAction(input.api, () => updateIssueAssignees(id!, body.assigneeIds));
      await applySchedule(input, id, body);
      return { status: 201, body: { existing: false, issue: await loadIssueDetail(id) } };
    },
  }),
  route({
    method: "POST", path: "/issues/bulk", scopes: ["issues:write"], tag: "Triage", summary: "Bulk edit up to 100 issues",
    description: "Same as triage bulk edit. Missing or refused rows are reported in `skipped`; the rest are saved.",
    body: s.obj({
      keys: s.arr(s.str({ maxLength: 200 }), { minItems: 1, maxItems: 100 }),
      updates: s.obj({ type: s.enum(ISSUE_ENUMS.type), priority: s.enum(ISSUE_ENUMS.priority), status: s.enum(ISSUE_ENUMS.status), assigneeIds: s.arr(s.str({ maxLength: 200 }), { maxItems: 100 }) }),
    }, ["keys", "updates"]),
    handler: async (input) => {
      requireAssignPermission(input, input.body.updates.assigneeIds);
      const resolved = await db.issue.findMany({ where: { OR: [{ publicKey: { in: input.body.keys.map((k: string) => k.toLowerCase()) } }, { id: { in: input.body.keys } }] }, select: { id: true, publicKey: true } });
      const found = new Set(resolved.flatMap((row) => [row.id, row.publicKey]));
      const missing = (input.body.keys as string[]).filter((key) => !found.has(key) && !found.has(key.toLowerCase()));
      const { result } = await runAction(input.api, () => bulkUpdateIssues(resolved.map((row) => row.id), input.body.updates));
      const ref = new Map(resolved.map((row) => [row.id, formatIssueRef(row.publicKey, row.id)]));
      return { body: {
        updated: result?.updated ?? 0,
        skipped: [...missing.map((key) => ({ key, error: "Issue not found." })), ...(result?.skipped ?? []).map((row) => ({ key: ref.get(row.id) ?? row.id, error: row.error }))],
        items: (result?.issues ?? []).length ? (await db.issue.findMany({ where: { id: { in: result!.issues!.map((i) => i.id) } }, include: summaryInclude })).map(issueSummary) : [],
      } };
    },
  }),
  route({
    method: "GET", path: "/issues/{key}", scopes: ["issues:read"], tag: "Issues", summary: "Get an issue with comments, subtasks, links and change log",
    handler: async (input) => ({ body: await loadIssueDetail((await resolveIssue(input.params.key)).id) }),
  }),
  route({
    method: "PATCH", path: "/issues/{key}", scopes: ["issues:write"], tag: "Issues", summary: "Edit an issue",
    description: "Send only the fields to change plus the current `version`. Status changes post to the linked Discord thread and notify watchers exactly as the UI does.",
    body: s.obj({ version: s.version(), ...issueFieldProps }, ["version"]),
    handler: async (input) => {
      const issue = await resolveIssue(input.params.key);
      input.target = { type: "issue", id: issue.id };
      const body = input.body;
      requireAssignPermission(input, body.assigneeIds);
      expectVersion(input.api, "Issue", issue.id, body.version, issue.version);
      const scheduled = "startDate" in body || "categoryIds" in body;
      const fields = issueTextFields(body);
      if (scheduled) delete fields.dueDate;
      if ("discordPost" in body) fields.discordPostId = body.discordPost ?? "";
      if (Object.keys(fields).length) await runAction(input.api, () => updateIssue(issue.id, formData(fields)));
      if (body.assigneeIds) await runAction(input.api, () => updateIssueAssignees(issue.id, body.assigneeIds));
      await applySchedule(input, issue.id, body);
      return { body: await loadIssueDetail(issue.id) };
    },
  }),
  route({
    method: "DELETE", path: "/issues/{key}", scopes: ["issues:write"], destructive: true, tag: "Issues", summary: "Delete an issue",
    handler: async (input) => {
      const issue = await resolveIssue(input.params.key);
      input.target = { type: "issue", id: issue.id };
      if (!canDeleteIssues(input.permissions)) throw forbidden();
      await runAction(input.api, () => deleteIssue(formData({ issueId: issue.id })));
      return { status: 204 };
    },
  }),
  ...(["resolve", "reopen"] as const).map((action) => route({
    method: "POST", path: `/issues/{key}/${action}`, scopes: ["issues:write"], tag: "Issues",
    summary: action === "resolve" ? "Resolve an issue (status DONE)" : "Reopen an issue (status OPEN)",
    body: s.obj({ version: s.version() }),
    handler: async (input) => {
      const issue = await resolveIssue(input.params.key);
      input.target = { type: "issue", id: issue.id };
      expectVersion(input.api, "Issue", issue.id, input.body.version, issue.version);
      await runAction(input.api, () => updateIssueWorkflow(issue.id, { status: action === "resolve" ? "DONE" : "OPEN" }));
      return { body: await loadIssueSummary(issue.id) };
    },
  })),
  route({
    method: "POST", path: "/issues/{key}/claim", scopes: ["issues:write"], tag: "Issues", summary: "Assign to me if still unassigned",
    description: "Atomic: succeeds only if the issue has no assignees when the write happens; otherwise 409 `already_assigned` with the current assignees. Claiming an issue you alone already hold returns 200.",
    handler: async (input) => {
      const issue = await resolveIssue(input.params.key);
      input.target = { type: "issue", id: issue.id };
      if (!canAssignIssues(input.permissions)) throw forbidden("You do not have permission to assign issues.");
      const assigned = async () => (await db.issueAssignee.findMany({ where: { issueId: issue.id }, include: { user: { select: { id: true, name: true, image: true } } } })).map((row) => user(row.user));
      const current = await assigned();
      if (current.length === 1 && current[0]?.id === input.api.userId) return { body: { claimed: true, alreadyYours: true, issue: await loadIssueSummary(issue.id) } };
      if (current.length) throw conflict("already_assigned", "This issue is already assigned.", { assignees: current });
      // Guard the write with the version we just read: any concurrent edit (including
      // another claim) makes it fail instead of overwriting.
      expectVersion(input.api, "Issue", issue.id, issue.version, issue.version);
      try {
        await runAction(input.api, () => updateIssueAssignees(issue.id, [input.api.userId]));
      } catch (error) {
        if (error instanceof ApiError && error.code === "version_conflict") {
          const now = await assigned();
          if (now.length && !(now.length === 1 && now[0]?.id === input.api.userId)) throw conflict("already_assigned", "This issue was just assigned to someone else.", { assignees: now });
        }
        throw error;
      }
      return { body: { claimed: true, alreadyYours: false, issue: await loadIssueSummary(issue.id) } };
    },
  }),
  route({
    method: "GET", path: "/issues/{key}/changelog", scopes: ["issues:read"], tag: "Issues", summary: "Change log, newest first",
    query: [{ name: "cursor", description: "changeLogNextCursor / nextCursor from the previous page." }],
    handler: async (input) => {
      const issue = await resolveIssue(input.params.key);
      const cursor = input.query.get("cursor");
      const rows = await db.issueActivity.findMany({
        where: { issueId: issue.id },
        include: { actor: { select: { id: true, name: true, image: true } } },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 51,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });
      return { body: { items: rows.slice(0, 50).map(activity), nextCursor: rows.length > 50 ? rows[49].id : null } };
    },
  }),

  // ----- comments -----
  route({
    method: "GET", path: "/issues/{key}/comments", scopes: ["issues:read"], tag: "Comments", summary: "List comments (oldest first)",
    handler: async (input) => {
      const ref = await resolveIssue(input.params.key);
      const issue = await db.issue.findUniqueOrThrow({ where: { id: ref.id }, select: { id: true, publicKey: true, discordThreadId: true } });
      const { notes } = await loadIssueComments(issue.id, true);
      return { body: { items: notes.map((note) => comment(note as Parameters<typeof comment>[0], issue)) } };
    },
  }),
  route({
    method: "POST", path: "/issues/{key}/comments", scopes: ["issues:write"], creates: true, tag: "Comments", summary: "Add a comment",
    description: "`internal` is required. `false` posts the comment to the linked Discord thread (when there is one) and DMs mentioned or watching members; `true` keeps it on the panel only.",
    body: s.obj({ body: s.str({ minLength: 1, maxLength: 20000 }), internal: s.bool("true = staff-only, never sent to Discord.") }, ["body", "internal"]),
    handler: async (input) => {
      const ref = await resolveIssue(input.params.key);
      input.target = { type: "issue", id: ref.id };
      if (typeof input.body.internal !== "boolean") throw badRequest("internal must be true or false.");
      await runAction(input.api, () => createTeamNote(formData({ issueId: ref.id, content: input.body.body, internal: input.body.internal ? "true" : "false" })));
      const noteId = createdId(input.api, "Note");
      if (!noteId) throw new ApiError(500, "internal_error", "The comment was not saved.");
      input.target = { type: "comment", id: noteId };
      const [note, issue] = await Promise.all([
        db.note.findUniqueOrThrow({ where: { id: noteId }, include: { author: { select: { id: true, name: true, image: true } } } }),
        db.issue.findUniqueOrThrow({ where: { id: ref.id }, select: { id: true, publicKey: true, discordThreadId: true } }),
      ]);
      return { status: 201, body: comment(note, issue) };
    },
  }),
  route({
    method: "PATCH", path: "/comments/{id}", scopes: ["issues:write"], tag: "Comments", summary: "Edit a comment",
    description: "Edits are re-sent to Discord for comments that were posted there. Comments from Discord cannot be edited.",
    body: s.obj({ body: s.str({ minLength: 1, maxLength: 20000 }), version: s.version() }, ["body", "version"]),
    handler: async (input) => {
      const note = await db.note.findUnique({ where: { id: input.params.id }, select: { id: true, issueId: true, version: true } });
      if (!note?.issueId) throw notFound("Comment");
      input.target = { type: "comment", id: note.id };
      expectVersion(input.api, "Note", note.id, input.body.version, note.version);
      await runAction(input.api, () => updateIssueComment(formData({ noteId: note.id, issueId: note.issueId, content: input.body.body })));
      const [updated, issue] = await Promise.all([
        db.note.findUniqueOrThrow({ where: { id: note.id }, include: { author: { select: { id: true, name: true, image: true } } } }),
        db.issue.findUniqueOrThrow({ where: { id: note.issueId }, select: { id: true, publicKey: true, discordThreadId: true } }),
      ]);
      return { body: comment(updated, issue) };
    },
  }),
  route({
    method: "DELETE", path: "/comments/{id}", scopes: ["issues:write"], destructive: true, tag: "Comments", summary: "Delete a comment (also removes the Discord copy)",
    handler: async (input) => {
      const note = await db.note.findUnique({ where: { id: input.params.id }, select: { id: true, issueId: true } });
      if (!note?.issueId) throw notFound("Comment");
      input.target = { type: "comment", id: note.id };
      await runAction(input.api, () => deleteIssueComment(formData({ noteId: note.id, issueId: note.issueId })));
      return { status: 204 };
    },
  }),
  route({
    method: "POST", path: "/comments/{id}/retry-discord", scopes: ["issues:write"], tag: "Comments", summary: "Retry sending a failed comment to Discord",
    handler: async (input) => {
      input.target = { type: "comment", id: input.params.id };
      await runAction(input.api, () => retryDiscordComment(input.params.id));
      const note = await db.note.findUniqueOrThrow({ where: { id: input.params.id }, select: { discordSyncStatus: true } });
      return { body: { syncStatus: note.discordSyncStatus } };
    },
  }),

  // ----- subtasks & links -----
  route({
    method: "POST", path: "/issues/{key}/subtasks", scopes: ["issues:write"], creates: true, tag: "Subtasks", summary: "Create a subtask",
    body: s.obj({ title: s.str({ minLength: 1, maxLength: 300 }), type: s.enum(ISSUE_ENUMS.type), priority: s.enum(ISSUE_ENUMS.priority), assigneeIds: issueFieldProps.assigneeIds }, ["title"]),
    handler: async (input) => {
      const parent = await resolveIssue(input.params.key);
      if (parent.parentIssueId) throw badRequest("Subtasks cannot have their own subtasks.");
      requireAssignPermission(input, input.body.assigneeIds);
      await runAction(input.api, () => createSubtask(formData({ parentIssueId: parent.id, title: input.body.title, type: input.body.type, priority: input.body.priority })));
      const id = createdId(input.api, "Issue");
      if (!id) throw new ApiError(500, "internal_error", "The subtask was not created.");
      input.target = { type: "issue", id };
      if (input.body.assigneeIds?.length) await runAction(input.api, () => updateIssueAssignees(id, input.body.assigneeIds));
      return { status: 201, body: await loadIssueSummary(id) };
    },
  }),
  route({
    method: "DELETE", path: "/issues/{key}/subtasks/{subtaskKey}", scopes: ["issues:write"], tag: "Subtasks", summary: "Detach a subtask (it becomes a normal issue)",
    handler: async (input) => {
      const parent = await resolveIssue(input.params.key);
      const sub = await resolveIssue(input.params.subtaskKey);
      if (sub.parentIssueId !== parent.id) throw notFound("Subtask");
      input.target = { type: "issue", id: sub.id };
      await runAction(input.api, () => unlinkSubtask(formData({ subtaskId: sub.id, parentIssueId: parent.id })));
      return { status: 204 };
    },
  }),
  route({
    method: "POST", path: "/issues/{key}/links", scopes: ["issues:write"], creates: true, tag: "Links", summary: "Link two issues",
    description: "Creates the link and its inverse (BLOCKS <-> BLOCKED_BY).",
    body: s.obj({ targetKey: s.str({ minLength: 1, maxLength: 200 }), type: s.enum(LINK_TYPES) }, ["targetKey", "type"]),
    handler: async (input) => {
      const source = await resolveIssue(input.params.key);
      input.target = { type: "issue", id: source.id };
      await runAction(input.api, () => createIssueLink(formData({ sourceId: source.id, targetRef: input.body.targetKey, linkType: input.body.type })));
      return { status: 201, body: (await loadIssueDetail(source.id)).links };
    },
  }),
  route({
    method: "DELETE", path: "/issues/{key}/links/{linkId}", scopes: ["issues:write"], tag: "Links", summary: "Remove a link (and its inverse)",
    handler: async (input) => {
      const source = await resolveIssue(input.params.key);
      const link = await db.issueLink.findUnique({ where: { id: input.params.linkId } });
      if (!link || link.sourceId !== source.id) throw notFound("Link");
      input.target = { type: "issue", id: source.id };
      await runAction(input.api, () => deleteIssueLink(formData({ linkId: link.id, sourceId: source.id })));
      return { status: 204 };
    },
  }),

  // ----- watching & Discord -----
  ...(["PUT", "DELETE"] as const).map((method) => route({
    method, path: "/issues/{key}/watch", scopes: ["issues:write"], tag: "Issues", summary: method === "PUT" ? "Watch an issue" : "Stop watching an issue",
    handler: async (input) => {
      const issue = await resolveIssue(input.params.key);
      input.target = { type: "issue", id: issue.id };
      await runAction(input.api, () => toggleIssueWatch(formData({ issueId: issue.id, watch: method === "PUT" ? "true" : "false" })));
      return { body: { watching: method === "PUT" } };
    },
  })),
  route({
    method: "POST", path: "/issues/{key}/discord-thread", scopes: ["issues:write"], tag: "Issues", summary: "Start a Discord forum thread for the issue",
    description: "Uses the configured bugs or suggestions forum. If the issue already has a thread, returns it unchanged.",
    handler: async (input) => {
      const issue = await resolveIssue(input.params.key);
      input.target = { type: "issue", id: issue.id };
      await runAction(input.api, () => startIssueDiscordThread(issue.id));
      const after = await db.issue.findUniqueOrThrow({ where: { id: issue.id }, select: { discordThreadId: true, discordChannelId: true } });
      return { body: { threadId: after.discordThreadId, channelId: after.discordChannelId, threadUrl: discordThreadUrl(after.discordThreadId) } };
    },
  }),

  // ----- backlog, board, triage, search -----
  route({
    method: "GET", path: "/backlog", scopes: ["issues:read"], tag: "Backlog", summary: "Backlog in ranked order",
    handler: async () => {
      await ensureMissingBacklogRanks();
      const rows = await db.issue.findMany({ where: { status: "BACKLOG" }, include: summaryInclude, orderBy: [{ backlogRank: { sort: "asc", nulls: "last" } }, { id: "asc" }] });
      return { body: { items: rows.map((row, index) => ({ ...issueSummary(row), position: index + 1 })) } };
    },
  }),
  route({
    method: "POST", path: "/backlog/reorder", scopes: ["issues:write"], tag: "Backlog", summary: "Move a backlog issue between two others",
    description: "Give the neighbours it should sit between (either may be null for the top or bottom), as when dragging in the UI.",
    body: s.obj({ key: s.str({ minLength: 1 }), afterKey: s.nullableStr(), beforeKey: s.nullableStr() }, ["key"]),
    handler: async (input) => {
      const issue = await resolveIssue(input.body.key);
      input.target = { type: "issue", id: issue.id };
      const afterId = input.body.afterKey ? (await resolveIssue(input.body.afterKey)).id : null;
      const beforeId = input.body.beforeKey ? (await resolveIssue(input.body.beforeKey)).id : null;
      await runAction(input.api, () => reorderBacklogIssue(issue.id, afterId, beforeId));
      return { body: await loadIssueSummary(issue.id) };
    },
  }),
  route({
    method: "GET", path: "/board", scopes: ["issues:read"], tag: "Board", summary: "Main board columns",
    description: "Columns by status, most recently updated first (the board has no manual order). Move a card with PATCH /issues/{key} `status`.",
    query: [{ name: "assignee", description: "`me` to show only my cards (and my subtasks)." }],
    handler: async (input) => {
      const mine = input.query.get("assignee") === "me";
      const filter: Prisma.IssueWhereInput = mine ? { assignees: { some: { userId: input.api.userId } } } : {};
      const rows = await db.issue.findMany({ where: filter, include: summaryInclude, orderBy: [{ updatedAt: "desc" }, { id: "desc" }] });
      const columns = ISSUE_ENUMS.status.map((status) => ({ status, items: rows.filter((row) => row.status === status).map(issueSummary) }));
      return { body: { columns } };
    },
  }),
  route({
    method: "GET", path: "/triage", scopes: ["issues:read"], tag: "Triage", summary: "Triage queue (unassigned OPEN issues)",
    query: issueListQuery.filter((q) => ["type", "priority", "search", "cursor", "limit", "order"].includes(q.name)),
    handler: async (input) => ({ body: await listIssues(input, { status: "OPEN", assignees: { none: {} } }) }),
  }),
  route({
    method: "GET", path: "/search", scopes: ["issues:read"], tag: "Search", summary: "Global search (issues, notes, members, mod log)",
    query: [{ name: "q", description: "At least 2 characters.", required: true }],
    handler: async (input) => {
      const { result } = await runAction(input.api, () => globalSearch(input.query.get("q") ?? ""));
      const results = result ?? { issues: [], notes: [], members: [], reports: [] };
      return { body: {
        issues: results.issues.map((issue) => ({ key: issue.ref, title: issue.title, status: issue.status, type: issue.type })),
        notes: results.notes,
        members: input.api.scopes.has("members:read") ? results.members : [],
        modlog: input.api.scopes.has("modlog:read") ? results.reports : [],
      } };
    },
  }),

  // ----- saved views -----
  route({
    method: "GET", path: "/saved-views", scopes: ["issues:read"], tag: "Saved views", summary: "My saved issue views",
    handler: async (input) => {
      const views = await db.savedView.findMany({ where: { userId: input.api.userId }, orderBy: { updatedAt: "desc" } });
      return { body: { items: views.map((view) => ({ id: view.id, name: view.name, filters: safeJson(view.filters), createdAt: view.createdAt, ...versioned(view) })) } };
    },
  }),
  route({
    method: "POST", path: "/saved-views", scopes: ["issues:write"], creates: true, tag: "Saved views", summary: "Save an issue view",
    body: s.obj({
      name: s.str({ minLength: 1, maxLength: 100 }),
      filters: s.obj({ priority: s.str({ maxLength: 50 }), status: s.str({ maxLength: 50 }), type: s.str({ maxLength: 50 }), assignee: s.str({ maxLength: 200 }), search: s.str({ maxLength: 200 }), sort: s.str({ maxLength: 50 }), direction: s.enum(["asc", "desc"]) }),
    }, ["name", "filters"]),
    handler: async (input) => {
      const { result } = await runAction(input.api, () => saveSavedView(input.body.name, input.body.filters));
      const view = (result as { view?: { id: string; name: string; filters: string; createdAt: Date; updatedAt: Date; version: number } } | undefined)?.view;
      if (!view) throw new ApiError(500, "internal_error", "The view was not saved.");
      input.target = { type: "saved_view", id: view.id };
      return { status: 201, body: { id: view.id, name: view.name, filters: safeJson(view.filters), createdAt: view.createdAt, ...versioned(view) } };
    },
  }),
  route({
    method: "DELETE", path: "/saved-views/{id}", scopes: ["issues:write"], tag: "Saved views", summary: "Delete one of my saved views",
    handler: async (input) => {
      const view = await db.savedView.findFirst({ where: { id: input.params.id, userId: input.api.userId }, select: { id: true } });
      if (!view) throw notFound("Saved view");
      input.target = { type: "saved_view", id: view.id };
      await runAction(input.api, () => deleteSavedView(view.id));
      return { status: 204 };
    },
  }),

  // ----- notifications -----
  route({
    method: "GET", path: "/notifications", scopes: ["issues:read"], tag: "Notifications", summary: "My notifications, newest first",
    query: [{ name: "unread", description: "`true` for unread only." }, { name: "cursor", description: "nextCursor from the previous page." }, { name: "limit", description: "1-100, default 50." }],
    handler: async (input) => {
      const limit = pageLimit(input.query, 50, 100);
      const cursor = input.query.get("cursor");
      const where: Prisma.NotificationWhereInput = { userId: input.api.userId, ...(input.query.get("unread") === "true" ? { readAt: null } : {}) };
      const [rows, unreadCount] = await Promise.all([
        db.notification.findMany({ where, include: { actor: { select: { id: true, name: true, image: true } } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: limit + 1, ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}) }),
        db.notification.count({ where: { userId: input.api.userId, readAt: null } }),
      ]);
      const keys = new Map((await db.issue.findMany({ where: { id: { in: rows.map((row) => row.issueId).filter((id): id is string => !!id) } }, select: { id: true, publicKey: true } })).map((row) => [row.id, formatIssueRef(row.publicKey, row.id)]));
      return { body: {
        unreadCount,
        items: rows.slice(0, limit).map((row) => ({ id: row.id, type: row.type, title: row.title, body: row.body, link: row.link, issueKey: row.issueId ? keys.get(row.issueId) ?? null : null, actor: user(row.actor), readAt: row.readAt, createdAt: row.createdAt, updatedAt: row.readAt ?? row.createdAt, version: row.readAt ? 2 : 1 })),
        nextCursor: rows.length > limit ? rows[limit - 1].id : null,
      } };
    },
  }),
  route({
    method: "POST", path: "/notifications/{id}/read", scopes: ["issues:write"], tag: "Notifications", summary: "Mark one notification read",
    handler: async (input) => {
      const row = await db.notification.findFirst({ where: { id: input.params.id, userId: input.api.userId }, select: { id: true } });
      if (!row) throw notFound("Notification");
      input.target = { type: "notification", id: row.id };
      await runAction(input.api, () => markNotificationRead(row.id));
      return { status: 204 };
    },
  }),
  route({
    method: "POST", path: "/notifications/read-all", scopes: ["issues:write"], tag: "Notifications", summary: "Mark all my notifications read",
    handler: async (input) => {
      await runAction(input.api, () => markAllNotificationsRead());
      return { status: 204 };
    },
  }),
];

function safeJson(value: string) {
  try {
    return JSON.parse(value);
  } catch {
    return {};
  }
}

