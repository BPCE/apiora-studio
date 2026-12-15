import {
  createEmptySecurityScheme,
  endpointSecurityKey,
  listJourneyRoutes,
  oauthScopesByScheme,
  type EndpointSecurityLineForm,
  type GlobalSecurityRequirementForm,
  type OpenApiEndpointsDoc,
  type OpenApiPathRowForm,
  type OpenApiSecurityForm,
  type SecuritySchemeForm,
} from '@apiora/studio-spec';

export type SecurityRouteRow = { method: string; path: string };

export type EndpointSecurityBlock = {
  key: string;
  method: string;
  path: string;
  lines: EndpointSecurityLineForm[];
  inherits: boolean;
};

export function namedSecuritySchemes(schemes: SecuritySchemeForm[]): string[] {
  return schemes.map((scheme) => scheme.name.trim()).filter(Boolean);
}

export function nextSecuritySchemeName(schemes: SecuritySchemeForm[]): string {
  const names = new Set(schemes.map((scheme) => scheme.name.trim()));
  let index = 1;
  while (names.has(`Scheme${index}`)) {
    index += 1;
  }
  return `Scheme${index}`;
}

export function buildSecurityRouteRows(
  pathRows: OpenApiPathRowForm[],
  endpointsDoc: OpenApiEndpointsDoc | null,
): SecurityRouteRow[] {
  const seen = new Set<string>();
  const rows: SecurityRouteRow[] = [];

  for (const row of pathRows) {
    const path = row.path.trim();
    if (!path) {
      continue;
    }
    const key = endpointSecurityKey(row.method, path);
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    rows.push({ method: row.method, path });
  }

  for (const route of listJourneyRoutes(endpointsDoc)) {
    const path = route.path.trim();
    if (!path) {
      continue;
    }
    const key = endpointSecurityKey(route.method, path);
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    rows.push({ method: route.method, path });
  }

  return rows;
}

export function buildEndpointSecurityBlocks(
  routeRows: SecurityRouteRow[],
  overrides: OpenApiSecurityForm['endpointOverrides'],
): EndpointSecurityBlock[] {
  return routeRows.map((row) => {
    const key = endpointSecurityKey(row.method, row.path);
    return {
      key,
      method: row.method,
      path: row.path,
      lines: overrides[key] ?? [],
      inherits: !Object.hasOwn(overrides, key),
    };
  });
}

export function scopesForSchemeName(
  scopesMap: Record<string, string[]>,
  schemeName: string,
): string[] {
  return scopesMap[schemeName] ?? [];
}

export function schemeHasOAuthScopes(
  scopesMap: Record<string, string[]>,
  schemeName: string,
): boolean {
  return scopesForSchemeName(scopesMap, schemeName).length > 0;
}

export function selectedOptionValues(event: Event): string[] {
  const select = event.target as HTMLSelectElement;
  return Array.from(select.selectedOptions).map((opt) => opt.value);
}

export function appendEmptySecurityScheme(form: OpenApiSecurityForm): OpenApiSecurityForm {
  const scheme = createEmptySecurityScheme();
  scheme.name = nextSecuritySchemeName(form.schemes);
  return {
    ...form,
    schemes: [...form.schemes, scheme],
  };
}

export function removeSecuritySchemeAt(
  form: OpenApiSecurityForm,
  index: number,
): OpenApiSecurityForm {
  const removed = form.schemes[index]?.name.trim();
  const schemes = form.schemes.filter((_, i) => i !== index);
  const globalRequirements = form.globalRequirements.filter((req) => req.scheme !== removed);
  const endpointOverrides = { ...form.endpointOverrides };
  for (const [key, lines] of Object.entries(endpointOverrides)) {
    if (!lines.length) continue;
    const remaining = lines.filter((line) => line.scheme !== removed);
    if (remaining.length) endpointOverrides[key] = remaining;
    else delete endpointOverrides[key];
  }
  return { ...form, schemes, globalRequirements, endpointOverrides };
}

