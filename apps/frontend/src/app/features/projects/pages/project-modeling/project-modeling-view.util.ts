import { computed, type Signal } from '@angular/core';
import { isLeafModelingModelType } from '@apiora/studio-spec';
import type {
  ModelingEndpointSchemaDoc,
  ModelingModel,
  ModelingModelType,
  ModelingParametersDoc,
  ModelingEndpointSchemasDoc,
  ModelingParameter,
} from '@apiora/studio-spec';

import type { ModelingExplorerFolderKey } from '../../components/modeling-explorer/modeling-explorer.component';
import type { ModelingEditorKind } from './project-modeling-detail-modal.util';
import {
  cloneFieldsForTreePreview,
  findModelBySchemaRef,
  routeLabelFromEndpointKey,
} from './project-modeling-display.util';
import { selectedEndpointSchemaKey } from './project-modeling-endpoint-schemas.util';
import {
  placeholderIconClass,
  resolvePlaceholderCopy,
  resolvePlaceholderFolderAction,
  shouldShowEndpointSchemaWorkspace,
  shouldShowModelWorkspace,
  shouldShowParameterWorkspace,
  showPlaceholderGoToPaths,
  type ModelingJourneyRoute,
} from './project-modeling-explorer.util';

export type ModelingWorkspaceViewInput = {
  models: Signal<ModelingModel[]>;
  selectedModelId: Signal<string | null>;
  deleteModelTargetId: Signal<string | null>;
  explorerFolderOpen: Signal<Record<ModelingExplorerFolderKey, boolean>>;
  anyExplorerFolderOpen: Signal<boolean>;
  editorKind: Signal<ModelingEditorKind>;
  activeExplorerSection: Signal<string | null>;
  selectedRequestBodyKey: Signal<string | null>;
  selectedResponseKey: Signal<string | null>;
  selectedParameterId: Signal<string | null>;
  hasWriteRoutes: Signal<boolean>;
  journeyRoutes: Signal<ModelingJourneyRoute[]>;
  modelingRequestBodies: Signal<ModelingEndpointSchemasDoc>;
  modelingResponses: Signal<ModelingEndpointSchemasDoc>;
  modelingParameters: Signal<ModelingParametersDoc>;
};

