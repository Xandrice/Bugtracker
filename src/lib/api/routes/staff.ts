import { db } from "@/lib/db";
import {
  captureSnapshotAction,
  putAwayVehicleAction,
  refreshStaffSchemaAction,
  togglePlayerBanAction,
  togglePlayerWhitelistAction,
  toggleVehicleStorageAction,
} from "@/app/staff-tools/actions";
import { createCompensationRequest, updateCompensationRequest } from "@/app/staff-tools/compensation/actions";
import { getDashboardMetrics, getStaffPlayerDetail, getStaffToolsSnapshot, type StaffPlayerDetail, type StaffVehicle } from "@/lib/fivem-db";
import { getStaffPlayerInventory } from "@/lib/fivem-inventory";
import { getLatestSnapshotTime, getMetricHistory } from "@/lib/staff-snapshots";
import { listPlayerStaffAuditEvents, listRecentStaffAuditEvents } from "@/lib/staff-audit";
import { allowedCompensationTransitions, COMPENSATION_STATUSES, compensationItemsFromJson, isCompensationStatus } from "@/lib/compensation";
import {
  canAccessAnyStaffTool, canManageCompensation, canManageStaffPlayers, canManageStaffVehicles, canViewCompensation,
  canViewStaffEconomy, canViewStaffPlayers, canViewStaffVehicles, loadPermissionContext,
} from "@/lib/permissions";
import { formatIssueRef } from "@/lib/issue-ids";
import { ApiError, badRequest, forbidden, notFound } from "../http";
import { createdId, expectVersion, formData, runAction } from "../bridge";
import { route, type RouteDef, type RouteInput } from "../router";
import { s } from "../schema";
import { user, versioned } from "../serializers";
import { searchTerm } from "./paging";

const userSelect = { select: { id: true, name: true, image: true } } as const;

function requireView(allowed: boolean) {
  if (!allowed) throw forbidden("You do not have permission to access these staff tools.");
}

function connection(snapshot: { configured: boolean; connectionError: string | null }) {
  if (!snapshot.configured) throw new ApiError(503, "game_db_not_configured", "The FiveM database is not configured on the panel.");
  if (snapshot.connectionError) throw new ApiError(502, "game_db_unavailable", snapshot.connectionError);
}

// Same fields as the Players list page.
const playerListItem = (p: { identifier: string; displayName: string; characterName: string | null; jobLabel: string | null; banned: boolean | null; whitelisted: boolean | null }) => ({
  identifier: p.identifier, displayName: p.displayName, characterName: p.characterName, jobLabel: p.jobLabel, banned: p.banned, whitelisted: p.whitelisted,
});
// Same fields as the Vehicles page.
const vehicle = (v: StaffVehicle) => ({ key: v.key, ownerIdentifier: v.ownerIdentifier, plate: v.plate, model: v.model, garage: v.garage, stored: v.stored, impounded: v.impounded, state: v.state });

// Same sections as the player profile page (license, playtime and first/last seen are not shown there).
function playerProfile(p: StaffPlayerDetail) {
  return {
    identifier: p.identifier, displayName: p.displayName, discordId: p.discordId,
    banned: p.banned, whitelisted: p.whitelisted, isDead: p.isDead, hasWarrant: p.hasWarrant, jobLabel: p.jobLabel,
    presence: p.presence, identity: p.identity, job: p.job, gang: p.gang, money: p.money, character: p.character,
    vehicles: p.vehicles.map(vehicle), skills: p.skills, groups: p.groups, criminal: p.criminal, bans: p.bans,
    raw: p.raw, supportsBanToggle: p.supportsBanToggle, supportsWhitelistToggle: p.supportsWhitelistToggle,
  };
}

async function compensationContext(input: RouteInput) {
  // Compensation has its own scope, so check the member's own staff access, not the staff:read-narrowed view.
  const member = await loadPermissionContext(input.api.userId);
  requireView(canViewCompensation(member));
  return member;
}

