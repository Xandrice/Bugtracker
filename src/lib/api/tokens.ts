import { createHash, randomBytes } from "node:crypto";
import { db } from "@/lib/db";
import { PROJECT_ROLES, type ProjectRole } from "@/lib/permissions";
import {
  API_TOKEN_DEFAULT_DAYS,
  API_TOKEN_MAX_DAYS,
  API_TOKEN_ROLES_SETTING,
  DEFAULT_API_TOKEN_ROLES,
  normalizeScopes,
} from "./scopes";

export const TOKEN_PREFIX = "rops_";
const TOKEN_PATTERN = /^rops_[A-Za-z0-9_-]{43}$/;

/** 256 bits of randomness. Shown once; only the SHA-256 hash is stored. */
export function generateApiToken(): string {
  return `${TOKEN_PREFIX}${randomBytes(32).toString("base64url")}`;
}

export function looksLikeApiToken(value: string): boolean {
  return TOKEN_PATTERN.test(value);
}

// The secret is 256 random bits, so a fast unsalted hash cannot be brute-forced.
export function hashApiToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function displayPrefix(token: string): string {
  return token.slice(0, TOKEN_PREFIX.length + 6);
}

export async function getAllowedTokenRoles(): Promise<ProjectRole[]> {
  const setting = await db.appSetting.findUnique({ where: { key: API_TOKEN_ROLES_SETTING }, select: { value: true } });
  if (!setting) return [...DEFAULT_API_TOKEN_ROLES];
  try {
    const parsed = JSON.parse(setting.value);
    if (Array.isArray(parsed)) return PROJECT_ROLES.filter((role) => parsed.includes(role));
  } catch {
    // Fall back to the default below.
  }
  return [...DEFAULT_API_TOKEN_ROLES];
}

export function parseExpiryDays(value: unknown): number | null {
  const days = value === undefined || value === null || value === "" ? API_TOKEN_DEFAULT_DAYS : Number(value);
  return Number.isInteger(days) && days >= 1 && days <= API_TOKEN_MAX_DAYS ? days : null;
}

export function parseTokenName(value: unknown): string | null {
  const name = typeof value === "string" ? value.trim() : "";
  return name && name.length <= 60 ? name : null;
}

export function parseTokenScopes(value: unknown): string[] {
  return normalizeScopes(value);
}

export async function findMemberForUser(userId: string) {
  const account = await db.account.findFirst({ where: { userId, provider: "discord" }, select: { providerAccountId: true } });
  if (!account) return null;
  return db.projectMember.findUnique({ where: { discordId: account.providerAccountId }, include: { staffRole: { select: { baseRole: true } } } });
}

/** Effective project role, resolved the same way as `getPermissionContext`. */
export function memberRole(member: { role: string; staffRole: { baseRole: string } | null } | null): ProjectRole | null {
  const base = member?.staffRole?.baseRole;
  if (base && PROJECT_ROLES.includes(base as ProjectRole)) return base as ProjectRole;
  return member && PROJECT_ROLES.includes(member.role as ProjectRole) ? (member.role as ProjectRole) : null;
}
