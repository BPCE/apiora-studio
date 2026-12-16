import { CORE_SCHEMA, dump, load } from 'js-yaml';
import { detectSpecIdentity, type SpecIdentity } from '@apiora/oas-parser';

import {
  canonicalizeSpecDocument,
  resolveSnapshotsIdentity,
  serializeCanonicalDocument,
} from './spec-adapter';
import { prepareOpenApiDocumentForDump } from './openapi-key-order';

import {
  APIORA_ENDPOINTS_EXTENSION_KEY,
  type OpenApiEndpointsDoc,
  serializeEndpointsForExtension,
} from './endpoints';
import {
  APIORA_MODELING_PARAMETERS_KEY,
  type ModelingParametersDoc,
  serializeModelingParametersForExtension,
} from './modeling-parameters';
import {
  APIORA_MODELING_REQUEST_BODIES_KEY,
  type ModelingEndpointSchemasDoc as ModelingRequestBodiesDoc,
  serializeModelingRequestBodiesForExtension,
} from './modeling-request-bodies';
import {
  APIORA_MODELING_RESPONSES_KEY,
  type ModelingEndpointSchemasDoc as ModelingResponsesDoc,
  serializeModelingResponsesForExtension,
} from './modeling-responses';
import {
  APIORA_NEEDS_EXTENSION_KEY,
  type OpenApiNeedsForm,
  serializeNeedsForExtension,
} from './needs';

export interface OpenApiServerForm {
  url: string;
  description: string;
}

export interface OpenApiContactForm {
  name: string;
  email: string;
}

export interface OpenApiLicenseForm {
  name: string;
  url: string;
}

export interface OpenApiInfoExtensionRow {
  key: string;
  /** Plain text or JSON (object, array, number, boolean, null). */
  value: string;
}

export interface OpenApiInfoForm {
  title: string;
  version: string;
  description: string;
  servers: OpenApiServerForm[];
  contact: OpenApiContactForm;
  license: OpenApiLicenseForm;
  extensions: OpenApiInfoExtensionRow[];
}

export interface OpenApiDocument {
  openapi?: string;
  swagger?: string;
  info: Record<string, unknown>;
  servers?: { url: string; description?: string }[];
  paths: Record<string, unknown>;
  components?: Record<string, unknown>;
  tags?: { name: string; description?: string }[];
  [key: string]: unknown;
}

export interface OpenApiSpecExtras {
  paths: Record<string, unknown>;
  /** Full `components` object from the spec (schemas plus parameters, etc.). */
  components: Record<string, unknown>;
  tags?: { name: string; description?: string }[];
  /**
   * Info-owned global API tag name (root `tags` entry). Independent from
   * per-operation tags written on Endpoints.
   */
  documentTag?: string;
  /** Root-level OpenAPI `security` requirements. */
  security?: Record<string, string[]>[];
  /** Root keys the studio does not model; restored on serialize. */
  passthrough?: Record<string, unknown>;
}

export function createEmptyOpenApiComponents(): Record<string, unknown> {
  return { schemas: {} };
}

/** Product defaults for new Info forms when YAML has no servers. */
export const DEFAULT_OPENAPI_SERVERS: OpenApiServerForm[] = [
  { url: 'https://api.example.com/v1', description: 'Production' },
  { url: 'https://api-dev.example.com/v1', description: 'Development' },
];

export function createEmptyOpenApiInfoForm(): OpenApiInfoForm {
  return {
    title: '',
    version: '1.0.0',
    description: '',
    servers: DEFAULT_OPENAPI_SERVERS.map((server) => ({ ...server })),
    contact: { name: '', email: '' },
    license: { name: '', url: '' },
    extensions: [],
  };
}

const INFO_STANDARD_KEYS = new Set([
  'title',
  'version',
  'description',
  'summary',
  'termsOfService',
  'contact',
  'license',
]);

export function normalizeInfoExtensionKey(keyRaw: string): string {
  const key = keyRaw.trim();
  if (!key) {
    return '';
  }

  if (/^x-/i.test(key)) {
    return key.charAt(0) === 'X' ? `x${key.slice(1)}` : key;
  }

  return `x-${key}`;
}

