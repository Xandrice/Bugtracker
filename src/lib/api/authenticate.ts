import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import type { ProjectRole } from "@/lib/permissions";
import { ApiError } from "./http";
import { expandScopes, normalizeScopes } from "./scopes";
import { findMemberForUser, getAllowedTokenRoles, hashApiToken, looksLikeApiToken, memberRole } from "./tokens";

export const RATE_LIMIT_PER_MINUTE = 120;
const LAST_USED_WRITE_MS = 60_000;

export type AuthenticatedToken = {
  tokenId: string;
  tokenName: string;
  user: { id: string; name: string | null; email: string | null; image: string | null };
  role: ProjectRole;
  scopes: Set<string>;
  grantedScopes: string[];
  expiresAt: Date;
  rate: { limit: number; remaining: number; resetSeconds: number };
};

const URL_TOKEN_PARAMS = /^(access_?token|token|api_?key|apikey|bearer|auth|authorization)$/i;

function isLocalRequest(url: URL) {
  return process.env.NODE_ENV !== "production" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
}

/** HTTPS only. Vercel terminates TLS and forwards the original protocol. */
export function assertHttps(req: Request) {
  const url = new URL(req.url);
  const forwarded = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  const protocol = forwarded || url.protocol.replace(":", "");
  if (protocol !== "https" && !isLocalRequest(url)) {
    throw new ApiError(403, "https_required", "The API is only available over HTTPS.");
  }
}

/**
 * Tokens must never travel in a URL (they end up in logs and history). A token
 * found there is refused, and if it is a real token it is revoked as exposed.
 */
export async function rejectTokenInUrl(req: Request) {
  const url = new URL(req.url);
  let found: string | null = null;
  for (const [name, value] of url.searchParams) {
    if (URL_TOKEN_PARAMS.test(name) || looksLikeApiToken(value)) {
      found = looksLikeApiToken(value) ? value : found ?? "";
    }
  }
  if (found === null) return;
  if (found) {
    await db.apiToken.updateMany({
      where: { tokenHash: hashApiToken(found), revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: "EXPOSED_IN_URL" },
    });
  }
  throw new ApiError(400, "token_in_url", "Send the token in the Authorization header, never in the URL. A token sent in a URL is revoked; create a new one.");
}

function unauthenticated(code: string, message: string) {
  return new ApiError(401, code, message, null, { "WWW-Authenticate": `Bearer realm="renegade-ops", error="invalid_token"` });
}

export async function authenticate(req: Request): Promise<AuthenticatedToken> {
  const header = req.headers.get("authorization") || "";
  const match = /^Bearer\s+(\S+)\s*$/i.exec(header);
  if (!match) throw unauthenticated("unauthenticated", "Send a personal access token as `Authorization: Bearer <token>`.");
  const secret = match[1];
  if (!looksLikeApiToken(secret)) throw unauthenticated("invalid_token", "The token is not valid.");

  const token = await db.apiToken.findUnique({
    where: { tokenHash: hashApiToken(secret) },
    include: { user: { select: { id: true, name: true, email: true, image: true } } },
  });
  if (!token) throw unauthenticated("invalid_token", "The token is not valid.");
  if (token.revokedAt) throw unauthenticated("token_revoked", "This token has been revoked.");
  const now = new Date();
  if (token.expiresAt <= now) throw unauthenticated("token_expired", "This token has expired. Create a new one in Settings > API tokens.");

  // Membership and role are read fresh on every request, so removal or a role
  // change takes effect immediately.
  const member = await findMemberForUser(token.userId);
  if (!member) {
    await db.apiToken.updateMany({ where: { id: token.id, revokedAt: null }, data: { revokedAt: now, revokedReason: "MEMBER_REMOVED" } });
    throw unauthenticated("member_removed", "The token's member is no longer on the panel. The token has been revoked.");
  }
  const role = memberRole(member);
  const allowedRoles = await getAllowedTokenRoles();
  if (!role || !allowedRoles.includes(role)) {
    throw new ApiError(403, "role_not_allowed", `The ${role ?? "current"} role is not allowed to use API tokens.`);
  }

  const rate = await consumeRateLimit(token.id, now);

  if (!token.lastUsedAt || now.getTime() - token.lastUsedAt.getTime() > LAST_USED_WRITE_MS) {
    await db.apiToken.update({ where: { id: token.id }, data: { lastUsedAt: now } }).catch(() => undefined);
  }

  const grantedScopes = normalizeScopes(token.scopes);
  return {
    tokenId: token.id,
    tokenName: token.name,
    user: token.user,
    role,
    scopes: expandScopes(grantedScopes),
    grantedScopes,
    expiresAt: token.expiresAt,
    rate,
  };
}

/** Fixed one-minute window stored in Postgres, so it holds across serverless instances. */
export async function consumeRateLimit(tokenId: string, now = new Date()) {
  const windowStart = new Date(Math.floor(now.getTime() / 60_000) * 60_000);
  const resetSeconds = Math.max(1, Math.ceil((windowStart.getTime() + 60_000 - now.getTime()) / 1000));
  let count: number;
  try {
    count = (await db.apiRateLimit.upsert({
      where: { tokenId_windowStart: { tokenId, windowStart } },
      create: { tokenId, windowStart, count: 1 },
      update: { count: { increment: 1 } },
      select: { count: true },
    })).count;
  } catch (error) {
    // Two first requests in the same window can race on the insert; the retry updates.
    if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")) throw error;
    count = (await db.apiRateLimit.update({ where: { tokenId_windowStart: { tokenId, windowStart } }, data: { count: { increment: 1 } }, select: { count: true } })).count;
  }
  const rate = { limit: RATE_LIMIT_PER_MINUTE, remaining: Math.max(0, RATE_LIMIT_PER_MINUTE - count), resetSeconds };
  if (count > RATE_LIMIT_PER_MINUTE) {
    throw new ApiError(429, "rate_limited", `Rate limit is ${RATE_LIMIT_PER_MINUTE} requests per minute per token.`, { retryAfterSeconds: resetSeconds }, {
      "Retry-After": String(resetSeconds),
      ...rateHeaders(rate),
    });
  }
  return rate;
}

export function rateHeaders(rate: { limit: number; remaining: number; resetSeconds: number }): Record<string, string> {
  return { "X-RateLimit-Limit": String(rate.limit), "X-RateLimit-Remaining": String(rate.remaining), "X-RateLimit-Reset": String(rate.resetSeconds) };
}
