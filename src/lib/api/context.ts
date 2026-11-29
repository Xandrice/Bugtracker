import { AsyncLocalStorage } from "node:async_hooks";

/**
 * Per-request state for a REST API call. While a handler runs inside
 * `runWithApiContext`, `auth()` resolves to the token's member, so the
 * existing server actions (and their permission checks, Discord posts,
 * notifications and change logs) run unchanged on the member's behalf.
 */
export type ApiRequestContext = {
  tokenId: string;
  tokenName: string;
  userId: string;
  userName: string | null;
  userEmail: string | null;
  userImage: string | null;
  scopes: Set<string>;
  /** Text recorded in change logs, e.g. "API (Bot Office)". */
  via: string;
  /** Rows created during this request, captured by the db extension. */
  created: { model: string; id: string }[];
  /** Optimistic-concurrency guard applied to the first matching update. */
  expectedVersion: { model: string; id: string; version: number; used: boolean } | null;
  versionConflict: boolean;
};

const storage = new AsyncLocalStorage<ApiRequestContext>();

export function getApiContext(): ApiRequestContext | undefined {
  return storage.getStore();
}

export function runWithApiContext<T>(context: ApiRequestContext, fn: () => Promise<T>): Promise<T> {
  return storage.run(context, fn);
}

export function apiVia(tokenName: string): string {
  return `API (${tokenName})`;
}