export function serializeInfoExtensionValueForForm(value: unknown): string {
  if (value === null || value === undefined) {
    return '';
  }

  if (typeof value === 'string') {
    return value;
  }

  return JSON.stringify(value);
}

export function parseInfoExtensionValue(raw: string): unknown {
  const trimmed = raw.trim();
  if (!trimmed) {
    return '';
  }

  try {
    return JSON.parse(trimmed);
  } catch {
    return raw;
  }
}

export function applyInfoExtensionsToInfoBlock(
  infoBlock: Record<string, unknown>,
  extensions: OpenApiInfoExtensionRow[] | undefined,
): void {
  for (const row of extensions ?? []) {
    const keyRaw = row.key.trim();
    if (!keyRaw) {
      continue;
    }

    const key = normalizeInfoExtensionKey(keyRaw);
    infoBlock[key] = parseInfoExtensionValue(row.value);
  }
}

export function parseOpenApiSpecVersion(content: string): string {
  return parseOpenApiSpecIdentity(content).version;
}

export function parseOpenApiSpecIdentity(content: string): SpecIdentity {
  const doc = parseYamlDocument(content);
  return detectSpecIdentity(doc);
}

export function parseInfoFromOpenApiYaml(content: string): OpenApiInfoForm {
  const base = createEmptyOpenApiInfoForm();
  const doc = parseYamlDocument(content);
  if (!doc) {
    return base;
  }

  const canonical = canonicalizeSpecDocument(doc);
  if (!canonical) {
    return base;
  }

  const infoRaw = canonical.document['info'];
  const info =
    infoRaw && typeof infoRaw === 'object' && !Array.isArray(infoRaw)
      ? (infoRaw as Record<string, unknown>)
      : {};

  base.title = readString(info['title']);
  base.version = readString(info['version']);
  base.description = readString(info['description']);

  const contactRaw = info['contact'];
  const contact =
    contactRaw && typeof contactRaw === 'object' && !Array.isArray(contactRaw)
      ? (contactRaw as Record<string, unknown>)
      : null;
  if (contact) {
    base.contact = {
      name: readString(contact['name']),
      email: readString(contact['email']),
    };
  }

  const licenseRaw = info['license'];
  const license =
    licenseRaw && typeof licenseRaw === 'object' && !Array.isArray(licenseRaw)
      ? (licenseRaw as Record<string, unknown>)
      : null;
  if (license) {
    base.license = {
      name: readString(license['name']),
      url: readString(license['url']),
    };
  }

  base.extensions = Object.entries(info)
    .filter(([key]) => /^x-/i.test(key) && !INFO_STANDARD_KEYS.has(key))
    .map(([key, value]) => ({
      key: normalizeInfoExtensionKey(key),
      value: serializeInfoExtensionValueForForm(value),
    }));

  const serversRaw = canonical.document['servers'];
  if (canonical.identity.family === 'swagger') {
    base.servers = Array.isArray(serversRaw)
      ? serversRaw
          .map((entry) => parseServerEntry(entry))
          .filter((server): server is OpenApiServerForm => server !== null)
      : [];
  } else if (Array.isArray(serversRaw)) {
    base.servers = serversRaw
      .map((entry) => parseServerEntry(entry))
      .filter((server): server is OpenApiServerForm => server !== null);
  }

  return base;
}

