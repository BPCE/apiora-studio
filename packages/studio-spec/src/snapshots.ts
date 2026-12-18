import { detectSpecIdentity } from '@apiora/oas-parser';
import { CORE_SCHEMA, load } from 'js-yaml';

import { readSpecDocument } from './spec-yaml';
import { isSpecRecord } from './spec-record';
import { assertSafeModelingGraph, MODELING_UNSAFE_MESSAGE } from './modeling-graph-safety';
import {
  APIORA_ENDPOINTS_VERSION,
  type OpenApiEndpointsDoc,
  parseEndpointsFromDocument,
  reconcileEndpointsWithPathRows,
} from './endpoints';
import {
  buildOpenApiSpecYaml,
  buildOpenApiSpecYamlForExport,
  createEmptyOpenApiComponents,
  createEmptyOpenApiInfoForm,
  type ModelingStudioSnapshots,
  type OpenApiInfoForm,
  type OpenApiSpecExtras,
  parseInfoFromDocument,
  parseOpenApiSpecExtrasFromDocument,
} from './info';
import {
  createEmptyModelingParametersDoc,
  ensureModelingParametersFromPathTemplates,
  parseModelingParametersFromDocument,
  type ModelingParametersDoc,
} from './modeling-parameters';
import {
  createEmptyModelingEndpointSchemasDoc as createEmptyRequestBodiesDoc,
  parseModelingRequestBodiesFromDocument,
  type ModelingEndpointSchemasDoc as ModelingRequestBodiesDoc,
} from './modeling-request-bodies';
import {
  createEmptyModelingEndpointSchemasDoc as createEmptyResponsesDoc,
  parseModelingResponsesFromDocument,
  type ModelingEndpointSchemasDoc as ModelingResponsesDoc,
} from './modeling-responses';
import { type OpenApiNeedsForm, parseNeedsFromDocument } from './needs';
import {
  ensureOpenApiPathParametersFromTemplates,
  parsePathsFromOpenApiPathsObject,
} from './paths';
import {
  DEFAULT_OPENAPI_IDENTITY,
  resolveSnapshotsIdentity,
  type SpecIdentity,
} from './spec-adapter';
import { parseYamlText } from './yaml';

/**
 * Studio state loaded from spec.yaml. Used on every journey step.
 * Code Editor always shows the full export YAML (no x-apiora-* keys).
 * Persisted file re-attaches studio snapshots not present in export view.
 */
export interface OpenApiProjectSpecSnapshots {
  specVersion: string;
  specIdentity?: SpecIdentity;
  specExtras: OpenApiSpecExtras;
  needs: OpenApiNeedsForm | null;
  endpoints: OpenApiEndpointsDoc | null;
  modelingRequestBodies: ModelingRequestBodiesDoc;
  modelingResponses: ModelingResponsesDoc;
  modelingParameters: ModelingParametersDoc;
}

export function createEmptyProjectSpecSnapshots(): OpenApiProjectSpecSnapshots {
  return {
    specVersion: DEFAULT_OPENAPI_IDENTITY.version,
    specIdentity: { ...DEFAULT_OPENAPI_IDENTITY },
    specExtras: { paths: {}, components: { schemas: {} } },
    needs: null,
    endpoints: null,
    modelingRequestBodies: createEmptyRequestBodiesDoc(),
    modelingResponses: createEmptyResponsesDoc(),
    modelingParameters: createEmptyModelingParametersDoc(),
  };
}

export function completeProjectSpecSnapshots(partial: {
  specVersion: string;
  specIdentity?: SpecIdentity;
  specExtras: OpenApiSpecExtras;
  needs?: OpenApiNeedsForm | null;
  endpoints?: OpenApiEndpointsDoc | null;
  modelingRequestBodies?: ModelingRequestBodiesDoc;
  modelingResponses?: ModelingResponsesDoc;
  modelingParameters?: ModelingParametersDoc;
}): OpenApiProjectSpecSnapshots {
  const empty = createEmptyProjectSpecSnapshots();
  const specIdentity = resolveSnapshotsIdentity(partial.specVersion, partial.specIdentity);
  const specExtras =
    specIdentity.family === 'openapi'
      ? {
          ...partial.specExtras,
          paths: ensureOpenApiPathParametersFromTemplates(partial.specExtras.paths),
        }
      : partial.specExtras;
  const sourceEndpoints = partial.endpoints ?? empty.endpoints;
  const endpoints = {
    apioraEndpointsVersion: sourceEndpoints?.apioraEndpointsVersion ?? APIORA_ENDPOINTS_VERSION,
    endpoints: reconcileEndpointsWithPathRows(
      sourceEndpoints?.endpoints ?? [],
      parsePathsFromOpenApiPathsObject(specExtras.paths),
    ),
  };
  const modelingParameters = ensureModelingParametersFromPathTemplates(
    partial.modelingParameters ?? empty.modelingParameters,
    specExtras.paths,
  );
  return {
    specVersion: specIdentity.version,
    specIdentity,
    specExtras,
    needs: partial.needs ?? empty.needs,
    endpoints,
    modelingRequestBodies: partial.modelingRequestBodies ?? empty.modelingRequestBodies,
    modelingResponses: partial.modelingResponses ?? empty.modelingResponses,
    modelingParameters,
  };
}

