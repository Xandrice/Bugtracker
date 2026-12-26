import { db } from "@/lib/db";
import {
  addProjectMember,
  assignMemberStaffRoleAction,
  clearMemberStaffPermissionOverridesAction,
  createStaffRoleAction,
  deleteStaffRoleAction,
  exportProjectData,
  getDiscordForumSettings,
  removeProjectMember,
  renameStaffRoleAction,
  saveDiscordForumSettings,
  toggleMemberStaffPermissionOverrideAction,
  toggleStaffRolePermissionAction,
  updateProjectMemberRole,
  updateStaffRoleBaseRoleAction,
} from "@/app/actions";
import { getModLogSettings, saveModLogSettings } from "@/app/staff-actions";
import {
  archiveIssueTemplateAction,
  createIssueTemplateAction,
  restoreIssueTemplateAction,
  updateIssueTemplateAction,
} from "@/app/issue-template-actions";
import { ensureDefaultIssueTemplates } from "@/lib/issue-template-store";
import {
  canAccessSettings, canExportData, canManageMembers, canManageReports, legacyStaffPermissionsForRole, PROJECT_ROLES, type ProjectRole,
} from "@/lib/permissions";
import {
  getStaffPermissionValue, mergeStaffPanelPermissions, normalizeStaffPanelPermissions, STAFF_PERMISSION_DEFINITIONS, type StaffPermissionKey,
} from "@/lib/staff-permissions";
import { ISSUE_ENUMS } from "@/lib/issue-validation";
import { ApiError, badRequest, forbidden, notFound } from "../http";
import { createdId, expectVersion, formData, runAction } from "../bridge";
import { route, type RouteDef, type RouteInput } from "../router";
import { s } from "../schema";
import { findMemberForUser } from "../tokens";

const PERMISSION_KEYS = STAFF_PERMISSION_DEFINITIONS.map((d) => d.key);

function requireMembersManager(input: RouteInput) {
  if (!canManageMembers(input.permissions)) throw forbidden();
}

/** A token may not change its own member's access: no self-escalation through the API. */
async function refuseSelf(input: RouteInput, memberId: string) {
  const own = await findMemberForUser(input.api.userId);
  if (own?.id === memberId) throw forbidden("A token cannot change its own member's role, permissions or membership. Do that in the panel.");
}

function parseKey(key: string): StaffPermissionKey {
  if (!PERMISSION_KEYS.includes(key as StaffPermissionKey)) throw badRequest(`Unknown permission. Use one of: ${PERMISSION_KEYS.join(", ")}.`);
  return key as StaffPermissionKey;
}

async function memberView(includePrivate: boolean) {
  const [members, accounts] = await Promise.all([
    db.projectMember.findMany({ include: { staffRole: true }, orderBy: { createdAt: "desc" } }),
    db.account.findMany({ where: { provider: "discord" }, include: { user: { select: { id: true, name: true, email: true, image: true, lastSeenAt: true } } } }),
  ]);
  const byDiscord = new Map(accounts.map((a) => [a.providerAccountId, a.user]));
  return members.map((member) => {
    const account = byDiscord.get(member.discordId);
    const rolePermissions = member.staffRole
      ? normalizeStaffPanelPermissions(member.staffRole.permissions, legacyStaffPermissionsForRole((member.staffRole.baseRole as ProjectRole) || null))
      : legacyStaffPermissionsForRole(member.role);
    return {
      id: member.id,
      userId: account?.id ?? null,
      name: account?.name || member.discordDisplayName,
      image: account?.image || member.discordAvatar,
      status: account ? "Active" : "Pending",
      lastSeenAt: account?.lastSeenAt ?? null,
      role: member.staffRole?.baseRole ?? member.role,
      staffRole: member.staffRole ? { id: member.staffRole.id, name: member.staffRole.name } : null,
      effectivePermissions: mergeStaffPanelPermissions(rolePermissions, member.staffPermissionOverrides),
      hasPermissionOverrides: !!member.staffPermissionOverrides,
      ...(includePrivate ? { discordId: member.discordId, email: account?.email ?? null } : {}),
      createdAt: member.createdAt,
      updatedAt: member.updatedAt,
      version: member.version,
    };
  });
}

