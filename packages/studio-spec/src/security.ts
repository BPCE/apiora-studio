import { load } from 'js-yaml';

import { convertSecuritySchemesToSwagger2 } from './adapters/swagger2-security';
import { canonicalizeSpecDocument } from './spec-adapter';
import { buildOpenApiPathsFromRows, OPENAPI_HTTP_METHODS, type OpenApiPathRowForm } from './paths';

export const SECURITY_SCHEME_TYPES = [
  'http-bearer',
  'http-basic',
  'api-key',
  'oauth2',
  'openIdConnect',
] as const;

export type SecuritySchemeType = (typeof SECURITY_SCHEME_TYPES)[number];

export interface SecuritySchemeForm {
  name: string;
  type: SecuritySchemeType;
  apiKeyIn: 'header' | 'query' | 'cookie';
  apiKeyName: string;
  oauthFlows: 'clientCredentials' | 'password' | 'implicit' | 'authorizationCode';
  oauthTokenUrl: string;
  oauthAuthUrl: string;
  oauthScopes: string;
  openIdUrl: string;
}

export interface GlobalSecurityRequirementForm {
  scheme: string;
  scopes: string[];
  /** Entries in the same requirement object are ANDed. Separate objects are alternatives. */
  andGroup?: number;
  anonymous?: boolean;
}

export type EndpointSecurityLineForm = GlobalSecurityRequirementForm;

export interface OpenApiSecurityForm {
  schemes: SecuritySchemeForm[];
  globalRequirements: GlobalSecurityRequirementForm[];
  endpointOverrides: Record<string, EndpointSecurityLineForm[]>;
}

export function endpointSecurityKey(method: string, path: string): string {
  return `${method.trim().toUpperCase()} ${path.trim()}`;
}

export function createEmptySecurityScheme(): SecuritySchemeForm {
  return {
    name: '',
    type: 'http-bearer',
    apiKeyIn: 'header',
    apiKeyName: 'X-API-Key',
    oauthFlows: 'clientCredentials',
    oauthTokenUrl: 'https://auth.example.com/oauth/token',
    oauthAuthUrl: 'https://auth.example.com/oauth/authorize',
    oauthScopes: '',
    openIdUrl: 'https://issuer.example.com/.well-known/openid-configuration',
  };
}

export function createEmptySecurityForm(): OpenApiSecurityForm {
  return {
    schemes: [],
    globalRequirements: [],
    endpointOverrides: {},
  };
}

export function parseScopesText(text: string): string[] {
  return String(text || '')
    .split(',')
    .map((scope) => scope.trim())
    .filter(Boolean);
}

export function oauthScopesByScheme(schemes: SecuritySchemeForm[]): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const scheme of schemes) {
    if (scheme.type !== 'oauth2') {
      continue;
    }
    const name = scheme.name.trim();
    if (!name) {
      continue;
    }
    out[name] = parseScopesText(scheme.oauthScopes);
  }
  return out;
}

export function parseSecurityFromOpenApiYaml(content: string): OpenApiSecurityForm {
  const doc = parseYamlDocument(content);
  if (!doc) {
    return createEmptySecurityForm();
  }

  const canonical = canonicalizeSpecDocument(doc);
  const componentsRaw = canonical?.document['components'];
  const components =
    componentsRaw && typeof componentsRaw === 'object' && !Array.isArray(componentsRaw)
      ? (componentsRaw as Record<string, unknown>)
      : {};

  const schemesRaw = components['securitySchemes'];
  const schemes: SecuritySchemeForm[] = [];
  if (schemesRaw && typeof schemesRaw === 'object' && !Array.isArray(schemesRaw)) {
    for (const [name, schema] of Object.entries(schemesRaw as Record<string, unknown>)) {
      const parsed = parseSchemeForm(name, schema);
      if (parsed) {
        schemes.push(parsed);
      }
    }
  }

  const globalRequirements = parseRequirements(canonical?.document['security']);
  const endpointOverrides = parseEndpointOverridesFromPaths(canonical?.document['paths']);

  return { schemes, globalRequirements, endpointOverrides };
}

