export function isSpecRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export function cloneSpecValue<T>(value: T): T {
  if (value === undefined) {
    return value;
  }
  return JSON.parse(JSON.stringify(value)) as T;
}

export function readSpecString(value: unknown): string {
  return value == null ? "" : String(value).trim();
}

export function readSpecStringArray(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  const items = value
    .map((entry) => readSpecString(entry))
    .filter((entry) => entry.length > 0);
  return items.length > 0 ? items : undefined;
}