async function staffRoles() {
  const roles = await db.staffRole.findMany({ include: { _count: { select: { members: true } } }, orderBy: [{ isSystem: "desc" }, { name: "asc" }] });
  return roles.map((role) => ({
    id: role.id, name: role.name, baseRole: role.baseRole, isSystem: role.isSystem, memberCount: role._count.members,
    permissions: normalizeStaffPanelPermissions(role.permissions, legacyStaffPermissionsForRole(role.baseRole as ProjectRole)),
    createdAt: role.createdAt, updatedAt: role.updatedAt, version: role.version,
  }));
}

async function settingsView() {
  const forums = await getDiscordForumSettings();
  const modlog = await getModLogSettings();
  const rows = await db.appSetting.findMany({ where: { key: { in: ["discord.forum.suggestions", "discord.forum.bugs", "discord.archiveOnResolve", "discord.modlog.channel"] } } });
  return {
    discordForums: forums,
    modlogChannelId: modlog.channelId,
    versions: Object.fromEntries(rows.map((row) => [row.key, { updatedAt: row.updatedAt, version: row.version }])),
  };
}

const templateFields = {
  name: s.str({ minLength: 1, maxLength: 80 }),
  slug: s.str({ maxLength: 80 }),
  description: s.nullableStr({ maxLength: 500 }),
  type: s.enum(ISSUE_ENUMS.type),
  priority: s.enum(ISSUE_ENUMS.priority),
  severity: s.enum(ISSUE_ENUMS.severity),
  titleHint: s.nullableStr({ maxLength: 200 }),
  title: s.nullableStr({ maxLength: 200 }),
  body: s.nullableStr({ maxLength: 20000 }),
  reproductionSteps: s.nullableStr({ maxLength: 20000 }),
  expectedBehavior: s.nullableStr({ maxLength: 20000 }),
  resourceName: s.nullableStr({ maxLength: 200 }),
  sortOrder: s.int({ minimum: -100000, maximum: 100000 }),
};
const TEMPLATE_KEYS = Object.keys(templateFields) as (keyof typeof templateFields)[];

type TemplateRow = NonNullable<Awaited<ReturnType<typeof db.issueTemplate.findUnique>>>;
const template = (t: TemplateRow) => ({
  id: t.id, slug: t.slug, name: t.name, description: t.description, type: t.type, priority: t.priority, severity: t.severity, titleHint: t.titleHint,
  title: t.title, body: t.body, reproductionSteps: t.reproductionSteps, expectedBehavior: t.expectedBehavior, resourceName: t.resourceName,
  sortOrder: t.sortOrder, archivedAt: t.archivedAt, createdAt: t.createdAt, updatedAt: t.updatedAt, version: t.version,
});

function templateForm(body: Record<string, unknown>, current: TemplateRow | null, id?: string) {
  const fields: Record<string, string> = id ? { id } : {};
  for (const key of TEMPLATE_KEYS) {
    const value = key in body ? body[key] : current ? (current as Record<string, unknown>)[key] : undefined;
    if (value !== undefined) fields[key] = value === null ? "" : String(value);
  }
  return formData(fields);
}

