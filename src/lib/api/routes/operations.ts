import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { createTeamNote, deleteTeamReply, deleteTeamThread, updateTeamThread } from "@/app/actions";
import { createIncident, createPlayerReport, getModLogMembers, updateIncidentStatus, updatePlayerReportStatus } from "@/app/staff-actions";
import { deleteRoadmapMilestone, saveRoadmapMilestone } from "@/app/roadmap/actions";
import { deleteScheduleCategory, moveScheduleItem, saveScheduleCategory } from "@/app/roadmap/schedule-actions";
import { canManageIncidents, canManageNote, canManageReports, canManageRoadmap } from "@/lib/permissions";
import { NOTE_THREAD_CATEGORIES, normalizeNoteThreadCategory } from "@/lib/note-categories";
import { ROADMAP_STATUSES, ganttItems, parseRoadmapDate } from "@/lib/roadmap";
import { formatIssueRef } from "@/lib/issue-ids";
import { ApiError, badRequest, forbidden, notFound } from "../http";
import { createdId, expectVersion, formData, runAction } from "../bridge";
import { route, type RouteDef } from "../router";
import { s } from "../schema";
import { user, versioned } from "../serializers";
import { INCIDENT_SEVERITIES, INCIDENT_STATUSES, MODLOG_CATEGORIES, MODLOG_STATUSES } from "./core";
import { pageLimit, searchTerm } from "./paging";

const day = (date: Date | null | undefined) => (date ? date.toISOString().slice(0, 10) : null);
const issueRef = (issue: { id: string; publicKey: string | null; title: string; status: string }) => ({ key: formatIssueRef(issue.publicKey, issue.id), title: issue.title, status: issue.status });
const userSelect = { select: { id: true, name: true, image: true } } as const;

// ---------- roadmap ----------

const milestoneInclude = {
  categories: { orderBy: { name: "asc" as const } },
  issues: { select: { issue: { select: { id: true, publicKey: true, title: true, status: true } } }, orderBy: { createdAt: "asc" as const } },
  author: userSelect,
} satisfies Prisma.ReleaseInclude;

type MilestoneRow = Prisma.ReleaseGetPayload<{ include: typeof milestoneInclude }>;

function milestone(row: MilestoneRow) {
  const issues = row.issues.map((link) => link.issue);
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    status: row.status,
    startDate: day(row.startDate),
    targetDate: day(row.targetDate),
    categories: row.categories.map((c) => ({ id: c.id, name: c.name, color: c.color })),
    issues: issues.map(issueRef),
    progress: { done: issues.filter((issue) => issue.status === "DONE").length, total: issues.length },
    author: user(row.author),
    createdAt: row.createdAt,
    ...versioned(row),
  };
}

const milestoneBody = (required: string[]) => s.obj({
  version: s.version(),
  name: s.str({ minLength: 1, maxLength: 200 }),
  description: s.nullableStr({ maxLength: 10000 }),
  status: s.enum(ROADMAP_STATUSES),
  startDate: s.date("Optional; requires targetDate on or after it."),
  targetDate: s.date(),
  categoryIds: s.arr(s.str({ maxLength: 100 }), { maxItems: 100 }),
  issueKeys: s.arr(s.str({ maxLength: 200 }), { maxItems: 100, description: "Linked issues. Replaces the current list." }),
}, required);

async function issueIdsForKeys(keys: string[]): Promise<string[]> {
  const rows = await db.issue.findMany({ where: { OR: [{ publicKey: { in: keys.map((k) => k.toLowerCase()) } }, { id: { in: keys } }] }, select: { id: true, publicKey: true } });
  const missing = keys.filter((key) => !rows.some((row) => row.id === key || row.publicKey === key.toLowerCase()));
  if (missing.length) throw badRequest(`Unknown issue key(s): ${missing.join(", ")}.`);
  return rows.map((row) => row.id);
}

