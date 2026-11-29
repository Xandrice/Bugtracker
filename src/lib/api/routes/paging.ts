import { badRequest } from "../http";

export function pageLimit(query: URLSearchParams, fallback: number, max: number): number {
  const raw = query.get("limit");
  if (raw === null) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1 || value > max) throw badRequest(`limit must be between 1 and ${max}.`);
  return value;
}

export function encodeCursor(value: unknown): string {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
}

export function decodeCursor<T>(raw: string | null): T | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(Buffer.from(raw, "base64url").toString("utf8"));
    if (value && typeof value === "object") return value as T;
  } catch {
    // Fall through to the error below.
  }
  throw badRequest("cursor is not valid. Start again without a cursor.");
}

export function searchTerm(query: URLSearchParams, name = "search"): string | undefined {
  const value = query.get(name)?.trim();
  if (!value) return undefined;
  if (value.length > 200) throw badRequest(`${name} must be 200 characters or fewer.`);
  return value;
}
