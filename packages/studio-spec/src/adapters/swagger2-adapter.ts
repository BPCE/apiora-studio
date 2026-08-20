import {
  SWAGGER_2_IDENTITY,
  type SpecIdentity,
} from "@apiora/oas-parser";

import type { CanonicalizeResult } from "./oas3-adapter";
import { rewriteRefsToCanonical, rewriteRefsToSwagger2 } from "../spec-refs";
import {
  cloneSpecValue,
  isSpecRecord,
  readSpecString,
  readSpecStringArray,
} from "../spec-record";

const HTTP_OPERATIONS = [
  "get",
  "put",
  "post",
  "delete",
  "options",
  "head",
  "patch",
] as const;

const SWAGGER2_MANAGED_ROOT_KEYS = new Set([
  "swagger",
  "openapi",
  "info",
  "host",
  "basePath",
  "schemes",
  "paths",
  "definitions",
  "parameters",
  "responses",
  "securityDefinitions",
  "security",
  "tags",
]);

const PARAM_SCHEMA_KEYS = [
  "type",
  "format",
  "items",
  "default",
  "enum",
  "minimum",
  "maximum",
  "exclusiveMinimum",
  "exclusiveMaximum",
  "maxLength",
  "minLength",
  "pattern",
  "maxItems",
  "minItems",
  "uniqueItems",
  "multipleOf",
] as const;

const OAUTH_FLOW_TO_OAS3: Record<string, string> = {
  accessCode: "authorizationCode",
  application: "clientCredentials",
  implicit: "implicit",
  password: "password",
};

const OAUTH_FLOW_TO_SWAGGER2: Record<string, string> = {
  authorizationCode: "accessCode",
  clientCredentials: "application",
  implicit: "implicit",
  password: "password",
};

function collectPassthrough(doc: Record<string, unknown>): Record<string, unknown> {
  const passthrough: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(doc)) {
    if (SWAGGER2_MANAGED_ROOT_KEYS.has(key)) {
      continue;
    }
    if (key.startsWith("x-apiora-")) {
      continue;
    }
    passthrough[key] = cloneSpecValue(value);
  }
  return passthrough;
}

function convertNullableToOas3(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((entry) => convertNullableToOas3(entry));
  }
  if (!isSpecRecord(value)) {
    return value;
  }

  const next: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    next[key] = convertNullableToOas3(entry);
  }
  if (next["x-nullable"] === true) {
    next["nullable"] = true;
    delete next["x-nullable"];
  }
  return next;
}

function convertNullableToSwagger2(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((entry) => convertNullableToSwagger2(entry));
  }
  if (!isSpecRecord(value)) {
    return value;
  }

  const next: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    next[key] = convertNullableToSwagger2(entry);
  }
  if (next["nullable"] === true) {
    next["x-nullable"] = true;
    delete next["nullable"];
  }
  return next;
}

function firstMediaType(types: string[] | undefined, fallback: string): string {
  return types?.[0] || fallback;
}

function convertParameterToOas3(param: Record<string, unknown>): Record<string, unknown> {
  const next = cloneSpecValue(param);
  if (typeof next["$ref"] === "string") {
    return next;
  }

  if (isSpecRecord(next["schema"])) {
    return next;
  }

  const schema: Record<string, unknown> = {};
  for (const key of PARAM_SCHEMA_KEYS) {
    if (key in next) {
      schema[key] = next[key];
      delete next[key];
    }
  }

  if (schema["type"] === "file") {
    schema["type"] = "string";
    schema["format"] = "binary";
  }

  if (Object.keys(schema).length > 0) {
    next["schema"] = schema;
  }

  return next;
}

function convertParameterToSwagger2(param: Record<string, unknown>): Record<string, unknown> {
  const next = cloneSpecValue(param);
  if (typeof next["$ref"] === "string") {
    return next;
  }

  const schema = isSpecRecord(next["schema"]) ? next["schema"] : null;
  if (!schema) {
    return next;
  }

  delete next["schema"];
  if (schema["format"] === "binary" && (schema["type"] === "string" || !schema["type"])) {
    next["type"] = "file";
  } else {
    for (const key of PARAM_SCHEMA_KEYS) {
      if (key in schema) {
        next[key] = schema[key];
      }
    }
  }

  return next;
}

