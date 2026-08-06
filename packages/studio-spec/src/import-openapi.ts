import { dump, load } from "js-yaml";

export type NormalizeOpenApiImportResult =
  | { ok: true; yaml: string }
  | { ok: false; error: string };

/** Accept `.yaml`, `.yml`, and `.json` OpenAPI uploads. */
export function isOpenApiImportFileName(fileName: string): boolean {
  return /\.(ya?ml|json)$/i.test(fileName.trim());
}

/**
 * Validate OpenAPI YAML/JSON for import.
 * YAML keeps the original text (quotes, folded blocks, blank lines).
 * JSON is converted to YAML for the studio editor.
 */
export function normalizeOpenApiImportToYaml(
  content: string,
): NormalizeOpenApiImportResult {
  const withoutBom = content.replace(/^\uFEFF/, "");
  const trimmed = withoutBom.trim();
  if (!trimmed) {
    return { ok: false, error: "The file is empty." };
  }

  let parsed: unknown;
  try {
    parsed = load(trimmed);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, error: `Invalid OpenAPI document: ${message}` };
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return {
      ok: false,
      error: "Invalid OpenAPI document: root must be a mapping (object).",
    };
  }

  // JSON documents parse via js-yaml; re-dump so the editor always gets YAML.
  if (trimmed.startsWith("{")) {
    return {
      ok: true,
      yaml: dump(parsed, { lineWidth: -1, noRefs: true }),
    };
  }

  return { ok: true, yaml: withoutBom };
}

/** Prefer OpenAPI `info.title`, then file stem, then a default label. */
export function resolveImportedOpenApiProjectTitle(
  yaml: string,
  fileName = "",
): string {
  try {
    const parsed = load(yaml);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const info = (parsed as Record<string, unknown>)["info"];
      if (info && typeof info === "object" && !Array.isArray(info)) {
        const title = String((info as Record<string, unknown>)["title"] ?? "").trim();
        if (title) {
          return title;
        }
      }
    }
  } catch {
    // fall through
  }

  const stem = fileName.replace(/\.(ya?ml|json)$/i, "").trim();
  return stem || "Imported API";
}
