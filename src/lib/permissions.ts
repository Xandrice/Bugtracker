import { db } from "@/lib/db";
import {
  EMPTY_STAFF_PANEL_PERMISSIONS,
  FULL_STAFF_PANEL_PERMISSIONS,
  mergeStaffPanelPermissions,
  normalizeStaffPanelPermissions,
  type StaffPanelPermissions,
} from "@/lib/staff-permissions";
import { getApiContext } from "@/lib/api/context";

import { PROJECT_ROLES, type ProjectRole } from "@/lib/project-roles";

export { PROJECT_ROLES, type ProjectRole };

const ADMIN_LIKE_ROLES = new Set<ProjectRole>(["Admin", "Moderator", "Owner"]);
const ASSIGN_ROLES = new Set<ProjectRole>([
  "Owner",
  "Admin",
  "Developer",
  "Moderator",
]);
const MANAGE_ROLES = new Set<ProjectRole>(["Owner", "Admin"]);
const STAFF_TOOL_ROLES = new Set<ProjectRole>(["Owner", "Admin", "Moderator"]);
const DEFAULT_LOG_VIEW_ROLES: ProjectRole[] = ["Owner", "Admin"];
const LOG_VIEW_ROLES = parseRoleSet(
  process.env.LOG_VIEW_ROLES,
  DEFAULT_LOG_VIEW_ROLES
);

function parseRoleSet(
  raw: string | undefined,
  fallback: ProjectRole[]
): Set<ProjectRole> {
  const validRoles = new Set<ProjectRole>(PROJECT_ROLES);
  if (!raw?.trim()) return new Set(fallback);

  const parsed = raw
    .split(",")
    .map((role) => role.trim())
    .filter((role): role is ProjectRole => validRoles.has(role as ProjectRole));

  return parsed.length > 0 ? new Set(parsed) : new Set(fallback);
}

export type PermissionContext = {
  userId: string;
  role: ProjectRole | null;
  isAdminLike: boolean;
  staffRole: {
    id: string;
    name: string;
    baseRole: ProjectRole | null;
  } | null;
  staffPermissions: StaffPanelPermissions;
  hasStaffPermissionOverrides: boolean;
};

function toProjectRole(value: string | null | undefined): ProjectRole | null {
  return PROJECT_ROLES.includes(value as ProjectRole) ? (value as ProjectRole) : null;
}

export function legacyStaffPermissionsForRole(value: string | null): StaffPanelPermissions {
  const role = toProjectRole(value);
  const base = role && STAFF_TOOL_ROLES.has(role) ? FULL_STAFF_PANEL_PERMISSIONS : EMPTY_STAFF_PANEL_PERMISSIONS;
  return { ...base, logs: { view: role === "Moderator" || (!!role && LOG_VIEW_ROLES.has(role)), advanced: role === "Owner" || role === "Admin" } };
}

export async function getPermissionContext(
  userId: string | null | undefined
): Promise<PermissionContext | null> {
  if (!userId) return null;

  const apiContext = getApiContext();
  if (apiContext && apiContext.userId === userId) {
    // Same lookup as the UI, then narrowed by the token's scopes. Dev auto-admin never applies.
    return applyApiScopes(await loadPermissionContext(userId), apiContext.scopes);
  }

  if (process.env.NODE_ENV !== "production" && process.env.DEV_AUTO_AUTH !== "false") {
    return {
      userId,
      role: "Admin",
      isAdminLike: true,
      staffRole: {
        id: "dev-auto-admin",
        name: "Admin",
        baseRole: "Admin",
      },
      staffPermissions: FULL_STAFF_PANEL_PERMISSIONS,
      hasStaffPermissionOverrides: false,
    };
  }

  return loadPermissionContext(userId);
}

/** A token can never do more than its member, and scopes switch off staff powers it was not given. */
export function applyApiScopes(context: PermissionContext, scopes: Set<string>): PermissionContext {
  const p = context.staffPermissions;
  const staffRead = scopes.has("staff:read");
  return {
    ...context,
    staffPermissions: {
      players: { view: p.players.view && staffRead, manage: p.players.manage && scopes.has("players:write") },
      vehicles: { view: p.vehicles.view && staffRead, manage: p.vehicles.manage && scopes.has("vehicles:write") },
      economy: { view: p.economy.view && staffRead },
      schema: { refresh: p.schema.refresh && scopes.has("staff:write") },
      logs: { view: p.logs.view && scopes.has("logs:read"), advanced: p.logs.advanced && scopes.has("logs:advanced") },
    },
  };
}