export function parseOpenApiSpecExtras(content: string): OpenApiSpecExtras {
  const doc = parseYamlDocument(content);
  if (!doc) {
    return { paths: {}, components: createEmptyOpenApiComponents() };
  }

  const canonical = canonicalizeSpecDocument(doc);
  if (!canonical) {
    return { paths: {}, components: createEmptyOpenApiComponents() };
  }

  const pathsRaw = canonical.document['paths'];
  const paths =
    pathsRaw && typeof pathsRaw === 'object' && !Array.isArray(pathsRaw)
      ? (pathsRaw as Record<string, unknown>)
      : {};

  const componentsRaw = canonical.document['components'];
  const components =
    componentsRaw && typeof componentsRaw === 'object' && !Array.isArray(componentsRaw)
      ? { ...(componentsRaw as Record<string, unknown>) }
      : createEmptyOpenApiComponents();

  const schemasRaw = components['schemas'];
  if (!schemasRaw || typeof schemasRaw !== 'object' || Array.isArray(schemasRaw)) {
    components['schemas'] = {};
  }

  const tagsRaw = canonical.document['tags'];
  const tags = Array.isArray(tagsRaw)
    ? tagsRaw
        .map((entry) => parseTagEntry(entry))
        .filter((tag): tag is { name: string; description?: string } => tag !== null)
    : undefined;

  const securityRaw = canonical.document['security'];
  const security = Array.isArray(securityRaw)
    ? (securityRaw as Record<string, string[]>[])
    : undefined;

  const extras: OpenApiSpecExtras = {
    paths,
    components,
    tags,
  };

  const documentTag = readDocumentTagName(tags, collectOperationTagNamesFromPaths(paths));
  if (documentTag) {
    extras.documentTag = documentTag;
  }

  if (security?.length) {
    extras.security = security;
  }

  if (Object.keys(canonical.passthrough).length > 0) {
    extras.passthrough = canonical.passthrough;
  }

  return extras;
}

export interface BuildOpenApiDocumentOptions {
  /** Swagger preview only: fill missing title/version so the UI stays usable. */
  preview?: boolean;
}

export interface ModelingStudioSnapshots {
  requestBodies: ModelingRequestBodiesDoc | null;
  responses: ModelingResponsesDoc | null;
  parameters: ModelingParametersDoc | null;
}

export function createEmptyModelingStudioSnapshots(): ModelingStudioSnapshots {
  return {
    requestBodies: null,
    responses: null,
    parameters: null,
  };
}

export function buildOpenApiDocument(
  info: OpenApiInfoForm,
  specVersion: string,
  extras: OpenApiSpecExtras = {
    paths: {},
    components: createEmptyOpenApiComponents(),
  },
  needs: OpenApiNeedsForm | null = null,
  endpoints: OpenApiEndpointsDoc | null = null,
  options: BuildOpenApiDocumentOptions = {},
  modeling: ModelingStudioSnapshots | null = null,
  specIdentity?: SpecIdentity,
): OpenApiDocument {
  const identity = resolveSnapshotsIdentity(specVersion, specIdentity);
  const title = info.title.trim();
  const version = info.version.trim();
  const infoBlock: Record<string, unknown> = {
    title: options.preview ? title || 'Untitled API' : title,
    version: options.preview ? version || '1.0.0' : version,
  };

  const description = info.description.trim();
  if (description) {
    infoBlock['description'] = description;
  }

  const contactName = info.contact.name.trim();
  const contactEmail = info.contact.email.trim();
  if (contactName || contactEmail) {
    const contact: Record<string, string> = {};
    if (contactName) {
      contact['name'] = contactName;
    }
    if (contactEmail) {
      contact['email'] = contactEmail;
    }
    infoBlock['contact'] = contact;
  }

  const licenseName = info.license.name.trim();
  const licenseUrl = info.license.url.trim();
  if (licenseName) {
    const license: Record<string, string> = { ['name']: licenseName };
    if (licenseUrl) {
      license['url'] = licenseUrl;
    }
    infoBlock['license'] = license;
  }

  applyInfoExtensionsToInfoBlock(infoBlock, info.extensions);

  const servers = info.servers
    .map((server) => ({
      url: server.url.trim(),
      description: server.description.trim(),
    }))
    .filter((server) => server.url)
    .map((server) =>
      server.description
        ? { url: server.url, description: server.description }
        : { url: server.url },
    );

  const canonical: Record<string, unknown> = {
    info: infoBlock,
    paths: extras.paths,
    components: extras.components,
    servers,
  };

  if (extras.tags?.length) {
    canonical['tags'] = extras.tags;
  }

  if (extras.security?.length) {
    canonical['security'] = extras.security;
  }

  const native = serializeCanonicalDocument(canonical, identity, extras.passthrough ?? {});

  const needsExtension = needs ? serializeNeedsForExtension(needs) : null;
  if (needsExtension) {
    native[APIORA_NEEDS_EXTENSION_KEY] = needsExtension;
  }

  if (endpoints) {
    native[APIORA_ENDPOINTS_EXTENSION_KEY] = serializeEndpointsForExtension(endpoints);
  }

  if (modeling?.requestBodies) {
    native[APIORA_MODELING_REQUEST_BODIES_KEY] = serializeModelingRequestBodiesForExtension(
      modeling.requestBodies,
    );
  }

  if (modeling?.responses) {
    native[APIORA_MODELING_RESPONSES_KEY] = serializeModelingResponsesForExtension(
      modeling.responses,
    );
  }

  if (modeling?.parameters) {
    native[APIORA_MODELING_PARAMETERS_KEY] = serializeModelingParametersForExtension(
      modeling.parameters,
    );
  }

  return native as OpenApiDocument;
}