function convertHeadersToOas3(headers: unknown): unknown {
  if (!isSpecRecord(headers)) {
    return headers;
  }
  const next: Record<string, unknown> = {};
  for (const [name, header] of Object.entries(headers)) {
    if (!isSpecRecord(header)) {
      next[name] = header;
      continue;
    }
    next[name] = convertParameterToOas3(header);
  }
  return next;
}

function convertHeadersToSwagger2(headers: unknown): unknown {
  if (!isSpecRecord(headers)) {
    return headers;
  }
  const next: Record<string, unknown> = {};
  for (const [name, header] of Object.entries(headers)) {
    if (!isSpecRecord(header)) {
      next[name] = header;
      continue;
    }
    next[name] = convertParameterToSwagger2(header);
  }
  return next;
}

function pickContentSchema(
  content: unknown,
): { mediaType: string; schema: unknown } | null {
  if (!isSpecRecord(content)) {
    return null;
  }
  const preferred = ["application/json", "application/vnd.api+json"];
  for (const type of preferred) {
    const media = content[type];
    if (isSpecRecord(media) && "schema" in media) {
      return { mediaType: type, schema: media["schema"] };
    }
  }
  for (const [type, media] of Object.entries(content)) {
    if (isSpecRecord(media) && "schema" in media) {
      return { mediaType: type, schema: media["schema"] };
    }
  }
  return null;
}

function convertResponsesToOas3(
  responses: unknown,
  mediaType: string,
): Record<string, unknown> {
  if (!isSpecRecord(responses)) {
    return {};
  }

  const next: Record<string, unknown> = {};
  for (const [code, response] of Object.entries(responses)) {
    if (!isSpecRecord(response)) {
      next[code] = response;
      continue;
    }

    const converted = cloneSpecValue(response);
    if (converted["headers"]) {
      converted["headers"] = convertHeadersToOas3(converted["headers"]);
    }
    if ("schema" in converted && !isSpecRecord(converted["content"])) {
      converted["content"] = {
        [mediaType]: { schema: converted["schema"] },
      };
      delete converted["schema"];
    }
    next[code] = converted;
  }
  return next;
}

function convertResponsesToSwagger2(responses: unknown): Record<string, unknown> {
  if (!isSpecRecord(responses)) {
    return {};
  }

  const next: Record<string, unknown> = {};
  for (const [code, response] of Object.entries(responses)) {
    if (!isSpecRecord(response)) {
      next[code] = response;
      continue;
    }

    const converted = cloneSpecValue(response);
    if (converted["headers"]) {
      converted["headers"] = convertHeadersToSwagger2(converted["headers"]);
    }
    const picked = pickContentSchema(converted["content"]);
    if (picked) {
      converted["schema"] = picked.schema;
      delete converted["content"];
    }
    next[code] = converted;
  }
  return next;
}

function convertFormDataParamToSchema(param: Record<string, unknown>): Record<string, unknown> {
  const schema: Record<string, unknown> = {};
  for (const key of PARAM_SCHEMA_KEYS) {
    if (key in param) {
      schema[key] = cloneSpecValue(param[key]);
    }
  }
  if (param["type"] === "file") {
    schema["type"] = "string";
    schema["format"] = "binary";
  }
  if (typeof param["description"] === "string" && param["description"]) {
    schema["description"] = param["description"];
  }
  return Object.keys(schema).length > 0 ? schema : { type: "string" };
}

