"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/../auth";
import { db } from "@/lib/db";
import { getApiContext } from "@/lib/api/context";
import { API_TOKEN_ROLES_SETTING, normalizeScopes } from "@/lib/api/scopes";
import {
  displayPrefix,
  findMemberForUser,
  generateApiToken,
  getAllowedTokenRoles,
  hashApiToken,
  memberRole,
  parseExpiryDays,
  parseTokenName,
} from "@/lib/api/tokens";
import { PROJECT_ROLES, type ProjectRole } from "@/lib/permissions";

const MAX_ACTIVE_TOKENS = 10;

export type ApiTokenRow = {
  id: string;
  name: string;
  prefix: string;
  scopes: string[];
  createdAt: string;
  expiresAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  revokedReason: string | null;
  owner: { id: string; name: string | null } | null;
  status: "active" | "expired" | "revoked";
};

export type ApiTokenSettings = {
  canCreate: boolean;
  role: ProjectRole | null;
  isOwner: boolean;
  allowedRoles: ProjectRole[];
  mine: ApiTokenRow[];
  all: ApiTokenRow[] | null;
};

/**
 * Token management runs only from a signed-in browser session. Inside an API
 * request `auth()` resolves to the token's member, so refuse outright: a token
 * can never create, edit or revoke tokens.
 */
async function sessionActor() {
  if (getApiContext()) throw new Error("API tokens cannot be managed through the API.");
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) throw new Error("Sign in to manage API tokens.");
  const member = await findMemberForUser(userId);
  const role = memberRole(member);
  const allowedRoles = await getAllowedTokenRoles();
  return { userId, role, isOwner: role === "Owner", canCreate: !!role && allowedRoles.includes(role), allowedRoles };
}

type TokenWithUser = Awaited<ReturnType<typeof db.apiToken.findMany<{ include: { user: { select: { id: true; name: true } } } }>>>[number];

function row(token: TokenWithUser): ApiTokenRow {
  const now = Date.now();
  return {
    id: token.id,
    name: token.name,
    prefix: token.tokenPrefix,
    scopes: normalizeScopes(token.scopes),
    createdAt: token.createdAt.toISOString(),
    expiresAt: token.expiresAt.toISOString(),
    lastUsedAt: token.lastUsedAt?.toISOString() ?? null,
    revokedAt: token.revokedAt?.toISOString() ?? null,
    revokedReason: token.revokedReason,
    owner: token.user ? { id: token.user.id, name: token.user.name } : null,
    status: token.revokedAt ? "revoked" : token.expiresAt.getTime() <= now ? "expired" : "active",
  };
}

export async function getApiTokenSettings(): Promise<ApiTokenSettings> {
  const actor = await sessionActor();
  const include = { user: { select: { id: true, name: true } } } as const;
  const [mine, all] = await Promise.all([
    db.apiToken.findMany({ where: { userId: actor.userId }, include, orderBy: { createdAt: "desc" } }),
    actor.isOwner ? db.apiToken.findMany({ include, orderBy: { createdAt: "desc" }, take: 500 }) : Promise.resolve(null),
  ]);
  return { canCreate: actor.canCreate, role: actor.role, isOwner: actor.isOwner, allowedRoles: actor.allowedRoles, mine: mine.map(row), all: all ? all.map(row) : null };
}

export async function createApiToken(input: { name: string; scopes: string[]; expiresInDays: number }): Promise<{ error?: string; token?: string; row?: ApiTokenRow }> {
  const actor = await sessionActor();
  if (!actor.canCreate) return { error: `Your role (${actor.role ?? "none"}) is not allowed to create API tokens.` };
  const name = parseTokenName(input?.name);
  if (!name) return { error: "Enter a token name of 1-60 characters." };
  const days = parseExpiryDays(input?.expiresInDays);
  if (!days) return { error: "Choose an expiry between 1 and 365 days." };
  const scopes = normalizeScopes(input?.scopes);
  if (!scopes.length) return { error: "Choose at least one scope." };
  const active = await db.apiToken.count({ where: { userId: actor.userId, revokedAt: null, expiresAt: { gt: new Date() } } });
  if (active >= MAX_ACTIVE_TOKENS) return { error: `You already have ${MAX_ACTIVE_TOKENS} active tokens. Revoke one first.` };

  const secret = generateApiToken();
  const token = await db.apiToken.create({
    data: {
      userId: actor.userId,
      name,
      tokenHash: hashApiToken(secret),
      tokenPrefix: displayPrefix(secret),
      scopes,
      expiresAt: new Date(Date.now() + days * 24 * 60 * 60 * 1000),
    },
    include: { user: { select: { id: true, name: true } } },
  });
  revalidatePath("/settings");
  // The only time the secret leaves the server. It is not stored or logged.
  return { token: secret, row: row(token) };
}

export async function revokeApiToken(id: string): Promise<{ error?: string }> {
  const actor = await sessionActor();
  if (typeof id !== "string" || !id) return { error: "Choose a token." };
  const token = await db.apiToken.findUnique({ where: { id }, select: { userId: true, revokedAt: true } });
  if (!token || (token.userId !== actor.userId && !actor.isOwner)) return { error: "Token not found." };
  if (!token.revokedAt) {
    await db.apiToken.update({ where: { id }, data: { revokedAt: new Date(), revokedById: actor.userId, revokedReason: token.userId === actor.userId ? "REVOKED_BY_OWNER" : "REVOKED_BY_ADMIN" } });
  }
  revalidatePath("/settings");
  return {};
}

export async function saveApiTokenRoles(roles: string[]): Promise<{ error?: string; allowedRoles?: ProjectRole[] }> {
  const actor = await sessionActor();
  if (!actor.isOwner) return { error: "Only Owners can change which roles may create API tokens." };
  if (!Array.isArray(roles)) return { error: "Choose roles." };
  const allowed = PROJECT_ROLES.filter((role) => roles.includes(role));
  await db.appSetting.upsert({
    where: { key: API_TOKEN_ROLES_SETTING },
    create: { key: API_TOKEN_ROLES_SETTING, value: JSON.stringify(allowed) },
    update: { value: JSON.stringify(allowed) },
  });
  revalidatePath("/settings");
  return { allowedRoles: allowed };
}
