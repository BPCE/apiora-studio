import { load } from "js-yaml";

import { canonicalizeSpecDocument } from "./spec-adapter";
import {
  buildOpenApiPathsFromRows,
  OPENAPI_HTTP_METHODS,
  type OpenApiPathRowForm,
} from "./paths";

export const SECURITY_SCHEME_TYPES = [
  "http-bearer",
  "http-basic",
  "api-key",
  "oauth2",
  "openIdConnect",
] as const;

export type SecuritySchemeType = (typeof SECURITY_SCHEME_TYPES)[number];

export interface SecuritySchemeForm {
  name: string;
  type: SecuritySchemeType;
  apiKeyIn: "header" | "query" | "cookie";
  apiKeyName: string;
  oauthFlows:
    | "clientCredentials"
    | "password"
    | "implicit"
    | "authorizationCode";
  oauthTokenUrl: string;
  oauthAuthUrl: string;
  oauthScopes: string;
  openIdUrl: string;
}

export interface GlobalSecurityRequirementForm {
  scheme: string;
  scopes: string[];
}

export interface EndpointSecurityLineForm {
  scheme: string;
  scopes: string[];
}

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
    name: "",
    type: "http-bearer",
    apiKeyIn: "header",
    apiKeyName: "X-API-Key",
    oauthFlows: "clientCredentials",
    oauthTokenUrl: "https://auth.example.com/oauth/token",
    oauthAuthUrl: "https://auth.example.com/oauth/authorize",
    oauthScopes: "",
    openIdUrl: "https://issuer.example.com/.well-known/openid-configuration",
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
  return String(text || "")
    .split(",")
    .map((scope) => scope.trim())
    .filter(Boolean);
}