function convertOperationToOas3(
  operation: Record<string, unknown>,
  globals: { consumes?: string[]; produces?: string[] },
): Record<string, unknown> {
  const op = cloneSpecValue(operation);
  const consumes = readSpecStringArray(op["consumes"]) ?? globals.consumes;
  const produces = readSpecStringArray(op["produces"]) ?? globals.produces;
  const mediaIn = firstMediaType(consumes, "application/json");
  const mediaOut = firstMediaType(produces, "application/json");

  const parametersRaw = Array.isArray(op["parameters"]) ? op["parameters"] : [];
  const kept: Record<string, unknown>[] = [];
  const formProperties: Record<string, unknown> = {};
  const formRequired: string[] = [];
  let bodyParam: Record<string, unknown> | null = null;
  let formMedia = mediaIn;

  for (const entry of parametersRaw) {
    if (!isSpecRecord(entry)) {
      continue;
    }
    if (typeof entry["$ref"] === "string") {
      kept.push(cloneSpecValue(entry));
      continue;
    }

    const location = readSpecString(entry["in"]);
    if (location === "body") {
      bodyParam = cloneSpecValue(entry);
      continue;
    }
    if (location === "formData") {
      const name = readSpecString(entry["name"]);
      if (!name) {
        continue;
      }
      formProperties[name] = convertFormDataParamToSchema(entry);
      if (entry["required"] === true) {
        formRequired.push(name);
      }
      if (entry["type"] === "file") {
        formMedia = "multipart/form-data";
      } else if (!consumes?.length) {
        formMedia = "application/x-www-form-urlencoded";
      }
      continue;
    }

    kept.push(convertParameterToOas3(entry));
  }

  if (kept.length > 0) {
    op["parameters"] = kept;
  } else {
    delete op["parameters"];
  }

  if (bodyParam) {
    const requestBody: Record<string, unknown> = {
      content: {
        [mediaIn]: {
          schema: bodyParam["schema"] ?? {},
        },
      },
    };
    if (bodyParam["required"] === true) {
      requestBody["required"] = true;
    }
    const description = readSpecString(bodyParam["description"]);
    if (description) {
      requestBody["description"] = description;
    }
    op["requestBody"] = requestBody;
  } else if (Object.keys(formProperties).length > 0) {
    const schema: Record<string, unknown> = {
      type: "object",
      properties: formProperties,
    };
    if (formRequired.length > 0) {
      schema["required"] = formRequired;
    }
    op["requestBody"] = {
      required: formRequired.length > 0,
      content: {
        [formMedia]: { schema },
      },
    };
  }

  if (isSpecRecord(op["responses"])) {
    op["responses"] = convertResponsesToOas3(op["responses"], mediaOut);
  }

  delete op["consumes"];
  delete op["produces"];
  return op;
}

function isFormMediaType(mediaType: string): boolean {
  return (
    mediaType.includes("multipart/form-data") ||
    mediaType.includes("application/x-www-form-urlencoded")
  );
}

function convertOperationToSwagger2(operation: Record<string, unknown>): Record<string, unknown> {
  const op = cloneSpecValue(operation);
  const parameters: Record<string, unknown>[] = Array.isArray(op["parameters"])
    ? op["parameters"].filter((entry): entry is Record<string, unknown> => isSpecRecord(entry))
        .map((entry) => convertParameterToSwagger2(entry))
    : [];

  const requestBody = isSpecRecord(op["requestBody"]) ? op["requestBody"] : null;
  if (requestBody) {
    const picked = pickContentSchema(requestBody["content"]);
    if (picked && isFormMediaType(picked.mediaType) && isSpecRecord(picked.schema)) {
      const properties = isSpecRecord(picked.schema["properties"])
        ? picked.schema["properties"]
        : {};
      const required = Array.isArray(picked.schema["required"])
        ? picked.schema["required"].map((name) => String(name))
        : [];
      for (const [name, schema] of Object.entries(properties)) {
        const param: Record<string, unknown> = {
          name,
          in: "formData",
          required: required.includes(name),
        };
        if (isSpecRecord(schema)) {
          if (schema["format"] === "binary") {
            param["type"] = "file";
          } else {
            for (const key of PARAM_SCHEMA_KEYS) {
              if (key in schema) {
                param[key] = schema[key];
              }
            }
          }
          if (typeof schema["description"] === "string") {
            param["description"] = schema["description"];
          }
        }
        parameters.push(param);
      }
      if (picked.mediaType.includes("multipart")) {
        op["consumes"] = ["multipart/form-data"];
      } else {
        op["consumes"] = ["application/x-www-form-urlencoded"];
      }
    } else if (picked) {
      const body: Record<string, unknown> = {
        name: "body",
        in: "body",
        schema: picked.schema ?? {},
      };
      if (requestBody["required"] === true) {
        body["required"] = true;
      }
      const description = readSpecString(requestBody["description"]);
      if (description) {
        body["description"] = description;
      }
      parameters.push(body);
    }
    delete op["requestBody"];
  }

  if (parameters.length > 0) {
    op["parameters"] = parameters;
  } else {
    delete op["parameters"];
  }

  if (isSpecRecord(op["responses"])) {
    op["responses"] = convertResponsesToSwagger2(op["responses"]);
  }

  return op;
}

