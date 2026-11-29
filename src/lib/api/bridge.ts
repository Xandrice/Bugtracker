import { db } from "@/lib/db";
import { ApiError, conflict, forbidden, notFound } from "./http";
import type { ApiRequestContext } from "./context";

/**
 * Next's redirect()/notFound() throw control-flow errors. Server actions use them
 * to finish a form submit; in the API they mean "done" (or "missing").
 */
function controlFlow(error: unknown): { kind: "redirect"; url: string } | { kind: "notFound" } | null {
  const digest = error && typeof error === "object" ? (error as { digest?: unknown }).digest : undefined;
  if (typeof digest !== "string") return null;
  if (digest.startsWith("NEXT_REDIRECT")) return { kind: "redirect", url: digest.split(";")[2] ?? "" };
  if (digest.startsWith("NEXT_HTTP_ERROR_FALLBACK;404") || digest === "NEXT_NOT_FOUND") return { kind: "notFound" };
  return null;
}

/** Map an action's thrown message or `{ error }` result to an API error. */
export function actionError(message: string, details?: unknown): ApiError {
  const lower = message.toLowerCase();
  if (lower === "unauthorized") return new ApiError(401, "unauthenticated", "The token's member could not be signed in.");
  if (lower.includes("permission") || lower.includes("cannot start a discord thread") || lower.includes("you cannot")) return forbidden(message);
  if (lower.includes("not found") || lower.includes("no issue found") || lower.includes("no longer exists")) return new ApiError(404, "not_found", message, details);
  if (lower.includes("changed or is syncing") || lower.includes("changed or was removed") || lower.includes("being sent")) return conflict("conflict", message, details);
  if (lower.includes("already linked")) return conflict("conflict", message, details);
  return new ApiError(422, "unprocessable", message, details);
}

export type ActionOutcome<T> = { result: T | undefined; redirectedTo: string | null };

/**
 * Run an existing server action as the token's member. Errors thrown by the
 * action keep their user-facing message; unexpected ones become 500s upstream.
 */
export async function runAction<T>(api: ApiRequestContext, fn: () => Promise<T>): Promise<ActionOutcome<T>> {
  try {
    const result = await fn();
    const failure = result && typeof result === "object" ? (result as { error?: unknown; fieldErrors?: unknown }) : null;
    if (api.versionConflict) throw staleVersion();
    if (failure && typeof failure.error === "string" && failure.error) throw actionError(failure.error, failure.fieldErrors ?? null);
    return { result, redirectedTo: null };
  } catch (error) {
    if (api.versionConflict) throw staleVersion();
    const flow = controlFlow(error);
    if (flow?.kind === "redirect") {
      if (flow.url.includes("/api/auth/signin")) throw new ApiError(401, "unauthenticated", "The token's member could not be signed in.");
      return { result: undefined, redirectedTo: flow.url };
    }
    if (flow?.kind === "notFound") throw notFound();
    if (error instanceof ApiError) throw error;
    if (error instanceof Error && isUserFacing(error)) throw actionError(error.message);
    throw error;
  }
}

// Actions throw plain Errors with messages meant for people. Prisma and driver errors are not.
function isUserFacing(error: Error): boolean {
  const name = error.constructor?.name || "";
  return name === "Error" && !/prisma|invalid `|\bP\d{4}\b/i.test(error.message);
}

export function staleVersion(): ApiError {
  return conflict("version_conflict", "This record changed since you read it. Fetch it again and retry with the new version.");
}

export function formData(fields: Record<string, string | number | boolean | null | undefined | string[]>): FormData {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) for (const item of value) form.append(key, item);
    else form.set(key, value === null ? "" : String(value));
  }
  return form;
}

export function createdId(api: ApiRequestContext, model: string): string | null {
  return api.created.find((entry) => entry.model === model)?.id ?? null;
}

/** Arm the optimistic-concurrency guard for the action's first update of this row. */
export function expectVersion(api: ApiRequestContext, model: string, id: string, version: number | undefined, current: number) {
  if (version === undefined) return;
  if (version !== current) throw staleVersion();
  api.expectedVersion = { model, id, version, used: false };
}

/** Accepts the short public key (as shown in the UI) or the internal id. */
export async function resolveIssue(ref: string) {
  const normalized = ref.replace(/^#/, "").toLowerCase();
  const issue = await db.issue.findFirst({ where: { OR: [{ publicKey: normalized }, { id: ref }] }, select: { id: true, publicKey: true, version: true, parentIssueId: true, status: true } });
  if (!issue) throw notFound("Issue");
  return issue;
}