export function buildOpenApiSpecYaml(
  info: OpenApiInfoForm,
  specVersion: string,
  extras: OpenApiSpecExtras = {
    paths: {},
    components: createEmptyOpenApiComponents(),
  },
  needs: OpenApiNeedsForm | null = null,
  endpoints: OpenApiEndpointsDoc | null = null,
  modeling: ModelingStudioSnapshots | null = null,
  specIdentity?: SpecIdentity,
): string {
  return dumpYaml(
    buildOpenApiDocument(info, specVersion, extras, needs, endpoints, {}, modeling, specIdentity),
  );
}

/** OpenAPI file download: x-apiora-needs (studio-only) is omitted; other x-* stay. */
export function buildOpenApiSpecYamlForExport(
  info: OpenApiInfoForm,
  specVersion: string,
  extras: OpenApiSpecExtras = {
    paths: {},
    components: createEmptyOpenApiComponents(),
  },
  needs: OpenApiNeedsForm | null = null,
  endpoints: OpenApiEndpointsDoc | null = null,
  modeling: ModelingStudioSnapshots | null = null,
  specIdentity?: SpecIdentity,
): string {
  const document = buildOpenApiDocument(
    info,
    specVersion,
    extras,
    needs,
    endpoints,
    {},
    modeling,
    specIdentity,
  );
  return dumpYaml(omitApioraStudioExtensions(document));
}

export function omitApioraNeedsFromOpenApiDocument(document: OpenApiDocument): OpenApiDocument {
  return omitApioraStudioExtensions(document);
}

export function omitApioraStudioExtensions(document: OpenApiDocument): OpenApiDocument {
  const rest: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(document)) {
    if (key.startsWith('x-apiora-')) {
      continue;
    }
    rest[key] = value;
  }
  return rest as OpenApiDocument;
}

/**
 * Strip root-level `x-apiora-*` YAML blocks without re-dumping the rest of the document.
 */
export function stripApioraStudioExtensionsFromYaml(yaml: string): string {
  const text = String(yaml ?? '');
  if (!text.includes('x-apiora-')) {
    return text;
  }

  // Keep each terminator with its line, including blank lines owned by block scalars.
  const lines = text.split(/(?<=\n)/);
  const kept: string[] = [];
  let index = 0;
  while (index < lines.length) {
    const line = lines[index] ?? '';
    if (/^x-apiora-[A-Za-z0-9_-]+:(\s|$)/.test(line)) {
      index += 1;
      while (index < lines.length) {
        const next = lines[index] ?? '';
        if (next.trim() === '' || next.trimStart().startsWith('#')) {
          let peekIndex = index;
          while (peekIndex < lines.length) {
            const candidate = lines[peekIndex] ?? '';
            if (candidate.trim() !== '' && !candidate.trimStart().startsWith('#')) {
              break;
            }
            peekIndex += 1;
          }
          const peek = lines[peekIndex] ?? '';
          if (/^[A-Za-z0-9_-]+:/.test(peek)) {
            break;
          }
          index += 1;
          continue;
        }
        if (/^[A-Za-z0-9_-]+:/.test(next)) {
          break;
        }
        index += 1;
      }
      continue;
    }
    kept.push(line);
    index += 1;
  }

  return kept.join('');
}