function convertPathItemToOas3(
  pathItem: Record<string, unknown>,
  globals: { consumes?: string[]; produces?: string[] },
): Record<string, unknown> {
  const next = cloneSpecValue(pathItem);
  if (Array.isArray(next["parameters"])) {
    next["parameters"] = next["parameters"]
      .filter((entry): entry is Record<string, unknown> => isSpecRecord(entry))
      .map((entry) =>
        readSpecString(entry["in"]) === "body" || readSpecString(entry["in"]) === "formData"
          ? entry
          : convertParameterToOas3(entry),
      );
  }

  for (const method of HTTP_OPERATIONS) {
    if (!isSpecRecord(next[method])) {
      continue;
    }
    next[method] = convertOperationToOas3(next[method], globals);
  }

  return next;
}

function convertPathItemToSwagger2(pathItem: Record<string, unknown>): Record<string, unknown> {
  const next = cloneSpecValue(pathItem);
  if (Array.isArray(next["parameters"])) {
    next["parameters"] = next["parameters"]
      .filter((entry): entry is Record<string, unknown> => isSpecRecord(entry))
      .map((entry) => convertParameterToSwagger2(entry));
  }

  for (const method of HTTP_OPERATIONS) {
    if (!isSpecRecord(next[method])) {
      continue;
    }
    next[method] = convertOperationToSwagger2(next[method]);
  }

  return next;
}

function convertSecurityDefinitionsToOas3(
  definitions: unknown,
): Record<string, unknown> {
  if (!isSpecRecord(definitions)) {
    return {};
  }

  const schemes: Record<string, unknown> = {};
  for (const [name, raw] of Object.entries(definitions)) {
    if (!isSpecRecord(raw)) {
      continue;
    }
    const type = readSpecString(raw["type"]);
    if (type === "basic") {
      schemes[name] = { type: "http", scheme: "basic" };
      continue;
    }
    if (type === "apiKey") {
      schemes[name] = cloneSpecValue(raw);
      continue;
    }
    if (type === "oauth2") {
      const swaggerFlow = readSpecString(raw["flow"]);
      const oasFlow = OAUTH_FLOW_TO_OAS3[swaggerFlow] ?? "clientCredentials";
      const flowConfig: Record<string, unknown> = {
        scopes: isSpecRecord(raw["scopes"]) ? cloneSpecValue(raw["scopes"]) : {},
      };
      if (raw["authorizationUrl"]) {
        flowConfig["authorizationUrl"] = raw["authorizationUrl"];
      }
      if (raw["tokenUrl"]) {
        flowConfig["tokenUrl"] = raw["tokenUrl"];
      }
      schemes[name] = {
        type: "oauth2",
        flows: { [oasFlow]: flowConfig },
      };
      continue;
    }
    schemes[name] = cloneSpecValue(raw);
  }
  return schemes;
}

function convertSecuritySchemesToSwagger2(
  schemes: unknown,
): Record<string, unknown> {
  if (!isSpecRecord(schemes)) {
    return {};
  }

  const definitions: Record<string, unknown> = {};
  for (const [name, raw] of Object.entries(schemes)) {
    if (!isSpecRecord(raw)) {
      continue;
    }
    const type = readSpecString(raw["type"]);
    if (type === "http") {
      const scheme = readSpecString(raw["scheme"]);
      if (scheme === "basic") {
        definitions[name] = { type: "basic" };
      } else {
        definitions[name] = {
          type: "apiKey",
          in: "header",
          name: "Authorization",
        };
      }
      continue;
    }
    if (type === "apiKey") {
      definitions[name] = {
        type: "apiKey",
        in: raw["in"] ?? "header",
        name: raw["name"] ?? "X-API-Key",
      };
      continue;
    }
    if (type === "oauth2" && isSpecRecord(raw["flows"])) {
      const flows = raw["flows"];
      const flowName = Object.keys(OAUTH_FLOW_TO_SWAGGER2).find((key) => flows[key]);
      if (!flowName || !isSpecRecord(flows[flowName])) {
        continue;
      }
      const cfg = flows[flowName];
      const swaggerFlow = OAUTH_FLOW_TO_SWAGGER2[flowName];
      const def: Record<string, unknown> = {
        type: "oauth2",
        flow: swaggerFlow,
        scopes: isSpecRecord(cfg["scopes"]) ? cfg["scopes"] : {},
      };
      if (cfg["authorizationUrl"]) {
        def["authorizationUrl"] = cfg["authorizationUrl"];
      }
      if (cfg["tokenUrl"]) {
        def["tokenUrl"] = cfg["tokenUrl"];
      }
      definitions[name] = def;
      continue;
    }
    if (type === "openIdConnect") {
      continue;
    }
    definitions[name] = cloneSpecValue(raw);
  }
  return definitions;
}