async function saveMilestone(id: string, body: Record<string, any>, current: MilestoneRow | null) { // eslint-disable-line @typescript-eslint/no-explicit-any
  const pick = (key: string, fallback: unknown) => (key in body ? body[key] : fallback);
  const issueIds = "issueKeys" in body ? await issueIdsForKeys(body.issueKeys) : (current?.issues.map((link) => link.issue.id) ?? []);
  return formData({
    id,
    name: pick("name", current?.name ?? ""),
    description: pick("description", current?.description ?? "") ?? "",
    status: pick("status", current?.status ?? "PLANNED"),
    startDate: pick("startDate", day(current?.startDate)) ?? "",
    targetDate: pick("targetDate", day(current?.targetDate)) ?? "",
    categoryId: pick("categoryIds", current?.categories.map((c) => c.id) ?? []),
    issueId: issueIds,
  });
}

const roadmapRoutes: RouteDef[] = [
  route({
    method: "GET", path: "/roadmap", scopes: ["roadmap:read"], tag: "Roadmap", summary: "Milestones, categories, scheduled tasks and the Gantt items",
    handler: async () => {
      const [releases, categories, tasks] = await Promise.all([
        db.release.findMany({ include: milestoneInclude, orderBy: [{ targetDate: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }] }),
        db.scheduleCategory.findMany({ orderBy: { name: "asc" } }),
        db.issue.findMany({ where: { startDate: { not: null }, dueDate: { not: null } }, select: { id: true, publicKey: true, title: true, status: true, startDate: true, dueDate: true, version: true, updatedAt: true, categories: { orderBy: { name: "asc" } } }, orderBy: [{ startDate: "asc" }, { id: "asc" }] }),
      ]);
      const milestones = releases.map(milestone);
      const scheduled = tasks.map((task) => ({ ...issueRef(task), id: task.id, publicKey: task.publicKey, startDate: day(task.startDate)!, dueDate: day(task.dueDate)!, categories: task.categories.map((c) => ({ id: c.id, name: c.name, color: c.color })), updatedAt: task.updatedAt, version: task.version }));
      return { body: {
        milestones,
        categories: categories.map((c) => ({ id: c.id, name: c.name, color: c.color, updatedAt: c.updatedAt, version: c.version })),
        scheduledTasks: scheduled.map(({ id: _id, publicKey: _key, ...task }) => task), // eslint-disable-line @typescript-eslint/no-unused-vars
        gantt: ganttItems(milestones.map((m) => ({ ...m, issues: [] })), scheduled.map((t) => ({ id: t.id, publicKey: t.publicKey, title: t.title, status: t.status, startDate: t.startDate, dueDate: t.dueDate, categories: t.categories }))).map((item) => ({ ...item, key: item.kind === "ISSUE" ? scheduled.find((t) => t.id === item.id)?.key ?? item.id : null })),
      } };
    },
  }),
  route({
    method: "GET", path: "/milestones/{id}", scopes: ["roadmap:read"], tag: "Roadmap", summary: "Get a milestone",
    handler: async (input) => {
      const row = await db.release.findUnique({ where: { id: input.params.id }, include: milestoneInclude });
      if (!row) throw notFound("Milestone");
      return { body: milestone(row) };
    },
  }),
  route({
    method: "POST", path: "/milestones", scopes: ["roadmap:write"], creates: true, tag: "Roadmap", summary: "Create a milestone",
    body: milestoneBody(["name", "status"]),
    handler: async (input) => {
      if (!canManageRoadmap(input.permissions)) throw forbidden("You do not have permission to manage the roadmap.");
      const form = await saveMilestone("", input.body, null);
      await runAction(input.api, () => saveRoadmapMilestone(form));
      const id = createdId(input.api, "Release");
      if (!id) throw new ApiError(500, "internal_error", "The milestone was not created.");
      input.target = { type: "milestone", id };
      return { status: 201, body: milestone(await db.release.findUniqueOrThrow({ where: { id }, include: milestoneInclude })) };
    },
  }),
  route({
    method: "PATCH", path: "/milestones/{id}", scopes: ["roadmap:write"], tag: "Roadmap", summary: "Edit a milestone",
    body: milestoneBody(["version"]),
    handler: async (input) => {
      const current = await db.release.findUnique({ where: { id: input.params.id }, include: milestoneInclude });
      if (!current) throw notFound("Milestone");
      input.target = { type: "milestone", id: current.id };
      expectVersion(input.api, "Release", current.id, input.body.version, current.version);
      await runAction(input.api, async () => saveRoadmapMilestone(await saveMilestone(current.id, input.body, current)));
      return { body: milestone(await db.release.findUniqueOrThrow({ where: { id: current.id }, include: milestoneInclude })) };
    },
  }),
  route({
    method: "DELETE", path: "/milestones/{id}", scopes: ["roadmap:write"], destructive: true, tag: "Roadmap", summary: "Delete a milestone (its issues are kept)",
    handler: async (input) => {
      input.target = { type: "milestone", id: input.params.id };
      if (!(await db.release.findUnique({ where: { id: input.params.id }, select: { id: true } }))) throw notFound("Milestone");
      await runAction(input.api, () => deleteRoadmapMilestone(input.params.id));
      return { status: 204 };
    },
  }),
  route({
    method: "POST", path: "/schedule-categories", scopes: ["roadmap:write"], creates: true, tag: "Roadmap", summary: "Create a schedule category",
    body: s.obj({ name: s.str({ minLength: 1, maxLength: 60 }), color: s.str({ pattern: "^#[0-9A-Fa-f]{6}$", description: "Six-digit hex, e.g. #4363D8." }) }, ["name", "color"]),
    handler: async (input) => {
      await runAction(input.api, () => saveScheduleCategory(formData({ id: "", name: input.body.name, color: input.body.color })));
      const id = createdId(input.api, "ScheduleCategory");
      if (!id) throw new ApiError(500, "internal_error", "The category was not created.");
      input.target = { type: "schedule_category", id };
      const row = await db.scheduleCategory.findUniqueOrThrow({ where: { id } });
      return { status: 201, body: { id: row.id, name: row.name, color: row.color, updatedAt: row.updatedAt, version: row.version } };
    },
  }),
  route({
    method: "PATCH", path: "/schedule-categories/{id}", scopes: ["roadmap:write"], tag: "Roadmap", summary: "Rename or recolor a category",
    body: s.obj({ version: s.version(), name: s.str({ minLength: 1, maxLength: 60 }), color: s.str({ pattern: "^#[0-9A-Fa-f]{6}$" }) }, ["version"]),
    handler: async (input) => {
      const row = await db.scheduleCategory.findUnique({ where: { id: input.params.id } });
      if (!row) throw notFound("Category");
      input.target = { type: "schedule_category", id: row.id };
      expectVersion(input.api, "ScheduleCategory", row.id, input.body.version, row.version);
      await runAction(input.api, () => saveScheduleCategory(formData({ id: row.id, name: input.body.name ?? row.name, color: input.body.color ?? row.color })));
      const after = await db.scheduleCategory.findUniqueOrThrow({ where: { id: row.id } });
      return { body: { id: after.id, name: after.name, color: after.color, updatedAt: after.updatedAt, version: after.version } };
    },
  }),
  route({
    method: "DELETE", path: "/schedule-categories/{id}", scopes: ["roadmap:write"], destructive: true, tag: "Roadmap", summary: "Delete a category (removes its tags, keeps the items)",
    handler: async (input) => {
      input.target = { type: "schedule_category", id: input.params.id };
      if (!(await db.scheduleCategory.findUnique({ where: { id: input.params.id }, select: { id: true } }))) throw notFound("Category");
      await runAction(input.api, () => deleteScheduleCategory(input.params.id));
      return { status: 204 };
    },
  }),
  route({
    method: "POST", path: "/schedule/move", scopes: ["roadmap:write"], tag: "Roadmap", summary: "Move or resize a Gantt item",
    description: "Same as dragging a bar. `previousStart`/`previousEnd` must match the stored dates, or 409 (someone else moved it). Issues need issues:write; milestones need roadmap management permission.",
    body: s.obj({
      kind: s.enum(["ISSUE", "RELEASE"]),
      id: s.str({ minLength: 1, maxLength: 200, description: "Milestone id, or issue key/id." }),
      start: s.str({ pattern: "^\\d{4}-\\d{2}-\\d{2}$" }),
      end: s.str({ pattern: "^\\d{4}-\\d{2}-\\d{2}$" }),
      previousStart: s.nullableStr({ pattern: "^\\d{4}-\\d{2}-\\d{2}$" }),
      previousEnd: s.str({ pattern: "^\\d{4}-\\d{2}-\\d{2}$" }),
    }, ["kind", "id", "start", "end", "previousStart", "previousEnd"]),
    handler: async (input) => {
      const body = input.body;
      if (body.kind === "ISSUE" && !input.api.scopes.has("issues:write")) throw new ApiError(403, "insufficient_scope", "Moving an issue also needs issues:write.", { required: ["issues:write"] });
      let id = body.id as string;
      if (body.kind === "ISSUE") {
        const issue = await db.issue.findFirst({ where: { OR: [{ publicKey: id.toLowerCase() }, { id }] }, select: { id: true } });
        if (!issue) throw notFound("Issue");
        id = issue.id;
      }
      if (!parseRoadmapDate(body.start) || !parseRoadmapDate(body.end)) throw badRequest("Choose real calendar dates.");
      input.target = { type: body.kind === "ISSUE" ? "issue" : "milestone", id };
      await runAction(input.api, () => moveScheduleItem({ kind: body.kind, id, start: body.start, end: body.end, previousStart: body.previousStart, previousEnd: body.previousEnd }));
      return { body: { ok: true } };
    },
  }),
];