export function oauthScopesByScheme(
  schemes: SecuritySchemeForm[],
): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const scheme of schemes) {
    if (scheme.type !== "oauth2") {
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

export function parseSecurityFromOpenApiYaml(
  content: string,
): OpenApiSecurityForm {
  const doc = parseYamlDocument(content);
  if (!doc) {
    return createEmptySecurityForm();
  }

  const canonical = canonicalizeSpecDocument(doc);
  const componentsRaw = canonical?.document["components"];
  const components =
    componentsRaw &&
    typeof componentsRaw === "object" &&
    !Array.isArray(componentsRaw)
      ? (componentsRaw as Record<string, unknown>)
      : {};

  const schemesRaw = components["securitySchemes"];
  const schemes: SecuritySchemeForm[] = [];
  if (
    schemesRaw &&
    typeof schemesRaw === "object" &&
    !Array.isArray(schemesRaw)
  ) {
    for (const [name, schema] of Object.entries(
      schemesRaw as Record<string, unknown>,
    )) {
      const parsed = parseSchemeForm(name, schema);
      if (parsed) {
        schemes.push(parsed);
      }
    }
  }

  const globalRequirements: GlobalSecurityRequirementForm[] = [];
  const securityRaw = canonical?.document["security"];
  if (Array.isArray(securityRaw)) {
    for (const entry of securityRaw) {
      const req = parseSecurityRequirementEntry(entry);
      if (req) {
        globalRequirements.push(req);
      }
    }
  }

  const endpointOverrides = parseEndpointOverridesFromPaths(
    canonical?.document["paths"],
    globalRequirements,
  );

  return { schemes, globalRequirements, endpointOverrides };
}

export function buildSecuritySchemesComponent(
  schemes: SecuritySchemeForm[],
): Record<string, unknown> {
  const result: Record<string, unknown> = {};

  for (const scheme of schemes) {
    const name = scheme.name.trim();
    if (!name) {
      continue;
    }

    if (scheme.type === "http-bearer") {
      result[name] = { type: "http", scheme: "bearer", bearerFormat: "JWT" };
      continue;
    }

    if (scheme.type === "http-basic") {
      result[name] = { type: "http", scheme: "basic" };
      continue;
    }

    if (scheme.type === "api-key") {
      result[name] = {
        type: "apiKey",
        in: scheme.apiKeyIn,
        name: scheme.apiKeyName.trim() || "X-API-Key",
      };
      continue;
    }

    if (scheme.type === "openIdConnect") {
      result[name] = {
        type: "openIdConnect",
        openIdConnectUrl:
          scheme.openIdUrl.trim() ||
          "https://issuer.example.com/.well-known/openid-configuration",
      };
      continue;
    }

    if (scheme.type === "oauth2") {
      const flow = scheme.oauthFlows;
      const tokenUrl =
        scheme.oauthTokenUrl.trim() || "https://auth.example.com/oauth/token";
      const authorizationUrl =
        scheme.oauthAuthUrl.trim() ||
        "https://auth.example.com/oauth/authorize";
      const scopesArray = parseScopesText(scheme.oauthScopes);
      const scopes: Record<string, string> = {};
      for (const scope of scopesArray) {
        scopes[scope] = scope;
      }

      const flowConfig: Record<string, unknown> = { scopes };
      if (flow === "authorizationCode" || flow === "implicit") {
        flowConfig["authorizationUrl"] = authorizationUrl;
      }
      if (flow !== "implicit") {
        flowConfig["tokenUrl"] = tokenUrl;
      }

      result[name] = {
        type: "oauth2",
        flows: { [flow]: flowConfig },
      };
    }
  }

  return result;
}

export function buildGlobalSecurityArray(
  requirements: GlobalSecurityRequirementForm[],
): Record<string, string[]>[] {
  const out: Record<string, string[]>[] = [];

  for (const req of requirements) {
    const scheme = req.scheme.trim();
    if (!scheme) {
      continue;
    }
    out.push({ [scheme]: [...req.scopes] });
  }

  return out;
}

export function applySecurityToPaths(
  paths: Record<string, unknown>,
  endpointOverrides: Record<string, EndpointSecurityLineForm[]>,
): Record<string, unknown> {
  const result = { ...paths };

  for (const [path, pathItem] of Object.entries(result)) {
    if (!pathItem || typeof pathItem !== "object" || Array.isArray(pathItem)) {
      continue;
    }

    const item = pathItem as Record<string, unknown>;
    for (const method of OPENAPI_HTTP_METHODS) {
      const methodKey = method.toLowerCase();
      const operation = item[methodKey];
      if (
        !operation ||
        typeof operation !== "object" ||
        Array.isArray(operation)
      ) {
        continue;
      }

      const key = endpointSecurityKey(method, path);
      const lines = endpointOverrides[key];
      if (!lines?.length) {
        continue;
      }

      const security = lines
        .filter((line) => line.scheme.trim())
        .map((line) => ({
          [line.scheme.trim()]: [...line.scopes],
        }));

      if (security.length > 0) {
        (operation as Record<string, unknown>)["security"] = security;
      }
    }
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

function parseSchemeForm(
  name: string,
  schema: unknown,
): SecuritySchemeForm | null {
  if (!schema || typeof schema !== "object" || Array.isArray(schema)) {
    return null;
  }

  const record = schema as Record<string, unknown>;
  const base = createEmptySecurityScheme();
  base.name = name;

  const type = readString(record["type"]);

  if (type === "http") {
    const scheme = readString(record["scheme"]);
    if (scheme === "basic") {
      base.type = "http-basic";
      return base;
    }
    base.type = "http-bearer";
    return base;
  }

  if (type === "apiKey") {
    base.type = "api-key";
    const apiKeyIn = readString(record["in"]);
    if (apiKeyIn === "query" || apiKeyIn === "cookie") {
      base.apiKeyIn = apiKeyIn;
    }
    base.apiKeyName = readString(record["name"]) || "X-API-Key";
    return base;
  }

  if (type === "openIdConnect") {
    base.type = "openIdConnect";
    base.openIdUrl = readString(record["openIdConnectUrl"]) || base.openIdUrl;
    return base;
  }

  if (type === "oauth2") {
    base.type = "oauth2";
    const flowsRaw = record["flows"];
    if (flowsRaw && typeof flowsRaw === "object" && !Array.isArray(flowsRaw)) {
      const flows = flowsRaw as Record<string, unknown>;
      const flowName = (
        [
          "clientCredentials",
          "password",
          "implicit",
          "authorizationCode",
        ] as const
      ).find((key) => flows[key]);

      if (flowName) {
        base.oauthFlows = flowName;
        const flowConfig = flows[flowName];
        if (
          flowConfig &&
          typeof flowConfig === "object" &&
          !Array.isArray(flowConfig)
        ) {
          const cfg = flowConfig as Record<string, unknown>;
          base.oauthTokenUrl =
            readString(cfg["tokenUrl"]) || base.oauthTokenUrl;
          base.oauthAuthUrl =
            readString(cfg["authorizationUrl"]) || base.oauthAuthUrl;
          const scopesRaw = cfg["scopes"];
          if (
            scopesRaw &&
            typeof scopesRaw === "object" &&
            !Array.isArray(scopesRaw)
          ) {
            base.oauthScopes = Object.keys(
              scopesRaw as Record<string, unknown>,
            ).join(", ");
          }
        }
      }
    }
    return base;
  }

  return null;
}

function parseSecurityRequirementEntry(
  entry: unknown,
): GlobalSecurityRequirementForm | null {
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
    return null;
  }

  const keys = Object.keys(entry as Record<string, unknown>);
  if (keys.length !== 1) {
    return null;
  }

  const scheme = keys[0];
  if (!scheme) {
    return null;
  }
  const scopesRaw = (entry as Record<string, unknown>)[scheme];
  const scopes = Array.isArray(scopesRaw)
    ? scopesRaw.map((value) => String(value))
    : [];

  return { scheme, scopes };
}

function parseEndpointOverridesFromPaths(
  pathsRaw: unknown,
  globalRequirements: GlobalSecurityRequirementForm[],
): Record<string, EndpointSecurityLineForm[]> {
  const overrides: Record<string, EndpointSecurityLineForm[]> = {};

  if (!pathsRaw || typeof pathsRaw !== "object" || Array.isArray(pathsRaw)) {
    return overrides;
  }

  const globalSerialized = JSON.stringify(
    globalRequirements.map((req) => ({
      scheme: req.scheme,
      scopes: req.scopes,
    })),
  );

  for (const [path, pathItem] of Object.entries(
    pathsRaw as Record<string, unknown>,
  )) {
    if (!pathItem || typeof pathItem !== "object" || Array.isArray(pathItem)) {
      continue;
    }

    const item = pathItem as Record<string, unknown>;
    for (const method of OPENAPI_HTTP_METHODS) {
      const operation = item[method.toLowerCase()];
      if (
        !operation ||
        typeof operation !== "object" ||
        Array.isArray(operation)
      ) {
        continue;
      }

      const op = operation as Record<string, unknown>;
      const securityRaw = op["security"];
      if (!Array.isArray(securityRaw) || securityRaw.length === 0) {
        continue;
      }

      const lines: EndpointSecurityLineForm[] = [];
      for (const entry of securityRaw) {
        const req = parseSecurityRequirementEntry(entry);
        if (req) {
          lines.push({ scheme: req.scheme, scopes: req.scopes });
        }
      }

      if (lines.length === 0) {
        continue;
      }

      const serialized = JSON.stringify(lines);
      if (serialized === globalSerialized) {
        continue;
      }

      overrides[endpointSecurityKey(method, path)] = lines;
    }
  }

  return overrides;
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
  return typeof value === "string" ? value.trim() : "";
}