export function modelingSnapshotsFromProjectSnapshots(
  snapshots: OpenApiProjectSpecSnapshots,
): ModelingStudioSnapshots {
  return {
    requestBodies: snapshots.modelingRequestBodies,
    responses: snapshots.modelingResponses,
    parameters: snapshots.modelingParameters,
  };
}

function readSnapshotSource(content: string) {
  let raw: unknown;
  try {
    raw = load(content, { schema: CORE_SCHEMA });
  } catch (error) {
    if (error instanceof RangeError) throw new Error(MODELING_UNSAFE_MESSAGE);
  }
  assertSafeModelingGraph(raw);
  // CORE keeps dates as strings. Legacy extension readers also resolve merge keys.
  return { core: isSpecRecord(raw) ? raw : null, defaults: readSpecDocument(content, 'default') };
}

export function loadSpecSnapshotsFromYaml(content: string): OpenApiProjectSpecSnapshots {
  return projectSnapshots(readSnapshotSource(content));
}

export function loadProjectSpecState(content: string) {
  const source = readSnapshotSource(content);
  return { info: parseInfoFromDocument(source.core), snapshots: projectSnapshots(source) };
}

function projectSnapshots({
  core,
  defaults,
}: ReturnType<typeof readSnapshotSource>): OpenApiProjectSpecSnapshots {
  const specIdentity = detectSpecIdentity(core);
  return completeProjectSpecSnapshots({
    specVersion: specIdentity.version,
    specIdentity,
    specExtras: parseOpenApiSpecExtrasFromDocument(core),
    needs: parseNeedsFromDocument(defaults),
    endpoints: parseEndpointsFromDocument(defaults),
    modelingRequestBodies: parseModelingRequestBodiesFromDocument(core),
    modelingResponses: parseModelingResponsesFromDocument(core),
    modelingParameters: parseModelingParametersFromDocument(defaults),
  });
}

/** Full OpenAPI YAML for Code Editor and file export (x-apiora studio extensions omitted). */
export function buildProjectExportYaml(
  info: OpenApiInfoForm,
  snapshots: OpenApiProjectSpecSnapshots,
): string {
  return buildOpenApiSpecYamlForExport(
    info,
    snapshots.specVersion,
    snapshots.specExtras,
    snapshots.needs,
    snapshots.endpoints,
    modelingSnapshotsFromProjectSnapshots(snapshots),
    snapshots.specIdentity,
  );
}

/** Full spec.yaml persisted on disk (studio extensions preserved). */
export function buildProjectPersistedYaml(
  info: OpenApiInfoForm,
  snapshots: OpenApiProjectSpecSnapshots,
): string {
  return buildOpenApiSpecYaml(
    info,
    snapshots.specVersion,
    snapshots.specExtras,
    snapshots.needs,
    snapshots.endpoints,
    modelingSnapshotsFromProjectSnapshots(snapshots),
    snapshots.specIdentity,
  );
}

export type ApplyExportYamlResult =
  | {
      ok: true;
      info: OpenApiInfoForm;
      snapshots: OpenApiProjectSpecSnapshots;
    }
  | { ok: false };

/**
 * Applies a valid export YAML edit: updates openapi paths/components/info from the text,
 * keeps studio snapshots (needs, endpoints) unchanged until their step saves them.
 * Blank editor text is an intentional clear (empty OpenAPI document), not a parse error.
 */
export function applyExportYamlToSpecState(
  yamlContent: string,
  studioSnapshots: Pick<
    OpenApiProjectSpecSnapshots,
    'needs' | 'endpoints' | 'modelingRequestBodies' | 'modelingResponses' | 'modelingParameters'
  >,
): ApplyExportYamlResult {
  const trimmed = String(yamlContent ?? '').trim();
  if (!trimmed) {
    return {
      ok: true,
      info: {
        ...createEmptyOpenApiInfoForm(),
        version: '',
        servers: [],
      },
      snapshots: {
        specVersion: '3.0.0',
        specIdentity: { family: 'openapi', version: '3.0.0' },
        specExtras: {
          paths: {},
          components: createEmptyOpenApiComponents(),
        },
        needs: studioSnapshots.needs,
        endpoints: studioSnapshots.endpoints,
        modelingRequestBodies: studioSnapshots.modelingRequestBodies,
        modelingResponses: studioSnapshots.modelingResponses,
        modelingParameters: studioSnapshots.modelingParameters,
      },
    };
  }

  const parsed = parseYamlText(trimmed);
  if (!parsed.ok) {
    return { ok: false };
  }

  // Structural validation uses yaml, not js-yaml CORE resolution.
  const core = readSpecDocument(trimmed, 'core');
  const specIdentity = detectSpecIdentity(core);
  return {
    ok: true,
    info: parseInfoFromDocument(core),
    snapshots: completeProjectSpecSnapshots({
      specVersion: specIdentity.version,
      specIdentity,
      specExtras: parseOpenApiSpecExtrasFromDocument(core),
      needs: studioSnapshots.needs,
      endpoints: studioSnapshots.endpoints,
      modelingRequestBodies: studioSnapshots.modelingRequestBodies,
      modelingResponses: studioSnapshots.modelingResponses,
      modelingParameters: studioSnapshots.modelingParameters,
    }),
  };
}