/** The member's permissions without token scopes or the dev auto-admin shortcut. */
export async function loadPermissionContext(userId: string): Promise<PermissionContext> {
  const discordAccount = await db.account.findFirst({
    where: {
      userId,
      provider: "discord",
    },
    select: { providerAccountId: true },
  });

  if (!discordAccount?.providerAccountId) {
    return {
      userId,
      role: null,
      isAdminLike: false,
      staffRole: null,
      staffPermissions: EMPTY_STAFF_PANEL_PERMISSIONS,
      hasStaffPermissionOverrides: false,
    };
  }

  const member = await db.projectMember.findUnique({
    where: { discordId: discordAccount.providerAccountId },
    select: {
      role: true,
      staffPermissionOverrides: true,
      staffRole: {
        select: {
          id: true,
          name: true,
          baseRole: true,
          permissions: true,
        },
      },
    },
  });

  const legacyRole = toProjectRole(member?.role);
  const baseRole = toProjectRole(member?.staffRole?.baseRole);
  const role = baseRole ?? legacyRole;
  const roleStaffPermissions = member?.staffRole
    ? normalizeStaffPanelPermissions(
        member.staffRole.permissions,
        legacyStaffPermissionsForRole(role)
      )
    : legacyStaffPermissionsForRole(role);
  const staffPermissions = mergeStaffPanelPermissions(
    roleStaffPermissions,
    member?.staffPermissionOverrides
  );

  return {
    userId,
    role,
    isAdminLike: role ? ADMIN_LIKE_ROLES.has(role) : false,
    staffRole: member?.staffRole
      ? {
          id: member.staffRole.id,
          name: member.staffRole.name,
          baseRole,
        }
      : null,
    staffPermissions,
    hasStaffPermissionOverrides: !!member?.staffPermissionOverrides,
  };
}

export function hasRole(
  context: PermissionContext | null,
  roles: Set<ProjectRole>
): boolean {
  if (!context?.role) return false;
  return roles.has(context.role);
}

export function canEditIssues(context: PermissionContext | null): boolean {
  return !!context;
}

export function canAssignIssues(context: PermissionContext | null): boolean {
  return hasRole(context, ASSIGN_ROLES);
}

export function canDeleteIssues(context: PermissionContext | null): boolean {
  return hasRole(context, MANAGE_ROLES);
}

export function canManageRoadmap(context: PermissionContext | null): boolean {
  return hasRole(context, new Set<ProjectRole>(["Owner", "Admin", "Developer"]));
}

/** Create, edit and archive projects. Moving an issue between projects only needs canEditIssues. */
export function canManageProjects(context: PermissionContext | null): boolean {
  return canManageRoadmap(context);
}

export function canManageMembers(context: PermissionContext | null): boolean {
  return hasRole(context, MANAGE_ROLES);
}

export function canAccessSettings(context: PermissionContext | null): boolean {
  return hasRole(context, MANAGE_ROLES);
}

export function canExportData(context: PermissionContext | null): boolean {
  return hasRole(context, MANAGE_ROLES);
}

export function canDeleteAllData(context: PermissionContext | null): boolean {
  return context?.role === "Owner";
}

export function canManageIncidents(context: PermissionContext | null): boolean {
  return hasRole(context, new Set([...MANAGE_ROLES, "Moderator" as ProjectRole]));
}

export function canManageReports(context: PermissionContext | null): boolean {
  return hasRole(context, new Set([...MANAGE_ROLES, "Moderator" as ProjectRole]));
}

export function canAccessStaffTools(context: PermissionContext | null): boolean {
  return canAccessAnyStaffTool(context);
}

export function canAccessAnyStaffTool(context: PermissionContext | null): boolean {
  return (
    canViewStaffPlayers(context) ||
    canViewStaffVehicles(context) ||
    canViewStaffEconomy(context)
  );
}

export function canViewStaffPlayers(context: PermissionContext | null): boolean {
  return context?.staffPermissions.players.view ?? false;
}

export function canManageStaffPlayers(context: PermissionContext | null): boolean {
  return context?.staffPermissions.players.manage ?? false;
}

export function canViewStaffVehicles(context: PermissionContext | null): boolean {
  return context?.staffPermissions.vehicles.view ?? false;
}

export function canManageStaffVehicles(context: PermissionContext | null): boolean {
  return context?.staffPermissions.vehicles.manage ?? false;
}

export function canViewStaffEconomy(context: PermissionContext | null): boolean {
  return context?.staffPermissions.economy.view ?? false;
}

export function canViewCompensation(context: PermissionContext | null): boolean {
  return canViewStaffPlayers(context) || canViewStaffEconomy(context);
}

export function canManageCompensation(context: PermissionContext | null): boolean {
  return canManageStaffPlayers(context) || !!context?.isAdminLike;
}

export function canRefreshStaffSchema(context: PermissionContext | null): boolean {
  return context?.staffPermissions.schema.refresh ?? false;
}

export function canViewLogs(context: PermissionContext | null): boolean {
  return context?.staffPermissions.logs.view ?? hasRole(context, LOG_VIEW_ROLES);
}

export function canUseAdvancedLogs(context: PermissionContext | null): boolean {
  return context?.staffPermissions.logs.advanced ?? false;
}

export function canManageNote(
  context: PermissionContext | null,
  authorId: string
): boolean {
  if (!context) return false;
  return context.isAdminLike || context.userId === authorId;
}

export function requirePermission(
  allowed: boolean,
  message = "You do not have permission to perform this action."
): { error: string } | null {
  return allowed ? null : { error: message };
}