export function updateSecuritySchemeAt(
  form: OpenApiSecurityForm,
  index: number,
  patch: Partial<SecuritySchemeForm>,
): OpenApiSecurityForm {
  const previous = form.schemes[index];
  const previousName = previous?.name.trim() ?? '';

  const schemes = form.schemes.map((scheme, i) =>
    i === index ? { ...scheme, ...patch } : scheme,
  );
  const nextName = (patch.name ?? previous?.name ?? '').trim();
  let globalRequirements = form.globalRequirements;
  let endpointOverrides = form.endpointOverrides;

  if (previousName && nextName && previousName !== nextName) {
    globalRequirements = form.globalRequirements.map((req) =>
      req.scheme === previousName ? { ...req, scheme: nextName } : req,
    );
    endpointOverrides = Object.fromEntries(
      Object.entries(form.endpointOverrides).map(([key, lines]) => [
        key,
        lines.map((line) =>
          line.scheme === previousName ? { ...line, scheme: nextName } : line,
        ),
      ]),
    );
  }

  const stopsUsingScopes =
    (previous?.type === 'oauth2' || previous?.type === 'openIdConnect') &&
    patch.type !== undefined &&
    patch.type !== 'oauth2' &&
    patch.type !== 'openIdConnect';
  if ((patch.oauthScopes !== undefined || stopsUsingScopes) && nextName) {
    const allowed = new Set(oauthScopesByScheme(schemes)[nextName] ?? []);
    globalRequirements = globalRequirements.map((req) =>
      req.scheme === nextName
        ? { ...req, scopes: req.scopes.filter((scope) => allowed.has(scope)) }
        : req,
    );
    endpointOverrides = Object.fromEntries(
      Object.entries(endpointOverrides).map(([key, lines]) => [
        key,
        lines.map((line) =>
          line.scheme === nextName
            ? { ...line, scopes: line.scopes.filter((scope) => allowed.has(scope)) }
            : line,
        ),
      ]),
    );
  }

  return { ...form, schemes, globalRequirements, endpointOverrides };
}

export function addGlobalSecurityRequirement(
  form: OpenApiSecurityForm,
  scheme: string,
): OpenApiSecurityForm {
  return {
    ...form,
    globalRequirements: [...form.globalRequirements, { scheme, scopes: [] }],
  };
}

export function removeGlobalSecurityRequirementAt(
  form: OpenApiSecurityForm,
  index: number,
): OpenApiSecurityForm {
  return {
    ...form,
    globalRequirements: form.globalRequirements.filter((_, i) => i !== index),
  };
}

export function updateGlobalSecurityRequirementAt(
  form: OpenApiSecurityForm,
  index: number,
  patch: Partial<GlobalSecurityRequirementForm>,
): OpenApiSecurityForm {
  return {
    ...form,
    globalRequirements: form.globalRequirements.map((req, i) => {
      if (i !== index) {
        return req;
      }
      const merged = { ...req, ...patch };
      if (patch.scheme !== undefined && patch.scheme !== req.scheme) {
        merged.scopes = [];
      }
      return merged;
    }),
  };
}

export function addEndpointSecurityLineAt(
  form: OpenApiSecurityForm,
  blockKey: string,
  scheme: string,
): OpenApiSecurityForm {
  const lines = [...(form.endpointOverrides[blockKey] ?? []), { scheme, scopes: [] }];
  return {
    ...form,
    endpointOverrides: { ...form.endpointOverrides, [blockKey]: lines },
  };
}

export function removeEndpointSecurityLineAt(
  form: OpenApiSecurityForm,
  blockKey: string,
  lineIndex: number,
): OpenApiSecurityForm {
  const lines = (form.endpointOverrides[blockKey] ?? []).filter((_, i) => i !== lineIndex);
  const endpointOverrides = { ...form.endpointOverrides };
  if (lines.length) endpointOverrides[blockKey] = lines;
  else delete endpointOverrides[blockKey];
  return { ...form, endpointOverrides };
}

export function updateEndpointSecurityLineAt(
  form: OpenApiSecurityForm,
  blockKey: string,
  lineIndex: number,
  patch: Partial<EndpointSecurityLineForm>,
): OpenApiSecurityForm {
  const lines = (form.endpointOverrides[blockKey] ?? []).map((line, i) => {
    if (i !== lineIndex) {
      return line;
    }
    const merged = { ...line, ...patch };
    if (patch.scheme !== undefined && patch.scheme !== line.scheme) {
      merged.scopes = [];
    }
    return merged;
  });
  return {
    ...form,
    endpointOverrides: { ...form.endpointOverrides, [blockKey]: lines },
  };
}
