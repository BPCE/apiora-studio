import { load } from "js-yaml";

export const APIORA_NEEDS_EXTENSION_KEY = "x-apiora-needs";
export const APIORA_NEEDS_VERSION = 1;

export interface OpenApiNeedRowForm {
  how: string;
  inputs: string;
  outputs: string;
  goal: string;
}

export interface OpenApiWhatBlockForm {
  what: string;
  rows: OpenApiNeedRowForm[];
}

export interface OpenApiNeedsForm {
  apioraNeedsVersion: number;
  whos: string;
  whosUsers: boolean;
  whosApplications: boolean;
  whats: OpenApiWhatBlockForm[];
}

export function createEmptyNeedRow(): OpenApiNeedRowForm {
  return { how: "", inputs: "", outputs: "", goal: "" };
}

export function createEmptyWhatBlock(): OpenApiWhatBlockForm {
  return { what: "", rows: [createEmptyNeedRow()] };
}

export function createEmptyOpenApiNeedsForm(): OpenApiNeedsForm {
  return {
    apioraNeedsVersion: APIORA_NEEDS_VERSION,
    whos: "",
    whosUsers: false,
    whosApplications: false,
    whats: [createEmptyWhatBlock()],
  };
}

export function parseNeedsFromOpenApiYaml(content: string): OpenApiNeedsForm {
  const doc = parseYamlDocument(content);
  if (!doc) {
    return createEmptyOpenApiNeedsForm();
  }

  if (!(APIORA_NEEDS_EXTENSION_KEY in doc)) {
    return createEmptyOpenApiNeedsForm();
  }

  return parseNeedsPayload(doc[APIORA_NEEDS_EXTENSION_KEY]);
}

export function needsHasContent(needs: OpenApiNeedsForm): boolean {
  if (needs.whos.trim()) {
    return true;
  }
  if (needs.whosUsers || needs.whosApplications) {
    return true;
  }

  return needs.whats.some(
    (block) =>
      block.what.trim() ||
      block.rows.some(
        (row) =>
          row.how.trim() ||
          row.inputs.trim() ||
          row.outputs.trim() ||
          row.goal.trim(),
      ),
  );
}

export function serializeNeedsForExtension(
  needs: OpenApiNeedsForm,
): Record<string, unknown> {
  return {
    apioraNeedsVersion: APIORA_NEEDS_VERSION,
    whos: needs.whos.trim(),
    whosUsers: !!needs.whosUsers,
    whosApplications: !!needs.whosApplications,
    whats: needs.whats.map((block) => ({
      what: block.what.trim(),
      rows: block.rows.map((row) => ({
        how: row.how.trim(),
        inputs: row.inputs.trim(),
        outputs: row.outputs.trim(),
        goal: row.goal.trim(),
      })),
    })),
  };
}

function parseNeedsPayload(raw: unknown): OpenApiNeedsForm {
  const base = createEmptyOpenApiNeedsForm();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return base;
  }

  const record = raw as Record<string, unknown>;
  base.whos = readString(record["whos"]);
  base.whosUsers = !!record["whosUsers"];
  base.whosApplications = !!record["whosApplications"];

  const version = record["apioraNeedsVersion"];
  if (typeof version === "number" && Number.isFinite(version)) {
    base.apioraNeedsVersion = version;
  }

  const whatsRaw = record["whats"];
  if (!Array.isArray(whatsRaw)) {
    return base;
  }

  if (whatsRaw.length === 0) {
    base.whats = [];
    return base;
  }

  const whats = whatsRaw
    .map((entry) => parseWhatBlock(entry))
    .filter((block): block is OpenApiWhatBlockForm => block !== null);

  base.whats = whats;
  return base;
}

function parseWhatBlock(entry: unknown): OpenApiWhatBlockForm | null {
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
    return null;
  }

  const record = entry as Record<string, unknown>;
  const rowsRaw = record["rows"];
  const rows = Array.isArray(rowsRaw)
    ? rowsRaw
        .map((row) => parseNeedRow(row))
        .filter((row): row is OpenApiNeedRowForm => row !== null)
    : [];

  return {
    what: readString(record["what"]),
    rows: rows.length > 0 ? rows : [],
  };
}

function parseNeedRow(entry: unknown): OpenApiNeedRowForm | null {
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
    return null;
  }

  const record = entry as Record<string, unknown>;
  return {
    how: readString(record["how"]),
    inputs: readString(record["inputs"]),
    outputs: readString(record["outputs"]),
    goal: readString(record["goal"]),
  };
}

function parseYamlDocument(content: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = load(content);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

function readString(value: unknown): string {
  return value == null ? "" : String(value).trim();
}
