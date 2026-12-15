import {
  createYamlPositionResolver,
  jsonPointerToSegments,
} from "@apiora/oas-diagnostics";
import type { YamlPositionResolver } from "@apiora/oas-diagnostics";
import type { Document } from "@stoplight/spectral-core";

/** Retain the original public Spectral document, never its dereferenced result or a Modeling AST. */
export const createSpectralSourceResolver = (
  document: Pick<Document, "data" | "getRangeForJsonPath">,
  content: string,
): YamlPositionResolver => {
  let nativeFallback: YamlPositionResolver | undefined;
  return (pointer) => {
    const original = jsonPointerToSegments(pointer);
    if (!original?.length) return null;
    let segments = original.map((key) => ({ key, original: true }));
    let value: unknown = document.data;
    let path: Array<string | number> = [];
    let referenceParent: Array<string | number> = [];
    let index = 0;
    const refs = new Set<string>();
    while (index < segments.length) {
      const segment = segments[index]!;
      const key = segment.key;
      if (value && typeof value === "object" && Object.hasOwn(value, key)) {
        path.push(Array.isArray(value) ? Number(key) : key);
        value = Reflect.get(value, key);
        if (segment.original) refs.clear();
        index += 1;
        continue;
      }
      const ref: unknown =
        value && typeof value === "object" && Object.hasOwn(value, "$ref")
          ? Reflect.get(value, "$ref")
          : null;
      if (typeof ref === "string" && ref.startsWith("#")) {
        const target = jsonPointerToSegments(ref, "uri-fragment");
        if (target && !refs.has(ref)) {
          refs.add(ref);
          segments = [
            ...target.map((key) => ({ key, original: false })),
            ...segments.slice(index),
          ];
          if (path.length) referenceParent = path;
          path = [];
          index = 0;
          value = document.data;
          continue;
        }
      }
      break;
    }
    const locationPath = path.length ? path : referenceParent;
    if (!locationPath.length) return null;
    const range = document.getRangeForJsonPath(locationPath, true);
    if (range) return range.start.line;
    // Spectral's public locator has no range for some alias descendants.
    // Preserve native AST correctness for that case, at most once per operation.
    nativeFallback ??= createYamlPositionResolver(content);
    return nativeFallback(pointer);
  };
};