export function createModelingWorkspaceView(input: ModelingWorkspaceViewInput) {
  const selectedModel = computed(() => {
    const id = input.selectedModelId();
    if (!id) {
      return null;
    }
    return input.models().find((model) => model.id === id) ?? null;
  });

  const modelToDelete = computed(() => {
    const id = input.deleteModelTargetId();
    if (!id) {
      return null;
    }
    return input.models().find((model) => model.id === id) ?? null;
  });

  const selectedParameter = computed((): ModelingParameter | null => {
    const id = input.selectedParameterId();
    if (!id) {
      return null;
    }
    return input.modelingParameters().parameters.find((param) => param.id === id) ?? null;
  });

  const showModelWorkspace = computed(() =>
    shouldShowModelWorkspace({
      anyFolderOpen: input.anyExplorerFolderOpen(),
      modelsFolderOpen: input.explorerFolderOpen().models,
      editorKind: input.editorKind(),
      hasSelectedModel: !!selectedModel(),
      section: input.activeExplorerSection(),
    }),
  );

  const showEndpointSchemaWorkspace = computed(() =>
    shouldShowEndpointSchemaWorkspace({
      anyFolderOpen: input.anyExplorerFolderOpen(),
      editorKind: input.editorKind(),
      requestBodiesFolderOpen: input.explorerFolderOpen().requestBodies,
      responsesFolderOpen: input.explorerFolderOpen().responses,
      requestBodyKey: input.selectedRequestBodyKey(),
      responseKey: input.selectedResponseKey(),
      hasWriteRoutes: input.hasWriteRoutes(),
      journeyRouteCount: input.journeyRoutes().length,
    }),
  );

  const showParameterWorkspace = computed(() =>
    shouldShowParameterWorkspace({
      anyFolderOpen: input.anyExplorerFolderOpen(),
      parametersFolderOpen: input.explorerFolderOpen().parameters,
      editorKind: input.editorKind(),
      hasSelectedParameter: !!selectedParameter(),
    }),
  );

  const selectedEndpointSchema = computed((): ModelingEndpointSchemaDoc | null => {
    const kind = input.editorKind();
    const key = selectedEndpointSchemaKey(
      kind,
      input.selectedRequestBodyKey(),
      input.selectedResponseKey(),
    );
    if (!key) {
      return null;
    }
    if (kind === 'requestBody') {
      return input.modelingRequestBodies().schemas[key] ?? null;
    }
    if (kind === 'response') {
      return input.modelingResponses().schemas[key] ?? null;
    }
    return null;
  });

  const selectedRouteLabel = computed(() => {
    const kind = input.editorKind();
    const key =
      kind === 'requestBody'
        ? input.selectedRequestBodyKey()
        : kind === 'response'
          ? input.selectedResponseKey()
          : null;
    return routeLabelFromEndpointKey(key);
  });

  const parameterDisplayName = computed(() => {
    const name = selectedParameter()?.name.trim();
    return name || 'Untitled';
  });

  const rootSchemaIsLeaf = computed(() =>
    isLeafModelingModelType(selectedModel()?.type ?? 'object'),
  );

  const fieldCountLabel = computed(() => {
    const count = selectedModel()?.fields.length ?? 0;
    return `{${count}}`;
  });

  const endpointSchemaResolvedModel = computed(() => {
    const schema = selectedEndpointSchema();
    if (!schema || schema.sourceMode !== 'ref') {
      return null;
    }
    return findModelBySchemaRef(input.models(), schema.schemaRef);
  });

  const endpointSchemaDisplayFields = computed(() => {
    const schema = selectedEndpointSchema();
    if (!schema) {
      return [];
    }
    if (schema.sourceMode === 'ref') {
      const resolved = endpointSchemaResolvedModel();
      return resolved ? cloneFieldsForTreePreview(resolved.fields) : [];
    }
    return schema.fields;
  });

  const endpointSchemaDisplayModelType = computed((): ModelingModelType => {
    const schema = selectedEndpointSchema();
    if (!schema) {
      return 'object';
    }
    if (schema.sourceMode === 'ref') {
      return endpointSchemaResolvedModel()?.type ?? 'object';
    }
    return schema.type ?? 'object';
  });

  const endpointFieldCountLabel = computed(() => {
    const count = endpointSchemaDisplayFields().length;
    return `{${count}}`;
  });

  const placeholderCopy = computed(() =>
    resolvePlaceholderCopy({
      anyFolderOpen: input.anyExplorerFolderOpen(),
      editorKind: input.editorKind(),
      activeSection: input.activeExplorerSection(),
      journeyRouteCount: input.journeyRoutes().length,
      hasWriteRoutes: input.hasWriteRoutes(),
    }),
  );

  const placeholderIcon = computed(() =>
    placeholderIconClass(input.activeExplorerSection(), input.journeyRoutes().length),
  );

  const showPlaceholderGoToPathsFlag = computed(() =>
    showPlaceholderGoToPaths(input.activeExplorerSection(), input.journeyRoutes().length),
  );

  const placeholderFolderAction = computed(() =>
    resolvePlaceholderFolderAction({
      showModelWorkspace: showModelWorkspace(),
      showEndpointSchemaWorkspace: showEndpointSchemaWorkspace(),
      showParameterWorkspace: showParameterWorkspace(),
      section: input.activeExplorerSection(),
      folderOpen: input.explorerFolderOpen(),
      modelsCount: input.models().length,
      parametersCount: input.modelingParameters().parameters.length,
      hasWriteRoutes: input.hasWriteRoutes(),
      journeyRouteCount: input.journeyRoutes().length,
    }),
  );

  return {
    selectedModel,
    modelToDelete,
    selectedParameter,
    showModelWorkspace,
    showEndpointSchemaWorkspace,
    showParameterWorkspace,
    selectedEndpointSchema,
    selectedRouteLabel,
    parameterDisplayName,
    fieldCountLabel,
    rootSchemaIsLeaf,
    endpointSchemaResolvedModel,
    endpointSchemaDisplayFields,
    endpointSchemaDisplayModelType,
    endpointFieldCountLabel,
    placeholderCopy,
    placeholderIcon,
    showPlaceholderGoToPaths: showPlaceholderGoToPathsFlag,
    placeholderFolderAction,
  };
}