function parseYamlDocument(content: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = loadYaml(content);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

function parseServerEntry(entry: unknown): OpenApiServerForm | null {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
    return null;
  }

  const record = entry as Record<string, unknown>;
  const url = readString(record['url']);
  if (!url) {
    return null;
  }

  return {
    url,
    description: readString(record['description']),
  };
}

/**
 * Info-page helper: rebuild root tags from a global name + operation tag names.
 * Prefer `buildDocumentTags` when endpoints forms are available.
 */
export function applyDocumentTagName(
  tags: { name: string; description?: string }[] | undefined,
  name: string,
  operationTagNames: string[] = [],
): { name: string; description?: string }[] | undefined {
  const endpoints =
    operationTagNames.length > 0
      ? operationTagNames.map((tag) => ({ tag }))
      : (tags ?? [])
          .map((tag) => tag.name.trim())
          .filter((tagName) => tagName && tagName !== name.trim())
          .map((tag) => ({ tag }));

  const existingByName = new Map((tags ?? []).map((tag) => [tag.name, tag] as const));
  const names: string[] = [];
  const seen = new Set<string>();
  const globalName = name.trim();
  if (globalName) {
    names.push(globalName);
    seen.add(globalName);
  }
  for (const endpoint of endpoints) {
    const tagName = String(endpoint.tag ?? '').trim();
    if (!tagName || seen.has(tagName)) {
      continue;
    }
    seen.add(tagName);
    names.push(tagName);
  }
  if (names.length === 0) {
    return undefined;
  }
  return names.map((tagName) => existingByName.get(tagName) ?? { name: tagName });
}

/** Info Tag field: explicit `documentTag`, else first root tag that is not an operation tag. */
export function readDocumentTagName(
  tags: { name: string; description?: string }[] | undefined,
  operationTagNames: string[] = [],
  documentTag?: string,
): string {
  const explicit = documentTag?.trim() ?? '';
  if (explicit) {
    return explicit;
  }
  const opSet = new Set(operationTagNames.map((entry) => entry.trim()).filter(Boolean));
  for (const tag of tags ?? []) {
    const name = tag.name.trim();
    if (name && !opSet.has(name)) {
      return name;
    }
  }
  return '';
}

function collectOperationTagNamesFromPaths(paths: Record<string, unknown>): string[] {
  const names: string[] = [];
  const seen = new Set<string>();
  const methods = new Set(['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace']);
  for (const item of Object.values(paths)) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      continue;
    }
    for (const [method, operation] of Object.entries(item as Record<string, unknown>)) {
      if (!methods.has(method.toLowerCase()) || !operation || typeof operation !== 'object') {
        continue;
      }
      const tags = (operation as Record<string, unknown>)['tags'];
      if (!Array.isArray(tags)) {
        continue;
      }
      for (const entry of tags) {
        const name = String(entry ?? '').trim();
        if (!name || seen.has(name)) {
          continue;
        }
        seen.add(name);
        names.push(name);
      }
    }
  }
  return names;
}

function parseTagEntry(entry: unknown): { name: string; description?: string } | null {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
    return null;
  }

  const name = readString((entry as Record<string, unknown>)['name']);
  if (!name) {
    return null;
  }

  const description = readString((entry as Record<string, unknown>)['description']);
  return description ? { name, description } : { name };
}

function readString(value: unknown): string {
  return value == null ? '' : String(value).trim();
}

function loadYaml(content: string): unknown {
  return load(content, { schema: CORE_SCHEMA });
}

function dumpYaml(document: OpenApiDocument): string {
  return dump(prepareOpenApiDocumentForDump(document), { lineWidth: -1, noRefs: true });
}