// ---------- incidents ----------

function incident(row: Prisma.IncidentGetPayload<{ include: { reporter: typeof userSelect; assignee: typeof userSelect; linkedIssues: { include: { issue: { select: { id: true; publicKey: true; title: true; status: true } } } } } }>) {
  return {
    id: row.id, title: row.title, description: row.description, status: row.status, severity: row.severity,
    reporter: user(row.reporter), assignee: user(row.assignee), resolvedAt: row.resolvedAt,
    linkedIssues: row.linkedIssues.map((link) => issueRef(link.issue)),
    createdAt: row.createdAt, ...versioned(row),
  };
}
const incidentInclude = { reporter: userSelect, assignee: userSelect, linkedIssues: { include: { issue: { select: { id: true, publicKey: true, title: true, status: true } } } } } as const;

const incidentRoutes: RouteDef[] = [
  route({
    method: "GET", path: "/incidents", scopes: ["incidents:read"], tag: "Incidents", summary: "List and search incidents",
    query: [{ name: "status", description: "Comma-separated statuses, or `ACTIVE` (not RESOLVED)." }, { name: "search", description: "Title or description." }, { name: "updatedSince", description: "ISO 8601 timestamp." }, { name: "limit", description: "1-200, default 100." }],
    handler: async (input) => {
      const status = input.query.get("status");
      const statuses = status?.toUpperCase() === "ACTIVE" ? INCIDENT_STATUSES.filter((v) => v !== "RESOLVED") : status?.split(",").map((v) => v.trim().toUpperCase()).filter(Boolean);
      const search = searchTerm(input.query);
      const since = input.query.get("updatedSince");
      const rows = await db.incident.findMany({
        where: {
          ...(statuses ? { status: { in: [...statuses] } } : {}),
          ...(search ? { OR: [{ title: { contains: search, mode: "insensitive" } }, { description: { contains: search, mode: "insensitive" } }] } : {}),
          ...(since ? { updatedAt: { gt: new Date(since) } } : {}),
        },
        include: incidentInclude,
        orderBy: { updatedAt: "desc" },
        take: pageLimit(input.query, 100, 200),
      });
      return { body: { items: rows.map(incident) } };
    },
  }),
  route({
    method: "GET", path: "/incidents/{id}", scopes: ["incidents:read"], tag: "Incidents", summary: "Get an incident",
    handler: async (input) => {
      const row = await db.incident.findUnique({ where: { id: input.params.id }, include: incidentInclude });
      if (!row) throw notFound("Incident");
      return { body: incident(row) };
    },
  }),
  route({
    method: "POST", path: "/incidents", scopes: ["incidents:write"], creates: true, tag: "Incidents", summary: "Create an incident",
    body: s.obj({ title: s.str({ minLength: 1, maxLength: 300 }), description: s.nullableStr({ maxLength: 20000 }), severity: s.enum(INCIDENT_SEVERITIES) }, ["title"]),
    handler: async (input) => {
      if (!canManageIncidents(input.permissions)) throw forbidden();
      await runAction(input.api, () => createIncident(formData({ title: input.body.title, description: input.body.description ?? "", severity: input.body.severity ?? "MAJOR" })));
      const id = createdId(input.api, "Incident");
      if (!id) throw new ApiError(500, "internal_error", "The incident was not created.");
      input.target = { type: "incident", id };
      return { status: 201, body: incident(await db.incident.findUniqueOrThrow({ where: { id }, include: incidentInclude })) };
    },
  }),
  route({
    method: "PATCH", path: "/incidents/{id}", scopes: ["incidents:write"], tag: "Incidents", summary: "Change an incident's status",
    description: "The UI can only change status after creation, so that is all the API edits. RESOLVED sets resolvedAt; other statuses clear it.",
    body: s.obj({ version: s.version(), status: s.enum(INCIDENT_STATUSES) }, ["version", "status"]),
    handler: async (input) => {
      const row = await db.incident.findUnique({ where: { id: input.params.id }, select: { id: true, version: true } });
      if (!row) throw notFound("Incident");
      input.target = { type: "incident", id: row.id };
      expectVersion(input.api, "Incident", row.id, input.body.version, row.version);
      await runAction(input.api, () => updateIncidentStatus(formData({ id: row.id, status: input.body.status })));
      return { body: incident(await db.incident.findUniqueOrThrow({ where: { id: row.id }, include: incidentInclude })) };
    },
  }),
];