export const adminRoutes: RouteDef[] = [
  // ----- members -----
  route({
    method: "GET", path: "/members", scopes: ["members:read"], tag: "Members", summary: "Members, roles and effective staff permissions",
    description: "Discord ids and emails are included only when the member can manage members, as on the Members page.",
    handler: async (input) => ({ body: { items: await memberView(canManageMembers(input.permissions)) } }),
  }),
  route({
    method: "POST", path: "/members", scopes: ["members:write"], creates: true, tag: "Members", summary: "Add a member by Discord id",
    body: s.obj({ discordId: s.str({ pattern: "^\\d{5,25}$" }), role: s.enum(PROJECT_ROLES) }, ["discordId"]),
    handler: async (input) => {
      requireMembersManager(input);
      if (await db.projectMember.findUnique({ where: { discordId: input.body.discordId }, select: { id: true } })) throw new ApiError(409, "conflict", "That Discord id is already a member.");
      await runAction(input.api, () => addProjectMember(formData({ discordId: input.body.discordId, role: input.body.role ?? "Member" })));
      const id = createdId(input.api, "ProjectMember");
      input.target = { type: "member", id: id ?? undefined };
      return { status: 201, body: (await memberView(true)).find((m) => m.id === id) ?? null };
    },
  }),
  route({
    method: "PATCH", path: "/members/{id}", scopes: ["members:write"], tag: "Members", summary: "Change a member's role or staff role",
    description: "Send `role` (project role) or `staffRoleId` (staff role; also sets the project role to its base role). A token cannot change its own member. Only an Owner can give or take away the Owner role, and the last Owner cannot lose it.",
    body: s.obj({ version: s.version(), role: s.enum(PROJECT_ROLES), staffRoleId: s.str({ minLength: 1, maxLength: 100 }) }, ["version"]),
    handler: async (input) => {
      requireMembersManager(input);
      const member = await db.projectMember.findUnique({ where: { id: input.params.id }, select: { id: true, version: true } });
      if (!member) throw notFound("Member");
      input.target = { type: "member", id: member.id };
      await refuseSelf(input, member.id);
      if (input.body.role && input.body.staffRoleId) throw badRequest("Send either role or staffRoleId, not both.");
      expectVersion(input.api, "ProjectMember", member.id, input.body.version, member.version);
      if (input.body.role) await runAction(input.api, () => updateProjectMemberRole(member.id, input.body.role));
      if (input.body.staffRoleId) await runAction(input.api, () => assignMemberStaffRoleAction(formData({ memberId: member.id, staffRoleId: input.body.staffRoleId })));
      return { body: (await memberView(true)).find((m) => m.id === member.id) ?? null };
    },
  }),
  route({
    method: "PUT", path: "/members/{id}/permissions/{permission}", scopes: ["members:write"], tag: "Members", summary: "Set a member's staff permission override",
    body: s.obj({ value: s.bool() }, ["value"]),
    handler: async (input) => {
      requireMembersManager(input);
      const key = parseKey(input.params.permission);
      const member = await db.projectMember.findUnique({ where: { id: input.params.id }, include: { staffRole: true } });
      if (!member) throw notFound("Member");
      input.target = { type: "member", id: member.id };
      await refuseSelf(input, member.id);
      const rolePermissions = normalizeStaffPanelPermissions(member.staffRole?.permissions, legacyStaffPermissionsForRole((member.staffRole?.baseRole || member.role) as ProjectRole));
      const effective = mergeStaffPanelPermissions(rolePermissions, member.staffPermissionOverrides);
      // The panel only toggles, so toggle only when the value actually differs.
      if (getStaffPermissionValue(effective, key) !== input.body.value) {
        await runAction(input.api, () => toggleMemberStaffPermissionOverrideAction(formData({ memberId: member.id, permissionKey: key })));
      }
      return { body: (await memberView(true)).find((m) => m.id === member.id) ?? null };
    },
  }),
  route({
    method: "DELETE", path: "/members/{id}/permissions", scopes: ["members:write"], tag: "Members", summary: "Clear a member's permission overrides",
    handler: async (input) => {
      requireMembersManager(input);
      input.target = { type: "member", id: input.params.id };
      await refuseSelf(input, input.params.id);
      await runAction(input.api, () => clearMemberStaffPermissionOverridesAction(formData({ memberId: input.params.id })));
      return { status: 204 };
    },
  }),
  route({
    method: "DELETE", path: "/members/{id}", scopes: ["members:write"], destructive: true, tag: "Members", summary: "Remove a member",
    description: "Their sessions and API tokens stop working immediately; tokens are revoked on next use. Only an Owner can remove an Owner, and the last Owner cannot be removed.",
    handler: async (input) => {
      requireMembersManager(input);
      input.target = { type: "member", id: input.params.id };
      await refuseSelf(input, input.params.id);
      if (!(await db.projectMember.findUnique({ where: { id: input.params.id }, select: { id: true } }))) throw notFound("Member");
      await runAction(input.api, () => removeProjectMember(input.params.id));
      return { status: 204 };
    },
  }),

  // ----- staff roles -----
  route({
    method: "GET", path: "/staff-roles", scopes: ["members:read"], tag: "Members", summary: "Staff roles and their permissions",
    handler: async (input) => {
      requireMembersManager(input);
      return { body: { items: await staffRoles(), permissionKeys: STAFF_PERMISSION_DEFINITIONS } };
    },
  }),
  route({
    method: "POST", path: "/staff-roles", scopes: ["members:write"], creates: true, tag: "Members", summary: "Create a staff role (starts with no permissions)",
    body: s.obj({ name: s.str({ minLength: 1, maxLength: 60 }), baseRole: s.enum(PROJECT_ROLES) }, ["name"]),
    handler: async (input) => {
      requireMembersManager(input);
      await runAction(input.api, () => createStaffRoleAction(formData({ name: input.body.name, baseRole: input.body.baseRole ?? "Member" })));
      const id = createdId(input.api, "StaffRole");
      input.target = { type: "staff_role", id: id ?? undefined };
      return { status: 201, body: (await staffRoles()).find((r) => r.id === id) ?? null };
    },
  }),
  route({
    method: "PATCH", path: "/staff-roles/{id}", scopes: ["members:write"], tag: "Members", summary: "Rename a staff role or change its base role",
    body: s.obj({ version: s.version(), name: s.str({ minLength: 1, maxLength: 60 }), baseRole: s.enum(PROJECT_ROLES) }, ["version"]),
    handler: async (input) => {
      requireMembersManager(input);
      const role = await db.staffRole.findUnique({ where: { id: input.params.id }, select: { id: true, version: true } });
      if (!role) throw notFound("Staff role");
      input.target = { type: "staff_role", id: role.id };
      const own = await findMemberForUser(input.api.userId);
      if (input.body.baseRole && own?.staffRoleId === role.id) throw forbidden("A token cannot change the base role of its own member's staff role.");
      expectVersion(input.api, "StaffRole", role.id, input.body.version, role.version);
      if (input.body.name) await runAction(input.api, () => renameStaffRoleAction(formData({ roleId: role.id, name: input.body.name })));
      if (input.body.baseRole) await runAction(input.api, () => updateStaffRoleBaseRoleAction(formData({ roleId: role.id, baseRole: input.body.baseRole })));
      return { body: (await staffRoles()).find((r) => r.id === role.id) ?? null };
    },
  }),
  route({
    method: "PUT", path: "/staff-roles/{id}/permissions/{permission}", scopes: ["members:write"], tag: "Members", summary: "Set one permission on a staff role",
    body: s.obj({ value: s.bool() }, ["value"]),
    handler: async (input) => {
      requireMembersManager(input);
      const key = parseKey(input.params.permission);
      const role = await db.staffRole.findUnique({ where: { id: input.params.id } });
      if (!role) throw notFound("Staff role");
      input.target = { type: "staff_role", id: role.id };
      const own = await findMemberForUser(input.api.userId);
      if (own?.staffRoleId === role.id) throw forbidden("A token cannot change the permissions of its own member's staff role.");
      const current = normalizeStaffPanelPermissions(role.permissions, legacyStaffPermissionsForRole(role.baseRole as ProjectRole));
      if (getStaffPermissionValue(current, key) !== input.body.value) {
        await runAction(input.api, () => toggleStaffRolePermissionAction(formData({ roleId: role.id, permissionKey: key })));
      }
      return { body: (await staffRoles()).find((r) => r.id === role.id) ?? null };
    },
  }),
  route({
    method: "DELETE", path: "/staff-roles/{id}", scopes: ["members:write"], destructive: true, tag: "Members", summary: "Delete an unused, non-system staff role",
    handler: async (input) => {
      requireMembersManager(input);
      input.target = { type: "staff_role", id: input.params.id };
      await runAction(input.api, () => deleteStaffRoleAction(formData({ roleId: input.params.id })));
      return { status: 204 };
    },
  }),

  // ----- settings -----
  route({
    method: "GET", path: "/settings", scopes: ["settings:read"], tag: "Settings", summary: "Discord forum and mod-log channel settings",
    handler: async (input) => {
      if (!canAccessSettings(input.permissions)) throw forbidden();
      const { result } = await runAction(input.api, () => settingsView());
      return { body: result };
    },
  }),
  route({
    method: "PUT", path: "/settings/discord-forums", scopes: ["settings:write"], tag: "Settings", summary: "Set the bugs and suggestions forums",
    description: "Empty strings clear a forum. Send all three fields; this replaces the saved values like the Settings form.",
    body: s.obj({ bugsForumId: s.str({ maxLength: 40 }), suggestionsForumId: s.str({ maxLength: 40 }), archiveOnResolve: s.bool() }, ["bugsForumId", "suggestionsForumId", "archiveOnResolve"]),
    handler: async (input) => {
      input.target = { type: "setting", id: "discord.forum" };
      await runAction(input.api, () => saveDiscordForumSettings(input.body));
      return { body: (await runAction(input.api, () => settingsView())).result };
    },
  }),
  route({
    method: "PUT", path: "/settings/modlog-channel", scopes: ["settings:write"], tag: "Settings", summary: "Set the mod-log Discord channel",
    body: s.obj({ channelId: s.str({ maxLength: 40, description: "Empty string to stop posting." }) }, ["channelId"]),
    handler: async (input) => {
      if (!canManageReports(input.permissions)) throw forbidden();
      input.target = { type: "setting", id: "discord.modlog.channel" };
      await runAction(input.api, () => saveModLogSettings({ channelId: input.body.channelId }));
      return { body: (await runAction(input.api, () => settingsView())).result };
    },
  }),

  // ----- issue templates -----
  route({
    method: "GET", path: "/issue-templates", scopes: ["settings:read"], tag: "Settings", summary: "All issue templates, including archived",
    handler: async (input) => {
      if (!canAccessSettings(input.permissions)) throw forbidden();
      await ensureDefaultIssueTemplates();
      const rows = await db.issueTemplate.findMany({ orderBy: [{ archivedAt: { sort: "asc", nulls: "first" } }, { sortOrder: "asc" }, { name: "asc" }] });
      return { body: { items: rows.map(template) } };
    },
  }),
  route({
    method: "POST", path: "/issue-templates", scopes: ["settings:write"], creates: true, tag: "Settings", summary: "Create an issue template",
    body: s.obj(templateFields, ["name"]),
    handler: async (input) => {
      await runAction(input.api, () => createIssueTemplateAction(templateForm(input.body, null)));
      const id = createdId(input.api, "IssueTemplate");
      if (!id) throw new ApiError(500, "internal_error", "The template was not created.");
      input.target = { type: "issue_template", id };
      return { status: 201, body: template(await db.issueTemplate.findUniqueOrThrow({ where: { id } })) };
    },
  }),
  route({
    method: "PATCH", path: "/issue-templates/{id}", scopes: ["settings:write"], tag: "Settings", summary: "Edit an issue template",
    body: s.obj({ version: s.version(), ...templateFields }, ["version"]),
    handler: async (input) => {
      const current = await db.issueTemplate.findUnique({ where: { id: input.params.id } });
      if (!current) throw notFound("Issue template");
      input.target = { type: "issue_template", id: current.id };
      expectVersion(input.api, "IssueTemplate", current.id, input.body.version, current.version);
      await runAction(input.api, () => updateIssueTemplateAction(templateForm(input.body, current, current.id)));
      return { body: template(await db.issueTemplate.findUniqueOrThrow({ where: { id: current.id } })) };
    },
  }),
  ...(["archive", "restore"] as const).map((action) => route({
    method: "POST", path: `/issue-templates/{id}/${action}`, scopes: ["settings:write"], tag: "Settings", summary: action === "archive" ? "Archive an issue template" : "Restore an archived template",
    handler: async (input) => {
      input.target = { type: "issue_template", id: input.params.id };
      if (!(await db.issueTemplate.findUnique({ where: { id: input.params.id }, select: { id: true } }))) throw notFound("Issue template");
      await runAction(input.api, () => (action === "archive" ? archiveIssueTemplateAction : restoreIssueTemplateAction)(formData({ id: input.params.id })));
      return { body: template(await db.issueTemplate.findUniqueOrThrow({ where: { id: input.params.id } })) };
    },
  })),

  // ----- export -----
  route({
    method: "GET", path: "/export", scopes: ["export:read"], tag: "Settings", summary: "Full project export (same as Settings > Data export)",
    description: "Issues with reporter, assignees and comments, plus members. Contains member emails.",
    handler: async (input) => {
      if (!canExportData(input.permissions)) throw forbidden();
      const { result } = await runAction(input.api, () => exportProjectData());
      return { body: result, headers: { "Content-Disposition": `attachment; filename=renegade-ops-export-${new Date().toISOString().slice(0, 10)}.json` } };
    },
  }),
];