export function serversFromSwagger2(doc: Record<string, unknown>): Array<{
  url: string;
  description?: string;
}> {
  const host = readSpecString(doc["host"]);
  const basePath = readSpecString(doc["basePath"]);
  const schemes = readSpecStringArray(doc["schemes"]) ?? (host ? ["https"] : []);

  if (!host && !basePath) {
    return [];
  }

  if (!host) {
    return [{ url: basePath.startsWith("/") ? basePath : `/${basePath}` }];
  }

  const prefixes = schemes.length > 0 ? schemes : ["https"];
  return prefixes.map((scheme) => ({
    url: `${scheme}://${host}${basePath}`,
  }));
}

export function swagger2ToServersForm(doc: Record<string, unknown>): Array<{
  url: string;
  description: string;
}> {
  return serversFromSwagger2(doc).map((server) => ({
    url: server.url,
    description: "",
  }));
}

function parseServerUrl(url: string): {
  scheme: string;
  host: string;
  basePath: string;
} | null {
  const trimmed = url.trim();
  if (!trimmed) {
    return null;
  }

  if (trimmed.startsWith("/")) {
    return { scheme: "", host: "", basePath: trimmed.replace(/\/$/, "") };
  }

  const withScheme = trimmed.match(
    /^([a-zA-Z][a-zA-Z0-9+.-]*):\/\/([^/?#]+)(.*)$/,
  );
  if (withScheme) {
    const pathname = (withScheme[3] ?? "").split(/[?#]/)[0] ?? "";
    return {
      scheme: withScheme[1] ?? "",
      host: withScheme[2] ?? "",
      basePath: pathname === "/" ? "" : pathname.replace(/\/$/, ""),
    };
  }

  const slash = trimmed.indexOf("/");
  if (slash === -1) {
    return { scheme: "", host: trimmed, basePath: "" };
  }

  return {
    scheme: "",
    host: trimmed.slice(0, slash),
    basePath: trimmed.slice(slash).replace(/\/$/, ""),
  };
}

function serversToSwagger2(servers: unknown): {
  host?: string;
  basePath?: string;
  schemes?: string[];
} {
  if (!Array.isArray(servers) || servers.length === 0) {
    return {};
  }

  const parsed = servers
    .map((entry) => (isSpecRecord(entry) ? parseServerUrl(readSpecString(entry["url"])) : null))
    .filter((entry): entry is { scheme: string; host: string; basePath: string } => entry !== null);

  const first = parsed[0];
  if (!first) {
    return {};
  }

  const sameOrigin = parsed.filter(
    (entry) => entry.host === first.host && entry.basePath === first.basePath,
  );
  const schemes = [
    ...new Set(sameOrigin.map((entry) => entry.scheme).filter(Boolean)),
  ];

  const result: { host?: string; basePath?: string; schemes?: string[] } = {};
  if (first.host) {
    result.host = first.host;
  }
  if (first.basePath) {
    result.basePath = first.basePath;
  }
  if (schemes.length > 0) {
    result.schemes = schemes;
  }
  return result;
}

function convertRootParametersToOas3(parameters: unknown): Record<string, unknown> {
  if (!isSpecRecord(parameters)) {
    return {};
  }
  const next: Record<string, unknown> = {};
  for (const [name, param] of Object.entries(parameters)) {
    next[name] = isSpecRecord(param) ? convertParameterToOas3(param) : param;
  }
  return next;
}

function convertRootParametersToSwagger2(parameters: unknown): Record<string, unknown> {
  if (!isSpecRecord(parameters)) {
    return {};
  }
  const next: Record<string, unknown> = {};
  for (const [name, param] of Object.entries(parameters)) {
    next[name] = isSpecRecord(param) ? convertParameterToSwagger2(param) : param;
  }
  return next;
}

function convertRootResponsesToOas3(responses: unknown): Record<string, unknown> {
  return convertResponsesToOas3(responses, "application/json");
}

function convertRootResponsesToSwagger2(responses: unknown): Record<string, unknown> {
  return convertResponsesToSwagger2(responses);
}

export function swagger2ToCanonical(doc: Record<string, unknown>): CanonicalizeResult {
  const identity: SpecIdentity = {
    family: "swagger",
    version: readSpecString(doc["swagger"]) === "2" ? "2.0" : readSpecString(doc["swagger"]) || SWAGGER_2_IDENTITY.version,
  };
  if (typeof doc["swagger"] === "number" && doc["swagger"] === 2) {
    identity.version = "2.0";
  }

  const globals = {
    consumes: readSpecStringArray(doc["consumes"]),
    produces: readSpecStringArray(doc["produces"]),
  };

  const pathsRaw = isSpecRecord(doc["paths"]) ? doc["paths"] : {};
  const paths: Record<string, unknown> = {};
  for (const [path, item] of Object.entries(pathsRaw)) {
    paths[path] = isSpecRecord(item)
      ? convertPathItemToOas3(item, globals)
      : item;
  }

  const components: Record<string, unknown> = {
    schemas: isSpecRecord(doc["definitions"])
      ? cloneSpecValue(doc["definitions"])
      : {},
  };

  const securitySchemes = convertSecurityDefinitionsToOas3(doc["securityDefinitions"]);
  if (Object.keys(securitySchemes).length > 0) {
    components["securitySchemes"] = securitySchemes;
  }

  const parameters = convertRootParametersToOas3(doc["parameters"]);
  if (Object.keys(parameters).length > 0) {
    components["parameters"] = parameters;
  }

  const responses = convertRootResponsesToOas3(doc["responses"]);
  if (Object.keys(responses).length > 0) {
    components["responses"] = responses;
  }

  const document: Record<string, unknown> = {
    info: isSpecRecord(doc["info"]) ? cloneSpecValue(doc["info"]) : {},
    paths,
    components,
    servers: serversFromSwagger2(doc),
  };

  if (Array.isArray(doc["tags"])) {
    document["tags"] = cloneSpecValue(doc["tags"]);
  }
  if (Array.isArray(doc["security"])) {
    document["security"] = cloneSpecValue(doc["security"]);
  }

  const withNullable = convertNullableToOas3(document) as Record<string, unknown>;
  const canonical = rewriteRefsToCanonical(withNullable) as Record<string, unknown>;

  return {
    identity,
    document: canonical,
    passthrough: collectPassthrough(doc),
    serversOmitted: false,
  };
}

export function swagger2FromCanonical(
  document: Record<string, unknown>,
  identity: SpecIdentity,
  passthrough: Record<string, unknown> = {},
): Record<string, unknown> {
  const withNullable = convertNullableToSwagger2(cloneSpecValue(document)) as Record<string, unknown>;

  const pathsRaw = isSpecRecord(withNullable["paths"]) ? withNullable["paths"] : {};
  const paths: Record<string, unknown> = {};
  for (const [path, item] of Object.entries(pathsRaw)) {
    paths[path] = isSpecRecord(item) ? convertPathItemToSwagger2(item) : item;
  }

  const components = isSpecRecord(withNullable["components"])
    ? withNullable["components"]
    : {};
  const definitions = isSpecRecord(components["schemas"])
    ? components["schemas"]
    : {};
  const securityDefinitions = convertSecuritySchemesToSwagger2(
    components["securitySchemes"],
  );
  const parameters = convertRootParametersToSwagger2(components["parameters"]);
  const responses = convertRootResponsesToSwagger2(components["responses"]);
  const location = serversToSwagger2(withNullable["servers"]);

  const native: Record<string, unknown> = {
    swagger: identity.version || "2.0",
    info: isSpecRecord(withNullable["info"]) ? withNullable["info"] : {},
  };

  if (location.host) {
    native["host"] = location.host;
  }
  if (location.basePath) {
    native["basePath"] = location.basePath;
  }
  if (location.schemes?.length) {
    native["schemes"] = location.schemes;
  }

  for (const [key, value] of Object.entries(passthrough)) {
    if (key === "openapi" || key === "swagger" || key in native) {
      continue;
    }
    native[key] = value;
  }

  native["paths"] = paths;
  if (Object.keys(definitions).length > 0) {
    native["definitions"] = definitions;
  }
  if (Object.keys(parameters).length > 0) {
    native["parameters"] = parameters;
  }
  if (Object.keys(responses).length > 0) {
    native["responses"] = responses;
  }
  if (Object.keys(securityDefinitions).length > 0) {
    native["securityDefinitions"] = securityDefinitions;
  }
  if (Array.isArray(withNullable["security"]) && withNullable["security"].length > 0) {
    native["security"] = withNullable["security"];
  }
  if (Array.isArray(withNullable["tags"]) && withNullable["tags"].length > 0) {
    native["tags"] = withNullable["tags"];
  }

  return rewriteRefsToSwagger2(native) as Record<string, unknown>;
}