// ---------- mod log ----------

const modlogInclude = { reporter: userSelect, assignee: userSelect, linkedIssues: { include: { issue: { select: { id: true, publicKey: true, title: true, status: true } } } } } as const;
function modlog(row: Prisma.PlayerReportGetPayload<{ include: typeof modlogInclude }>) {
  return {
    id: row.id, title: row.title, description: row.description, category: row.category, status: row.status,
    subject: { discordId: row.subjectDiscordId, name: row.subjectName }, accusedPlayer: row.accusedPlayer, reporterName: row.reporterName,
    evidenceLinks: row.evidenceLinks, discordThreadId: row.discordThreadId,
    loggedBy: user(row.reporter), assignee: user(row.assignee),
    linkedIssues: row.linkedIssues.map((link) => issueRef(link.issue)),
    createdAt: row.createdAt, ...versioned(row),
  };
}

const modlogRoutes: RouteDef[] = [
  route({
    method: "GET", path: "/modlog", scopes: ["modlog:read"], tag: "Mod log", summary: "List and search mod-log entries",
    query: [{ name: "search", description: "Same fields as the Mod log search box." }, { name: "status", description: "Comma-separated statuses." }, { name: "subjectDiscordId", description: "Entries about this Discord member." }, { name: "updatedSince", description: "ISO 8601 timestamp." }, { name: "limit", description: "1-200, default 100." }],
    handler: async (input) => {
      const q = searchTerm(input.query);
      const statuses = input.query.get("status")?.split(",").map((v) => v.trim().toUpperCase()).filter(Boolean);
      const subject = input.query.get("subjectDiscordId");
      const since = input.query.get("updatedSince");
      const rows = await db.playerReport.findMany({
        where: {
          AND: [
            q ? { OR: [
              { title: { contains: q, mode: "insensitive" } }, { description: { contains: q, mode: "insensitive" } }, { subjectName: { contains: q, mode: "insensitive" } },
              { accusedPlayer: { contains: q, mode: "insensitive" } }, { reporterName: { contains: q, mode: "insensitive" } }, { evidenceLinks: { contains: q, mode: "insensitive" } },
              { category: { contains: q, mode: "insensitive" } }, { status: { contains: q, mode: "insensitive" } }, { subjectDiscordId: { contains: q } },
            ] } : {},
            statuses?.length ? { status: { in: statuses } } : {},
            subject ? { subjectDiscordId: { in: [subject, subject.replace(/^discord:/i, ""), `discord:${subject.replace(/^discord:/i, "")}`] } } : {},
            since ? { updatedAt: { gt: new Date(since) } } : {},
          ],
        },
        include: modlogInclude,
        orderBy: { createdAt: "desc" },
        take: pageLimit(input.query, 100, 200),
      });
      return { body: { items: rows.map(modlog) } };
    },
  }),
  route({
    method: "GET", path: "/modlog/members", scopes: ["modlog:read"], tag: "Mod log", summary: "Members that can be the subject of an entry",
    handler: async (input) => {
      const { result } = await runAction(input.api, () => getModLogMembers());
      return { body: { items: result ?? [] } };
    },
  }),
  route({
    method: "GET", path: "/modlog/{id}", scopes: ["modlog:read"], tag: "Mod log", summary: "Get a mod-log entry",
    handler: async (input) => {
      const row = await db.playerReport.findUnique({ where: { id: input.params.id }, include: modlogInclude });
      if (!row) throw notFound("Mod-log entry");
      return { body: modlog(row) };
    },
  }),
  route({
    method: "POST", path: "/modlog", scopes: ["modlog:write"], creates: true, tag: "Mod log", summary: "Create a mod-log entry",
    description: "Posts to the configured mod-log Discord channel, as in the UI.",
    body: s.obj({
      title: s.str({ minLength: 1, maxLength: 300 }), description: s.nullableStr({ maxLength: 20000 }), category: s.enum(MODLOG_CATEGORIES),
      subjectDiscordId: s.nullableStr({ maxLength: 40 }), subjectName: s.nullableStr({ maxLength: 200 }), accusedPlayer: s.nullableStr({ maxLength: 200 }),
      reporterName: s.nullableStr({ maxLength: 200 }), evidenceLinks: s.nullableStr({ maxLength: 5000, description: "One link per line." }),
    }, ["title"]),
    handler: async (input) => {
      const b = input.body;
      await runAction(input.api, () => createPlayerReport(formData({ title: b.title, description: b.description ?? "", category: b.category ?? "OTHER", subjectDiscordId: b.subjectDiscordId ?? "", subjectName: b.subjectName ?? "", accusedPlayer: b.accusedPlayer ?? "", reporterName: b.reporterName ?? "", evidenceLinks: b.evidenceLinks ?? "" })));
      const id = createdId(input.api, "PlayerReport");
      if (!id) throw new ApiError(500, "internal_error", "The entry was not created.");
      input.target = { type: "modlog", id };
      return { status: 201, body: modlog(await db.playerReport.findUniqueOrThrow({ where: { id }, include: modlogInclude })) };
    },
  }),
  route({
    method: "PATCH", path: "/modlog/{id}", scopes: ["modlog:write"], tag: "Mod log", summary: "Change status or assignee",
    description: "The UI edits status and assignee together; omitted fields keep their current value.",
    body: s.obj({ version: s.version(), status: s.enum(MODLOG_STATUSES), assigneeId: s.nullableStr({ maxLength: 200, description: "Member user id, or null to unassign." }) }, ["version"]),
    handler: async (input) => {
      const row = await db.playerReport.findUnique({ where: { id: input.params.id }, select: { id: true, version: true, status: true, assigneeId: true } });
      if (!row) throw notFound("Mod-log entry");
      input.target = { type: "modlog", id: row.id };
      if (!canManageReports(input.permissions)) throw forbidden();
      expectVersion(input.api, "PlayerReport", row.id, input.body.version, row.version);
      const assigneeId = "assigneeId" in input.body ? input.body.assigneeId ?? "none" : row.assigneeId ?? "none";
      await runAction(input.api, () => updatePlayerReportStatus(formData({ id: row.id, status: input.body.status ?? row.status, assigneeId })));
      return { body: modlog(await db.playerReport.findUniqueOrThrow({ where: { id: row.id }, include: modlogInclude })) };
    },
  }),
];

