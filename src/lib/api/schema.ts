// Minimal JSON Schema builder. The same objects validate request bodies and
// are published in the OpenAPI document, so the two cannot drift apart.

export type JsonSchema = {
  type?: "string" | "integer" | "number" | "boolean" | "object" | "array" | "null" | Array<"string" | "integer" | "number" | "boolean" | "object" | "array" | "null">;
  description?: string;
  enum?: readonly (string | number | boolean | null)[];
  format?: string;
  pattern?: string;
  minLength?: number;
  maxLength?: number;
  minimum?: number;
  maximum?: number;
  items?: JsonSchema;
  maxItems?: number;
  minItems?: number;
  properties?: Record<string, JsonSchema>;
  required?: string[];
  additionalProperties?: boolean | JsonSchema;
  $ref?: string;
  oneOf?: JsonSchema[];
  example?: unknown;
};

type Opts = Omit<JsonSchema, "type">;

export const s = {
  str: (opts: Opts = {}): JsonSchema => ({ type: "string", ...opts }),
  nullableStr: (opts: Opts = {}): JsonSchema => ({ type: ["string", "null"], ...opts }),
  date: (description?: string): JsonSchema => ({ type: ["string", "null"], format: "date", pattern: "^\\d{4}-\\d{2}-\\d{2}$", description: description ?? "Calendar date (YYYY-MM-DD), or null to clear." }),
  dateTime: (description?: string): JsonSchema => ({ type: "string", format: "date-time", description }),
  int: (opts: Opts = {}): JsonSchema => ({ type: "integer", ...opts }),
  nullableInt: (opts: Opts = {}): JsonSchema => ({ type: ["integer", "null"], ...opts }),
  num: (opts: Opts = {}): JsonSchema => ({ type: "number", ...opts }),
  nullableNum: (opts: Opts = {}): JsonSchema => ({ type: ["number", "null"], ...opts }),
  bool: (description?: string): JsonSchema => ({ type: "boolean", description }),
  enum: (values: readonly string[], description?: string): JsonSchema => ({ type: "string", enum: values, description }),
  arr: (items: JsonSchema, opts: Opts = {}): JsonSchema => ({ type: "array", items, ...opts }),
  obj: (properties: Record<string, JsonSchema>, required: string[] = [], opts: Opts = {}): JsonSchema => ({ type: "object", properties, required, additionalProperties: false, ...opts }),
  ref: (name: string): JsonSchema => ({ $ref: `#/components/schemas/${name}` }),
  version: (): JsonSchema => ({ type: "integer", minimum: 1, description: "The record's current `version`. A stale value returns 409 version_conflict." }),
};

function typeOf(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  if (typeof value === "number") return Number.isInteger(value) ? "integer" : "number";
  return typeof value;
}

/** Returns a list of human-readable problems, keyed by JSON path. Empty means valid. */
export function validate(schema: JsonSchema, value: unknown, path = "body"): Record<string, string> {
  const errors: Record<string, string> = {};
  if (schema.$ref || schema.oneOf) return errors;
  if (schema.type) {
    const allowed = Array.isArray(schema.type) ? schema.type : [schema.type];
    const actual = typeOf(value);
    const ok = allowed.some((type) => type === actual || (type === "number" && actual === "integer"));
    if (!ok) {
      errors[path] = `Expected ${allowed.join(" or ")}.`;
      return errors;
    }
  }
  if (schema.enum && !schema.enum.includes(value as never)) errors[path] = `Must be one of: ${schema.enum.join(", ")}.`;
  if (typeof value === "string") {
    if (schema.minLength !== undefined && value.length < schema.minLength) errors[path] = `Must be at least ${schema.minLength} characters.`;
    if (schema.maxLength !== undefined && value.length > schema.maxLength) errors[path] = `Must be ${schema.maxLength} characters or fewer.`;
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) errors[path] = "Has the wrong format.";
  }
  if (typeof value === "number") {
    if (schema.minimum !== undefined && value < schema.minimum) errors[path] = `Must be at least ${schema.minimum}.`;
    if (schema.maximum !== undefined && value > schema.maximum) errors[path] = `Must be at most ${schema.maximum}.`;
  }
  if (Array.isArray(value)) {
    if (schema.maxItems !== undefined && value.length > schema.maxItems) errors[path] = `Must contain ${schema.maxItems} items or fewer.`;
    if (schema.minItems !== undefined && value.length < schema.minItems) errors[path] = `Must contain at least ${schema.minItems} items.`;
    if (schema.items) value.forEach((item, index) => Object.assign(errors, validate(schema.items!, item, `${path}[${index}]`)));
  }
  if (value && typeof value === "object" && !Array.isArray(value) && schema.properties) {
    const record = value as Record<string, unknown>;
    for (const key of schema.required ?? []) if (!(key in record) || record[key] === undefined) errors[`${path}.${key}`] = "Required.";
    for (const [key, item] of Object.entries(record)) {
      const child = schema.properties[key];
      if (!child) {
        if (schema.additionalProperties === false) errors[`${path}.${key}`] = "Unknown field.";
        continue;
      }
      Object.assign(errors, validate(child, item, `${path}.${key}`));
    }
  }
  return errors;
}