const compensationInclude = { requester: userSelect, assignee: userSelect, resolver: userSelect, payer: userSelect } as const;
type CompensationRow = Awaited<ReturnType<typeof db.compensationRequest.findUniqueOrThrow<{ where: { id: string }; include: typeof compensationInclude }>>>;
function compensation(row: CompensationRow) {
  return {
    id: row.id, playerIdentifier: row.playerIdentifier, playerName: row.playerName, discordId: row.discordId, reason: row.reason,
    cashAmount: row.cashAmount, bankAmount: row.bankAmount, items: compensationItemsFromJson(row.items), evidence: row.evidence, status: row.status,
    allowedTransitions: allowedCompensationTransitions(row.status),
    requester: user(row.requester), assignee: user(row.assignee), resolver: user(row.resolver), resolvedAt: row.resolvedAt, payer: user(row.payer), paidAt: row.paidAt,
    createdAt: row.createdAt, ...versioned(row),
  };
}

async function gameWrite(input: RouteInput, action: () => Promise<unknown>) {
  await runAction(input.api, action);
}

export const staffRoutes: RouteDef[] = [
  route({
    method: "GET", path: "/staff/dashboard", scopes: ["staff:read"], tag: "Staff tools", summary: "Analytics dashboard metrics, 30-day history and recent staff writes",
    handler: async (input) => {
      const p = input.permissions;
      requireView(canAccessAnyStaffTool(p));
      const access = { players: canViewStaffPlayers(p), economy: canViewStaffEconomy(p), vehicles: canViewStaffVehicles(p) };
      const [metrics, history, lastSnapshotAt, recentWrites] = await Promise.all([
        getDashboardMetrics(access),
        access.economy && access.players ? getMetricHistory(30) : Promise.resolve([]),
        getLatestSnapshotTime(),
        listRecentStaffAuditEvents(15, { players: access.players, vehicles: access.vehicles }).catch(() => null),
      ]);
      return { body: { metrics, history, lastSnapshotAt, recentStaffWrites: recentWrites } };
    },
  }),
  route({
    method: "GET", path: "/staff/snapshots", scopes: ["staff:read"], tag: "Staff tools", summary: "Daily metric snapshot history",
    query: [{ name: "days", description: "1-365, default 30." }],
    handler: async (input) => {
      requireView(canViewStaffPlayers(input.permissions) && canViewStaffEconomy(input.permissions));
      const days = Number(input.query.get("days") ?? 30);
      if (!Number.isInteger(days) || days < 1 || days > 365) throw badRequest("days must be between 1 and 365.");
      return { body: { items: await getMetricHistory(days), lastSnapshotAt: await getLatestSnapshotTime() } };
    },
  }),
  route({
    method: "POST", path: "/staff/snapshots", scopes: ["staff:read", "staff:write"], tag: "Staff tools", summary: "Capture a metrics snapshot now",
    handler: async (input) => {
      input.target = { type: "snapshot" };
      await runAction(input.api, () => captureSnapshotAction());
      return { status: 201, body: { lastSnapshotAt: await getLatestSnapshotTime() } };
    },
  }),
  route({
    method: "POST", path: "/staff/schema/refresh", scopes: ["staff:write"], tag: "Staff tools", summary: "Refresh the detected FiveM tables and columns",
    handler: async (input) => {
      input.target = { type: "schema" };
      await runAction(input.api, () => refreshStaffSchemaAction());
      return { body: { ok: true } };
    },
  }),
  route({
    method: "GET", path: "/staff/economy", scopes: ["staff:read"], tag: "Staff tools", summary: "Server-wide cash, bank and account totals",
    handler: async (input) => {
      requireView(canViewStaffEconomy(input.permissions));
      const snapshot = await getStaffToolsSnapshot({ limit: 1, includeEconomy: true });
      connection(snapshot);
      return { body: { economy: snapshot.economy } };
    },
  }),
  route({
    method: "GET", path: "/staff/players", scopes: ["staff:read"], tag: "Staff tools", summary: "Search players",
    query: [{ name: "search", description: "Name, citizen id or identifier." }],
    handler: async (input) => {
      requireView(canViewStaffPlayers(input.permissions));
      const snapshot = await getStaffToolsSnapshot({ playerSearch: searchTerm(input.query) ?? "", limit: 60 });
      connection(snapshot);
      return { body: { items: snapshot.players.map(playerListItem), stats: snapshot.stats } };
    },
  }),
  route({
    method: "GET", path: "/staff/players/{identifier}", scopes: ["staff:read"], tag: "Staff tools", summary: "Player profile (overview, assets and history tabs)",
    query: [{ name: "include", description: "Comma-separated extra sections: `assets` (inventory), `history` (staff writes, mod log, compensation)." }],
    handler: async (input) => {
      requireView(canViewStaffPlayers(input.permissions));
      const include = new Set((input.query.get("include") ?? "").split(",").map((v) => v.trim()));
      const player = await getStaffPlayerDetail(input.params.identifier);
      if (!player) throw notFound("Player");
      const account = player.discordId ? await db.account.findFirst({ where: { provider: "discord", providerAccountId: player.discordId }, include: { user: { select: { name: true, email: true, image: true } } } }) : null;
      const body: Record<string, unknown> = {
        ...playerProfile(player),
        discordAccount: account?.user ? { name: account.user.name, email: account.user.email, image: account.user.image } : null,
        canManage: canManageStaffPlayers(input.permissions),
      };
      if (include.has("assets")) body.inventory = await getStaffPlayerInventory(player.identifier);
      if (include.has("history")) {
        const subjectIds = player.discordId ? [...new Set([player.discordId, player.discordId.replace(/^discord:/i, ""), player.discordId.startsWith("discord:") ? player.discordId : `discord:${player.discordId}`])] : [];
        const [staffWrites, modlog, comp] = await Promise.all([
          listPlayerStaffAuditEvents({ playerIdentifier: player.identifier, vehicleKeys: player.vehicles.map((v) => v.key), limit: 20 }).catch(() => null),
          input.api.scopes.has("modlog:read") && subjectIds.length ? db.playerReport.findMany({ where: { subjectDiscordId: { in: subjectIds } }, orderBy: { updatedAt: "desc" }, take: 10, include: { reporter: userSelect, assignee: userSelect, linkedIssues: { include: { issue: { select: { id: true, publicKey: true, title: true } } } } } }) : Promise.resolve([]),
          input.api.scopes.has("compensation:read") ? db.compensationRequest.findMany({ where: { OR: [{ playerIdentifier: player.identifier }, ...(player.discordId ? [{ discordId: player.discordId }] : [])] }, orderBy: { createdAt: "desc" }, include: compensationInclude }) : Promise.resolve([]),
        ]);
        body.history = {
          staffWrites,
          modlog: modlog.map((row) => ({ id: row.id, title: row.title, category: row.category, status: row.status, loggedBy: user(row.reporter), assignee: user(row.assignee), linkedIssues: row.linkedIssues.map((l) => ({ key: formatIssueRef(l.issue.publicKey, l.issue.id), title: l.issue.title })), createdAt: row.createdAt, updatedAt: row.updatedAt })),
          compensation: comp.map(compensation),
        };
      }
      return { body };
    },
  }),
  ...([["ban", togglePlayerBanAction, "banned"], ["whitelist", togglePlayerWhitelistAction, "whitelisted"]] as const).map(([name, action, field]) => route({
    method: "POST", path: `/staff/players/{identifier}/toggle-${name}`, scopes: ["staff:read", "players:write"], tag: "Staff tools",
    summary: `Toggle ${name} in the live game database`,
    description: `Flips the player's ${field} flag, exactly like the profile button, and records a staff audit event. Send \`expected\` (the current value) to avoid flipping it twice.`,
    body: s.obj({ expected: s.bool(`Current ${field} value you saw. 409 if it has changed.`) }),
    handler: async (input) => {
      if (!canManageStaffPlayers(input.permissions)) throw forbidden();
      const player = await getStaffPlayerDetail(input.params.identifier);
      if (!player) throw notFound("Player");
      input.target = { type: "player", id: player.identifier };
      const current = player[field];
      if (typeof input.body.expected === "boolean" && current !== input.body.expected) throw new ApiError(409, "state_changed", `${field} is already ${current}.`, { [field]: current });
      await gameWrite(input, () => action(formData({ playerIdentifier: player.identifier })));
      const after = await getStaffPlayerDetail(player.identifier);
      return { body: { identifier: player.identifier, [field]: after?.[field] ?? !current } };
    },
  })),
  route({
    method: "GET", path: "/staff/vehicles", scopes: ["staff:read"], tag: "Staff tools", summary: "Search vehicles",
    query: [{ name: "search", description: "Plate, model or owner." }],
    handler: async (input) => {
      requireView(canViewStaffVehicles(input.permissions));
      const snapshot = await getStaffToolsSnapshot({ vehicleSearch: searchTerm(input.query) ?? "", limit: 80 });
      connection(snapshot);
      return { body: { items: snapshot.vehicles.map(vehicle), stats: snapshot.stats, supportsPutAway: !!snapshot.vehicleCapabilities?.garageColumn, supportsToggleStored: !!snapshot.vehicleCapabilities?.storedColumn } };
    },
  }),
  route({
    method: "POST", path: "/staff/vehicles/{key}/toggle-stored", scopes: ["staff:read", "vehicles:write"], tag: "Staff tools", summary: "Toggle a vehicle's stored state",
    handler: async (input) => {
      if (!canManageStaffVehicles(input.permissions)) throw forbidden();
      input.target = { type: "vehicle", id: input.params.key };
      await gameWrite(input, () => toggleVehicleStorageAction(formData({ vehicleKey: input.params.key })));
      return { body: { ok: true } };
    },
  }),
  route({
    method: "POST", path: "/staff/vehicles/{key}/put-away", scopes: ["staff:read", "vehicles:write"], tag: "Staff tools", summary: "Put a vehicle away in a garage",
    body: s.obj({ garage: s.str({ minLength: 1, maxLength: 100 }) }, ["garage"]),
    handler: async (input) => {
      if (!canManageStaffVehicles(input.permissions)) throw forbidden();
      input.target = { type: "vehicle", id: input.params.key };
      await gameWrite(input, () => putAwayVehicleAction(formData({ vehicleKey: input.params.key, garageName: input.body.garage })));
      return { body: { ok: true } };
    },
  }),
  route({
    method: "GET", path: "/staff/audit", scopes: ["staff:read"], tag: "Staff tools", summary: "Recent staff writes to the game database",
    query: [{ name: "limit", description: "1-100, default 15." }],
    handler: async (input) => {
      const p = input.permissions;
      requireView(canViewStaffPlayers(p) || canViewStaffVehicles(p));
      const limit = Number(input.query.get("limit") ?? 15);
      if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw badRequest("limit must be between 1 and 100.");
      return { body: { items: await listRecentStaffAuditEvents(limit, { players: canViewStaffPlayers(p), vehicles: canViewStaffVehicles(p) }) } };
    },
  }),

  // ----- compensation -----
  route({
    method: "GET", path: "/compensation", scopes: ["compensation:read"], tag: "Compensation", summary: "List compensation requests",
    query: [{ name: "status", description: "OPEN (default), APPROVED, DENIED, PAID or ALL." }, { name: "playerIdentifier", description: "Filter by player." }],
    handler: async (input) => {
      await compensationContext(input);
      const status = (input.query.get("status") ?? "OPEN").toUpperCase();
      if (status !== "ALL" && !isCompensationStatus(status)) throw badRequest(`status must be one of ${COMPENSATION_STATUSES.join(", ")} or ALL.`);
      const player = input.query.get("playerIdentifier");
      const rows = await db.compensationRequest.findMany({ where: { ...(status === "ALL" ? {} : { status }), ...(player ? { playerIdentifier: player } : {}) }, orderBy: { updatedAt: "desc" }, include: compensationInclude, take: 500 });
      return { body: { items: rows.map(compensation) } };
    },
  }),
  route({
    method: "GET", path: "/compensation/{id}", scopes: ["compensation:read"], tag: "Compensation", summary: "Get a compensation request",
    handler: async (input) => {
      await compensationContext(input);
      const row = await db.compensationRequest.findUnique({ where: { id: input.params.id }, include: compensationInclude });
      if (!row) throw notFound("Compensation request");
      return { body: compensation(row) };
    },
  }),
  route({
    method: "POST", path: "/compensation", scopes: ["compensation:write"], creates: true, tag: "Compensation", summary: "File a compensation request",
    description: "Records the decision queue only; payouts still happen in game. Needs a cash amount, bank amount and/or items.",
    body: s.obj({
      playerIdentifier: s.str({ minLength: 1, maxLength: 200 }), playerName: s.nullableStr({ maxLength: 200 }), discordId: s.nullableStr({ maxLength: 40 }),
      reason: s.str({ minLength: 1, maxLength: 5000 }), cashAmount: s.nullableNum({ minimum: 0 }), bankAmount: s.nullableNum({ minimum: 0 }),
      items: s.arr(s.obj({ name: s.str({ minLength: 1, maxLength: 200 }), quantity: s.num({ minimum: 0 }) }, ["name", "quantity"]), { maxItems: 100 }),
      evidence: s.nullableStr({ maxLength: 5000 }), assigneeId: s.nullableStr({ maxLength: 200 }),
    }, ["playerIdentifier", "reason"]),
    handler: async (input) => {
      await compensationContext(input);
      if (!canManageCompensation(input.permissions)) throw forbidden("You do not have permission to file compensation requests.");
      const b = input.body;
      await runAction(input.api, () => createCompensationRequest(formData({
        playerIdentifier: b.playerIdentifier, playerName: b.playerName ?? "", discordId: b.discordId ?? "", reason: b.reason, evidence: b.evidence ?? "",
        cashAmount: b.cashAmount ?? "", bankAmount: b.bankAmount ?? "", assigneeId: b.assigneeId ?? "",
        items: (b.items ?? []).map((item: { name: string; quantity: number }) => `${item.quantity}x ${item.name.replace(/\r?\n/g, " ")}`).join("\n"),
      })));
      const id = createdId(input.api, "CompensationRequest");
      if (!id) throw new ApiError(500, "internal_error", "The request was not created.");
      input.target = { type: "compensation", id };
      return { status: 201, body: compensation(await db.compensationRequest.findUniqueOrThrow({ where: { id }, include: compensationInclude })) };
    },
  }),
  route({
    method: "PATCH", path: "/compensation/{id}", scopes: ["compensation:write"], tag: "Compensation", summary: "Assign, approve, deny, reopen or mark paid",
    description: "Allowed transitions: OPEN -> APPROVED | DENIED; APPROVED -> PAID | DENIED; DENIED -> OPEN.",
    body: s.obj({ version: s.version(), status: s.enum(COMPENSATION_STATUSES), assigneeId: s.nullableStr({ maxLength: 200, description: "Member user id, or null to unassign." }) }, ["version"]),
    handler: async (input) => {
      await compensationContext(input);
      if (!canManageCompensation(input.permissions)) throw forbidden("You do not have permission to update compensation requests.");
      const row = await db.compensationRequest.findUnique({ where: { id: input.params.id }, select: { id: true, version: true } });
      if (!row) throw notFound("Compensation request");
      input.target = { type: "compensation", id: row.id };
      expectVersion(input.api, "CompensationRequest", row.id, input.body.version, row.version);
      const assigneeId = "assigneeId" in input.body ? input.body.assigneeId ?? "none" : "";
      await runAction(input.api, () => updateCompensationRequest(formData({ id: row.id, status: input.body.status ?? "", assigneeId })));
      return { body: compensation(await db.compensationRequest.findUniqueOrThrow({ where: { id: row.id }, include: compensationInclude })) };
    },
  }),
];