// ---------- playbooks (team notes) ----------

type ThreadRow = Prisma.NoteGetPayload<{ include: { author: typeof userSelect; _count: { select: { replies: true } } } }>;
function thread(row: ThreadRow) {
  return {
    id: row.id, title: row.title, body: row.content, folder: normalizeNoteThreadCategory(row.category),
    author: user(row.author), replyCount: row._count.replies, createdAt: row.createdAt, ...versioned(row),
  };
}

const playbookRoutes: RouteDef[] = [
  route({
    method: "GET", path: "/playbooks/folders", scopes: ["playbooks:read"], tag: "Playbooks", summary: "Folders with thread counts",
    handler: async () => {
      const rows = await db.note.groupBy({ by: ["category"], where: { issueId: null, isThread: true, parentId: null }, _count: { _all: true } });
      const counts = new Map<string, number>();
      for (const row of rows) counts.set(normalizeNoteThreadCategory(row.category), (counts.get(normalizeNoteThreadCategory(row.category)) ?? 0) + row._count._all);
      return { body: { items: NOTE_THREAD_CATEGORIES.map((folder) => ({ ...folder, threadCount: counts.get(folder.id) ?? 0 })) } };
    },
  }),
  route({
    method: "GET", path: "/playbooks", scopes: ["playbooks:read"], tag: "Playbooks", summary: "List and search threads",
    query: [{ name: "folder", description: "Folder id (see /playbooks/folders)." }, { name: "search", description: "Title or body." }, { name: "limit", description: "1-200, default 100." }],
    handler: async (input) => {
      const q = searchTerm(input.query);
      const folder = input.query.get("folder");
      const rows = await db.note.findMany({
        where: { issueId: null, isThread: true, parentId: null, ...(q ? { OR: [{ title: { contains: q, mode: "insensitive" } }, { content: { contains: q, mode: "insensitive" } }] } : {}) },
        include: { author: userSelect, _count: { select: { replies: true } } },
        orderBy: { updatedAt: "desc" },
      });
      const filtered = folder ? rows.filter((row) => normalizeNoteThreadCategory(row.category) === normalizeNoteThreadCategory(folder)) : rows;
      return { body: { items: filtered.slice(0, pageLimit(input.query, 100, 200)).map(thread) } };
    },
  }),
  route({
    method: "GET", path: "/playbooks/{id}", scopes: ["playbooks:read"], tag: "Playbooks", summary: "Get a thread with replies",
    handler: async (input) => {
      const row = await db.note.findFirst({ where: { id: input.params.id, issueId: null, isThread: true, parentId: null }, include: { author: userSelect, _count: { select: { replies: true } }, replies: { include: { author: userSelect }, orderBy: { createdAt: "asc" } } } });
      if (!row) throw notFound("Playbook thread");
      return { body: { ...thread(row), replies: row.replies.map((reply) => ({ id: reply.id, body: reply.content, author: user(reply.author), createdAt: reply.createdAt, ...versioned(reply) })) } };
    },
  }),
  route({
    method: "POST", path: "/playbooks", scopes: ["playbooks:write"], creates: true, tag: "Playbooks", summary: "Create a thread",
    body: s.obj({ title: s.str({ minLength: 1, maxLength: 300 }), body: s.str({ minLength: 1, maxLength: 50000 }), folder: s.enum(NOTE_THREAD_CATEGORIES.map((c) => c.id)) }, ["title", "body"]),
    handler: async (input) => {
      await runAction(input.api, () => createTeamNote(formData({ title: input.body.title, content: input.body.body, category: input.body.folder ?? "GENERAL" })));
      const id = createdId(input.api, "Note");
      if (!id) throw new ApiError(500, "internal_error", "The thread was not created.");
      input.target = { type: "playbook", id };
      return { status: 201, body: thread(await db.note.findUniqueOrThrow({ where: { id }, include: { author: userSelect, _count: { select: { replies: true } } } })) };
    },
  }),
  route({
    method: "PATCH", path: "/playbooks/{id}", scopes: ["playbooks:write"], tag: "Playbooks", summary: "Edit a thread",
    body: s.obj({ version: s.version(), title: s.str({ minLength: 1, maxLength: 300 }), body: s.str({ minLength: 1, maxLength: 50000 }), folder: s.enum(NOTE_THREAD_CATEGORIES.map((c) => c.id)) }, ["version"]),
    handler: async (input) => {
      const row = await db.note.findFirst({ where: { id: input.params.id, issueId: null, isThread: true, parentId: null } });
      if (!row) throw notFound("Playbook thread");
      input.target = { type: "playbook", id: row.id };
      if (!canManageNote(input.permissions, row.authorId)) throw forbidden("You do not have permission to edit this thread.");
      expectVersion(input.api, "Note", row.id, input.body.version, row.version);
      await runAction(input.api, () => updateTeamThread(formData({ threadId: row.id, title: input.body.title ?? row.title ?? "", content: input.body.body ?? row.content, category: input.body.folder ?? row.category ?? "GENERAL" })));
      return { body: thread(await db.note.findUniqueOrThrow({ where: { id: row.id }, include: { author: userSelect, _count: { select: { replies: true } } } })) };
    },
  }),
  route({
    method: "DELETE", path: "/playbooks/{id}", scopes: ["playbooks:write"], destructive: true, tag: "Playbooks", summary: "Delete a thread and its replies",
    handler: async (input) => {
      input.target = { type: "playbook", id: input.params.id };
      await runAction(input.api, () => deleteTeamThread(formData({ threadId: input.params.id })));
      return { status: 204 };
    },
  }),
  route({
    method: "POST", path: "/playbooks/{id}/replies", scopes: ["playbooks:write"], creates: true, tag: "Playbooks", summary: "Reply to a thread",
    body: s.obj({ body: s.str({ minLength: 1, maxLength: 20000 }) }, ["body"]),
    handler: async (input) => {
      input.target = { type: "playbook", id: input.params.id };
      await runAction(input.api, () => createTeamNote(formData({ threadId: input.params.id, content: input.body.body })));
      const id = createdId(input.api, "Note");
      if (!id) throw new ApiError(500, "internal_error", "The reply was not saved.");
      const reply = await db.note.findUniqueOrThrow({ where: { id }, include: { author: userSelect } });
      return { status: 201, body: { id: reply.id, threadId: input.params.id, body: reply.content, author: user(reply.author), createdAt: reply.createdAt, ...versioned(reply) } };
    },
  }),
  route({
    method: "DELETE", path: "/playbooks/{id}/replies/{replyId}", scopes: ["playbooks:write"], destructive: true, tag: "Playbooks", summary: "Delete a reply",
    handler: async (input) => {
      input.target = { type: "playbook", id: input.params.replyId };
      await runAction(input.api, () => deleteTeamReply(formData({ threadId: input.params.id, replyId: input.params.replyId })));
      return { status: 204 };
    },
  }),
];

export const operationsRoutes: RouteDef[] = [...roadmapRoutes, ...incidentRoutes, ...modlogRoutes, ...playbookRoutes];
