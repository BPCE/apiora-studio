import type { ModelingModel } from '@apiora/studio-spec';

export interface SchemaRefCatalogEntry {
  name: string;
  ref: string;
}

export function buildSchemaRefCatalog(
  projectModels: ModelingModel[],
  passthroughSchemaNames: string[] = [],
): SchemaRefCatalogEntry[] {
  const byRef = new Map<string, SchemaRefCatalogEntry>();

  for (const model of projectModels) {
    const name = model.name.trim();
    if (!name) {
      continue;
    }
    const ref = `#/components/schemas/${name}`;
    byRef.set(ref, { name, ref });
  }

  for (const rawName of passthroughSchemaNames) {
    const name = rawName.trim();
    if (!name) {
      continue;
    }
    const ref = `#/components/schemas/${name}`;
    if (!byRef.has(ref)) {
      byRef.set(ref, { name, ref });
    }
  }

  return Array.from(byRef.values()).sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }),
  );
}

export function filterSchemaRefCatalog(
  entries: SchemaRefCatalogEntry[],
  query: string,
): SchemaRefCatalogEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) {
    return entries;
  }
  return entries.filter(
    (entry) => entry.name.toLowerCase().includes(q) || entry.ref.toLowerCase().includes(q),
  );
}