export function buildSecuritySchemesComponent(
  schemes: SecuritySchemeForm[],
  format: 'openapi' | 'swagger2' = 'openapi',
): Record<string, unknown> {
  const result: Record<string, unknown> = Object.create(null);

  for (const scheme of schemes) {
    const name = scheme.name.trim();
    if (!name) {
      continue;
    }

    if (scheme.type === 'http-bearer') {
      result[name] = { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' };
      continue;
    }

    if (scheme.type === 'http-basic') {
      result[name] = { type: 'http', scheme: 'basic' };
      continue;
    }

    if (scheme.type === 'api-key') {
      result[name] = {
        type: 'apiKey',
        in: scheme.apiKeyIn,
        name: scheme.apiKeyName.trim() || 'X-API-Key',
      };
      continue;
    }

    if (scheme.type === 'openIdConnect') {
      result[name] = {
        type: 'openIdConnect',
        openIdConnectUrl:
          scheme.openIdUrl.trim() || 'https://issuer.example.com/.well-known/openid-configuration',
      };
      continue;
    }

    if (scheme.type === 'oauth2') {
      const flow = scheme.oauthFlows;
      const tokenUrl = scheme.oauthTokenUrl.trim() || 'https://auth.example.com/oauth/token';
      const authorizationUrl =
        scheme.oauthAuthUrl.trim() || 'https://auth.example.com/oauth/authorize';
      const scopesArray = parseScopesText(scheme.oauthScopes);
      const scopes: Record<string, string> = {};
      for (const scope of scopesArray) {
        scopes[scope] = scope;
      }

      const flowConfig: Record<string, unknown> = { scopes };
      if (flow === 'authorizationCode' || flow === 'implicit') {
        flowConfig['authorizationUrl'] = authorizationUrl;
      }
      if (flow !== 'implicit') {
        flowConfig['tokenUrl'] = tokenUrl;
      }

      result[name] = {
        type: 'oauth2',
        flows: { [flow]: flowConfig },
      };
    }
  }

  return format === 'swagger2' ? convertSecuritySchemesToSwagger2(result) : result;
}

export function buildGlobalSecurityArray(
  requirements: GlobalSecurityRequirementForm[],
): Record<string, string[]>[] {
  const out: Record<string, string[]>[] = [];

  const groups = new Map<number, number>();
  for (const req of requirements) {
    if (req.anonymous) {
      out.push({});
      continue;
    }
    const scheme = req.scheme.trim();
    if (!scheme) continue;
    const group = req.andGroup === undefined ? undefined : groups.get(req.andGroup);
    if (group !== undefined) {
      if (Object.hasOwn(out[group] ?? {}, scheme))
        throw new Error('Duplicate scheme in a security requirement');
      out[group] = { ...out[group], [scheme]: [...req.scopes] };
    } else {
      const entry = { [scheme]: [...req.scopes] };
      out.push(entry);
      if (req.andGroup !== undefined) groups.set(req.andGroup, out.length - 1);
    }
  }

  return out;
}

export function applySecurityToPaths(
  paths: Record<string, unknown>,
  endpointOverrides: Record<string, EndpointSecurityLineForm[]>,
  mode: 'overlay' | 'replace' = 'overlay',
): Record<string, unknown> {
  const result = { ...paths };

  for (const [path, pathItem] of Object.entries(result)) {
    if (!pathItem || typeof pathItem !== 'object' || Array.isArray(pathItem)) {
      continue;
    }

    const item: Record<string, unknown> = { ...pathItem };
    for (const method of OPENAPI_HTTP_METHODS) {
      const methodKey = method.toLowerCase();
      const operation = (pathItem as Record<string, unknown>)[methodKey];
      if (!operation || typeof operation !== 'object' || Array.isArray(operation)) continue;
      const lines = endpointOverrides[endpointSecurityKey(method, path)];
      if (lines !== undefined) {
        item[methodKey] = { ...operation, security: buildGlobalSecurityArray(lines) };
      } else if (mode === 'replace' && 'security' in operation) {
        const inherited = { ...operation };
        Reflect.deleteProperty(inherited, 'security');
        item[methodKey] = inherited;
      }
    }
    result[path] = item;
  }

  return result;
}

export function mergePathsWithSecurity(
  rows: OpenApiPathRowForm[],
  endpointOverrides: Record<string, EndpointSecurityLineForm[]>,
): Record<string, unknown> {
  const paths = buildOpenApiPathsFromRows(rows);
  return applySecurityToPaths(paths, endpointOverrides);
}

function parseSchemeForm(name: string, schema: unknown): SecuritySchemeForm | null {
  if (!schema || typeof schema !== 'object' || Array.isArray(schema)) {
    return null;
  }

  const record = schema as Record<string, unknown>;
  const base = createEmptySecurityScheme();
  base.name = name;

  const type = readString(record['type']);

  if (type === 'http') {
    const scheme = readString(record['scheme']);
    if (scheme === 'basic') {
      base.type = 'http-basic';
      return base;
    }
    base.type = 'http-bearer';
    return base;
  }

  if (type === 'apiKey') {
    base.type = 'api-key';
    const apiKeyIn = readString(record['in']);
    if (apiKeyIn === 'query' || apiKeyIn === 'cookie') {
      base.apiKeyIn = apiKeyIn;
    }
    base.apiKeyName = readString(record['name']) || 'X-API-Key';
    return base;
  }

  if (type === 'openIdConnect') {
    base.type = 'openIdConnect';
    base.openIdUrl = readString(record['openIdConnectUrl']) || base.openIdUrl;
    return base;
  }

  if (type === 'oauth2') {
    base.type = 'oauth2';
    const flowsRaw = record['flows'];
    if (flowsRaw && typeof flowsRaw === 'object' && !Array.isArray(flowsRaw)) {
      const flows = flowsRaw as Record<string, unknown>;
      const flowName = (
        ['clientCredentials', 'password', 'implicit', 'authorizationCode'] as const
      ).find((key) => flows[key]);

      if (flowName) {
        base.oauthFlows = flowName;
        const flowConfig = flows[flowName];
        if (flowConfig && typeof flowConfig === 'object' && !Array.isArray(flowConfig)) {
          const cfg = flowConfig as Record<string, unknown>;
          base.oauthTokenUrl = readString(cfg['tokenUrl']) || base.oauthTokenUrl;
          base.oauthAuthUrl = readString(cfg['authorizationUrl']) || base.oauthAuthUrl;
          const scopesRaw = cfg['scopes'];
          if (scopesRaw && typeof scopesRaw === 'object' && !Array.isArray(scopesRaw)) {
            base.oauthScopes = Object.keys(scopesRaw as Record<string, unknown>).join(', ');
          }
        }
      }
    }
    return base;
  }

  return null;
}

function parseRequirements(value: unknown): GlobalSecurityRequirementForm[] {
  const lines: GlobalSecurityRequirementForm[] = [];
  if (!Array.isArray(value)) return lines;
  value.forEach((entry, index) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return;
    const pairs = Object.entries(entry);
    if (!pairs.length) lines.push({ scheme: '', scopes: [], anonymous: true });
    for (const [scheme, scopes] of pairs) {
      lines.push({
        scheme,
        scopes: Array.isArray(scopes) ? scopes.map(String) : [],
        ...(pairs.length > 1 ? { andGroup: index } : {}),
      });
    }
  });
  return lines;
}

function parseEndpointOverridesFromPaths(
  pathsRaw: unknown,
): Record<string, EndpointSecurityLineForm[]> {
  const overrides: Record<string, EndpointSecurityLineForm[]> = {};
  if (!pathsRaw || typeof pathsRaw !== 'object' || Array.isArray(pathsRaw)) return overrides;
  for (const [path, pathItem] of Object.entries(pathsRaw)) {
    if (!pathItem || typeof pathItem !== 'object' || Array.isArray(pathItem)) continue;
    const item = pathItem as Record<string, unknown>;
    for (const method of OPENAPI_HTTP_METHODS) {
      const operation = item[method.toLowerCase()];
      if (!operation || typeof operation !== 'object' || Array.isArray(operation)) continue;
      const security = (operation as Record<string, unknown>)['security'];
      if (Array.isArray(security)) {
        overrides[endpointSecurityKey(method, path)] = parseRequirements(security);
      }
    }
  }
  return overrides;
}

function parseYamlDocument(content: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = load(content);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

function readString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}
