import { type Signal, type WritableSignal } from '@angular/core';
import {
  endpointKeyFromParts,
  type ModelingEndpointSchemasDoc,
  type ModelingEditContext,
  type ModelingModel,
  type ModelingParametersDoc,
} from '@apiora/studio-spec';

import type { ModelingExplorerFolderKey } from '../../components/modeling-explorer/modeling-explorer.component';
import type {
  ModelingEditorKind,
  ModelingSchemaTreeContext,
} from './project-modeling-detail-modal.util';
import {
  EXPLORER_FOLDER_LABELS,
  EXPLORER_IDLE_COPY,
  EXPLORER_SECTION_COPY,
  REQUEST_BODY_METHODS,
} from './project-modeling.constants';
import { findModelIdByDeepLinkRef } from './project-modeling-display.util';
import {
  hydrateAndEnsureRequestBodySchema,
  hydrateAndEnsureResponseSchema,
} from './project-modeling-endpoint-schemas.util';

export type ModelingJourneyRoute = { method: string; path: string };

export type ModelingPlaceholderCopy = { title: string; desc: string };

export type ModelingPlaceholderFolderAction =
  | { mode: 'open'; key: ModelingExplorerFolderKey; label: string }
  | { mode: 'close'; key: ModelingExplorerFolderKey; label: string; goToPaths: boolean };

export type ModelingExplorerHost = {
  explorerFolderOpen: WritableSignal<Record<ModelingExplorerFolderKey, boolean>>;
  activeExplorerSection: WritableSignal<string | null>;
  editorKind: WritableSignal<ModelingEditorKind>;
  selectedModelId: WritableSignal<string | null>;
  selectedFieldId: WritableSignal<string | null>;
  selectedRequestBodyKey: WritableSignal<string | null>;
  selectedResponseKey: WritableSignal<string | null>;
  selectedParameterId: WritableSignal<string | null>;
  schemaTreeExpandedByContext: WritableSignal<Record<ModelingSchemaTreeContext, boolean>>;
  models: WritableSignal<ModelingModel[]>;
  modelingParameters: WritableSignal<ModelingParametersDoc>;
  modelingRequestBodies: WritableSignal<ModelingEndpointSchemasDoc>;
  modelingResponses: WritableSignal<ModelingEndpointSchemasDoc>;
  pathsSnapshot: Signal<Record<string, unknown>>;
  journeyRoutes: Signal<ModelingJourneyRoute[]>;
  anyExplorerFolderOpen: Signal<boolean>;
  hasWriteRoutes: Signal<boolean>;
  closeDetailModal: () => void;
  selectModel: (id: string) => void;
  selectParameter: (id: string) => void;
  selectRequestBodyRoute: (key: string) => void;
  selectResponseRoute: (key: string) => void;
  bumpSave: (context?: ModelingEditContext) => void;
};

export function getActiveExplorerSectionKey(
  section: string | null,
  kind: ModelingEditorKind,
): string | null {
  if (section) {
    return section;
  }
  if (kind === 'requestBody') {
    return 'requestBodies';
  }
  if (kind === 'response') {
    return 'responses';
  }
  if (kind === 'parameter') {
    return 'parameters';
  }
  return null;
}

export function buildExplorerSectionMeta(
  section: string,
  journeyRouteCount: number,
  hasWriteRoutes: boolean,
): ModelingPlaceholderCopy {
  const base = EXPLORER_SECTION_COPY[section] ?? {
    title: 'Components',
    desc: 'This section will be available in a future iteration.',
  };
  if (section === 'requestBodies' && journeyRouteCount > 0 && !hasWriteRoutes) {
    return {
      title: base.title,
      desc: 'No POST, PUT, or PATCH routes yet. Add write operations in Paths or Endpoints first.',
    };
  }
  if ((section === 'requestBodies' || section === 'responses') && journeyRouteCount === 0) {
    return {
      title: base.title,
      desc:
        'No routes yet. Define paths in the Paths step first, then come back here to model ' +
        (section === 'requestBodies' ? 'requests' : 'responses') +
        '.',
    };
  }
  return base;
}

export function resolvePlaceholderCopy(input: {
  anyFolderOpen: boolean;
  editorKind: ModelingEditorKind;
  activeSection: string | null;
  journeyRouteCount: number;
  hasWriteRoutes: boolean;
}): ModelingPlaceholderCopy {
  if (!input.anyFolderOpen) {
    return EXPLORER_IDLE_COPY;
  }

  if (input.editorKind === 'model' && !input.activeSection) {
    return {
      title: 'Models',
      desc: 'Create or select a model from the left panel to edit its schema and example.',
    };
  }

  if (input.editorKind === 'parameter') {
    return {
      title: 'Parameters',
      desc: 'Create or select a parameter from the left panel to define its name, type, and required flag.',
    };
  }

  const sectionKey = getActiveExplorerSectionKey(input.activeSection, input.editorKind);
  if (sectionKey) {
    return buildExplorerSectionMeta(
      sectionKey,
      input.journeyRouteCount,
      input.hasWriteRoutes,
    );
  }

  return {
    title: 'Components',
    desc: 'This section will be available in a future iteration.',
  };
}

export function placeholderIconClass(
  section: string | null,
  journeyRouteCount: number,
): string {
  if ((section === 'requestBodies' || section === 'responses') && journeyRouteCount === 0) {
    return 'ph-path';
  }
  return 'ph-package';
}

export function showPlaceholderGoToPaths(
  section: string | null,
  journeyRouteCount: number,
): boolean {
  return (section === 'requestBodies' || section === 'responses') && journeyRouteCount === 0;
}

export function shouldShowModelWorkspace(input: {
  anyFolderOpen: boolean;
  modelsFolderOpen: boolean;
  editorKind: ModelingEditorKind;
  hasSelectedModel: boolean;
  section: string | null;
}): boolean {
  if (!input.anyFolderOpen || !input.modelsFolderOpen) {
    return false;
  }
  if (input.editorKind !== 'model' || !input.hasSelectedModel) {
    return false;
  }
  if (
    input.section === 'requestBodies' ||
    input.section === 'responses' ||
    input.section === 'parameters'
  ) {
    return false;
  }
  return true;
}

export function shouldShowEndpointSchemaWorkspace(input: {
  anyFolderOpen: boolean;
  editorKind: ModelingEditorKind;
  requestBodiesFolderOpen: boolean;
  responsesFolderOpen: boolean;
  requestBodyKey: string | null;
  responseKey: string | null;
  hasWriteRoutes: boolean;
  journeyRouteCount: number;
}): boolean {
  if (!input.anyFolderOpen) {
    return false;
  }
  if (input.editorKind === 'requestBody') {
    return input.requestBodiesFolderOpen && !!input.requestBodyKey && input.hasWriteRoutes;
  }
  if (input.editorKind === 'response') {
    return input.responsesFolderOpen && !!input.responseKey && input.journeyRouteCount > 0;
  }
  return false;
}

export function shouldShowParameterWorkspace(input: {
  anyFolderOpen: boolean;
  parametersFolderOpen: boolean;
  editorKind: ModelingEditorKind;
  hasSelectedParameter: boolean;
}): boolean {
  return (
    input.anyFolderOpen &&
    input.parametersFolderOpen &&
    input.editorKind === 'parameter' &&
    input.hasSelectedParameter
  );
}

export function placeholderTargetFolder(
  section: string | null,
  modelsFolderOpen: boolean,
): ModelingExplorerFolderKey | null {
  if (
    section === 'models' ||
    section === 'requestBodies' ||
    section === 'responses' ||
    section === 'parameters' ||
    section === 'examples' ||
    section === 'errors'
  ) {
    return section;
  }
  if (!modelsFolderOpen) {
    return 'models';
  }
  return null;
}

export function isExplorerFolderEmpty(
  key: ModelingExplorerFolderKey,
  input: {
    modelsCount: number;
    parametersCount: number;
    hasWriteRoutes: boolean;
    journeyRouteCount: number;
  },
): boolean {
  if (key === 'models') {
    return input.modelsCount === 0;
  }
  if (key === 'parameters') {
    return input.parametersCount === 0;
  }
  if (key === 'requestBodies') {
    return !input.hasWriteRoutes;
  }
  if (key === 'responses') {
    return input.journeyRouteCount === 0;
  }
  return true;
}

export function resolvePlaceholderFolderAction(input: {
  showModelWorkspace: boolean;
  showEndpointSchemaWorkspace: boolean;
  showParameterWorkspace: boolean;
  section: string | null;
  folderOpen: Record<ModelingExplorerFolderKey, boolean>;
  modelsCount: number;
  parametersCount: number;
  hasWriteRoutes: boolean;
  journeyRouteCount: number;
}): ModelingPlaceholderFolderAction | null {
  if (
    input.showModelWorkspace ||
    input.showEndpointSchemaWorkspace ||
    input.showParameterWorkspace
  ) {
    return null;
  }

  const key = placeholderTargetFolder(input.section, input.folderOpen.models);
  if (!key) {
    return null;
  }

  const label = EXPLORER_FOLDER_LABELS[key];
  const isOpen = input.folderOpen[key];
  if (!isOpen) {
    return { mode: 'open', key, label };
  }

  if (
    isExplorerFolderEmpty(key, {
      modelsCount: input.modelsCount,
      parametersCount: input.parametersCount,
      hasWriteRoutes: input.hasWriteRoutes,
      journeyRouteCount: input.journeyRouteCount,
    })
  ) {
    return {
      mode: 'close',
      key,
      label,
      goToPaths:
        (key === 'requestBodies' || key === 'responses') && input.journeyRouteCount === 0,
    };
  }

  return null;
}

export function routeKeyFromParts(method: string, path: string): string {
  return endpointKeyFromParts(method, path);
}

export function isValidJourneyRouteKey(key: string, routes: ModelingJourneyRoute[]): boolean {
  return routes.some((route) => routeKeyFromParts(route.method, route.path) === key);
}

export function isValidRequestBodyRouteKey(
  key: string,
  routes: ModelingJourneyRoute[],
): boolean {
  const [method] = key.split(':');
  if (!REQUEST_BODY_METHODS.has(method.toUpperCase())) {
    return false;
  }
  return isValidJourneyRouteKey(key, routes);
}

export function firstWriteRouteKey(routes: ModelingJourneyRoute[]): string | null {
  const route = routes.find((item) => REQUEST_BODY_METHODS.has(item.method.toUpperCase()));
  return route ? routeKeyFromParts(route.method, route.path) : null;
}

export function firstJourneyRouteKey(routes: ModelingJourneyRoute[]): string | null {
  const route = routes[0];
  return route ? routeKeyFromParts(route.method, route.path) : null;
}

export function setSchemaTreeExpandedForContext(
  expanded: WritableSignal<Record<ModelingSchemaTreeContext, boolean>>,
  context: ModelingSchemaTreeContext,
  value: boolean,
): void {
  expanded.update((state) => ({
    ...state,
    [context]: value,
  }));
}

export function selectModelingModel(host: ModelingExplorerHost, id: string): void {
  host.closeDetailModal();
  setSchemaTreeExpandedForContext(host.schemaTreeExpandedByContext, 'model', true);
  host.selectedModelId.set(id);
  host.selectedFieldId.set(null);
  host.selectedRequestBodyKey.set(null);
  host.selectedResponseKey.set(null);
  host.selectedParameterId.set(null);
  host.editorKind.set('model');
  host.activeExplorerSection.set(null);
  host.explorerFolderOpen.update((state) => ({ ...state, models: true }));
}

export function selectModelingRequestBodyRoute(host: ModelingExplorerHost, key: string): void {
  if (!key || !isValidRequestBodyRouteKey(key, host.journeyRoutes())) {
    return;
  }
  host.closeDetailModal();
  setSchemaTreeExpandedForContext(host.schemaTreeExpandedByContext, 'requestBody', true);
  host.selectedRequestBodyKey.set(key);
  host.selectedResponseKey.set(null);
  host.selectedParameterId.set(null);
  host.selectedModelId.set(null);
  host.selectedFieldId.set(null);
  host.editorKind.set('requestBody');
  host.activeExplorerSection.set('requestBodies');
  host.explorerFolderOpen.update((state) => ({ ...state, requestBodies: true }));
  host.modelingRequestBodies.update((doc) =>
    hydrateAndEnsureRequestBodySchema(doc, host.pathsSnapshot(), key),
  );
  host.bumpSave();
}

export function selectModelingResponseRoute(host: ModelingExplorerHost, key: string): void {
  if (!key || !isValidJourneyRouteKey(key, host.journeyRoutes())) {
    return;
  }
  host.closeDetailModal();
  setSchemaTreeExpandedForContext(host.schemaTreeExpandedByContext, 'response', true);
  host.selectedResponseKey.set(key);
  host.selectedRequestBodyKey.set(null);
  host.selectedParameterId.set(null);
  host.selectedModelId.set(null);
  host.selectedFieldId.set(null);
  host.editorKind.set('response');
  host.activeExplorerSection.set('responses');
  host.explorerFolderOpen.update((state) => ({ ...state, responses: true }));
  host.modelingResponses.update((doc) =>
    hydrateAndEnsureResponseSchema(doc, host.pathsSnapshot(), key),
  );
  host.bumpSave();
}

export function selectModelingParameter(host: ModelingExplorerHost, id: string): void {
  if (host.selectedParameterId() !== id) {
    host.closeDetailModal();
  }
  host.selectedParameterId.set(id);
  host.selectedRequestBodyKey.set(null);
  host.selectedResponseKey.set(null);
  host.selectedModelId.set(null);
  host.selectedFieldId.set(null);
  host.editorKind.set('parameter');
  host.activeExplorerSection.set('parameters');
  host.explorerFolderOpen.update((state) => ({ ...state, parameters: true }));
}

export function openPlaceholderFolder(
  host: ModelingExplorerHost,
  key: ModelingExplorerFolderKey,
): void {
  if (!host.explorerFolderOpen()[key]) {
    toggleExplorerFolder(host, key);
  }

  if (key === 'models' && host.models().length > 0) {
    const modelId =
      host.selectedModelId() && host.models().some((model) => model.id === host.selectedModelId())
        ? host.selectedModelId()!
        : host.models()[0].id;
    host.selectModel(modelId);
    return;
  }

  if (key === 'parameters' && host.modelingParameters().parameters.length > 0) {
    const paramId =
      host.selectedParameterId() &&
      host.modelingParameters().parameters.some((param) => param.id === host.selectedParameterId())
        ? host.selectedParameterId()!
        : host.modelingParameters().parameters[0].id;
    host.selectParameter(paramId);
  }
}

export function closePlaceholderFolder(
  host: ModelingExplorerHost,
  key: ModelingExplorerFolderKey,
): void {
  if (host.explorerFolderOpen()[key]) {
    toggleExplorerFolder(host, key);
  }
}

export function toggleExplorerFolder(
  host: ModelingExplorerHost,
  key: ModelingExplorerFolderKey,
): void {
  const wasOpen = host.explorerFolderOpen()[key];
  host.explorerFolderOpen.update((state) => ({ ...state, [key]: !state[key] }));
  const isOpen = !wasOpen;

  host.closeDetailModal();

  if (!isOpen) {
    onExplorerFolderClosed(host, key);
    return;
  }

  onExplorerFolderOpened(host, key);
}

export function applyDefaultFocusFromFirstOpenFolder(host: ModelingExplorerHost): void {
  const open = host.explorerFolderOpen();
  if (open.models) {
    host.editorKind.set('model');
    return;
  }
  if (open.parameters) {
    host.editorKind.set('parameter');
    return;
  }
  if (open.requestBodies) {
    host.editorKind.set(host.hasWriteRoutes() ? 'requestBody' : 'model');
    return;
  }
  if (open.responses) {
    host.editorKind.set(host.journeyRoutes().length > 0 ? 'response' : 'model');
    return;
  }
  host.editorKind.set('model');
}

export function reconcileRouteSelectionsAfterPathsChange(host: ModelingExplorerHost): void {
  const requestBodyKey = host.selectedRequestBodyKey();
  if (requestBodyKey && !isValidRequestBodyRouteKey(requestBodyKey, host.journeyRoutes())) {
    host.selectedRequestBodyKey.set(null);
    if (host.editorKind() === 'requestBody') {
      host.editorKind.set('model');
    }
  }

  const responseKey = host.selectedResponseKey();
  if (responseKey && !isValidJourneyRouteKey(responseKey, host.journeyRoutes())) {
    host.selectedResponseKey.set(null);
    if (host.editorKind() === 'response') {
      host.editorKind.set('model');
    }
  }
}

export function applyModelingDeepLink(
  host: ModelingExplorerHost,
  query: { focus: string | null; endpoint: string | null; ref: string | null },
): void {
  if (query.focus === 'model' && query.ref) {
    const modelId = findModelIdByDeepLinkRef(host.models(), query.ref);
    if (modelId) {
      host.selectModel(modelId);
      return;
    }
  }

  if (
    query.focus === 'requestBody' &&
    query.endpoint &&
    isValidRequestBodyRouteKey(query.endpoint, host.journeyRoutes())
  ) {
    host.selectRequestBodyRoute(query.endpoint);
    return;
  }

  if (
    query.focus === 'response' &&
    query.endpoint &&
    isValidJourneyRouteKey(query.endpoint, host.journeyRoutes())
  ) {
    host.selectResponseRoute(query.endpoint);
  }
}

function onExplorerFolderClosed(host: ModelingExplorerHost, key: ModelingExplorerFolderKey): void {
  if (key === 'requestBodies' && host.editorKind() === 'requestBody') {
    host.selectedRequestBodyKey.set(null);
  }
  if (key === 'responses' && host.editorKind() === 'response') {
    host.selectedResponseKey.set(null);
  }
  if (key === 'parameters' && host.editorKind() === 'parameter') {
    host.selectedParameterId.set(null);
  }

  if (host.activeExplorerSection() === key) {
    host.activeExplorerSection.set(null);
  }

  if (!host.anyExplorerFolderOpen()) {
    host.activeExplorerSection.set(null);
    return;
  }

  if (
    (host.editorKind() === 'requestBody' && !host.explorerFolderOpen().requestBodies) ||
    (host.editorKind() === 'response' && !host.explorerFolderOpen().responses) ||
    (host.editorKind() === 'parameter' && !host.explorerFolderOpen().parameters) ||
    (host.editorKind() === 'model' && !host.explorerFolderOpen().models)
  ) {
    applyDefaultFocusFromFirstOpenFolder(host);
  }
}

function onExplorerFolderOpened(host: ModelingExplorerHost, key: ModelingExplorerFolderKey): void {
  if (key === 'models') {
    host.selectedRequestBodyKey.set(null);
    host.selectedResponseKey.set(null);
    host.selectedParameterId.set(null);
    host.activeExplorerSection.set(null);
    if (host.models().length > 0) {
      const modelId =
        host.selectedModelId() && host.models().some((model) => model.id === host.selectedModelId())
          ? host.selectedModelId()!
          : host.models()[0].id;
      host.selectModel(modelId);
      return;
    }
    host.editorKind.set('model');
    return;
  }

  if (key === 'parameters') {
    host.activeExplorerSection.set('parameters');
    if (host.modelingParameters().parameters.length > 0) {
      const paramId =
        host.selectedParameterId() &&
        host.modelingParameters().parameters.some((param) => param.id === host.selectedParameterId())
          ? host.selectedParameterId()!
          : host.modelingParameters().parameters[0].id;
      host.selectParameter(paramId);
      return;
    }
    host.selectedRequestBodyKey.set(null);
    host.selectedResponseKey.set(null);
    host.selectedModelId.set(null);
    host.selectedFieldId.set(null);
    host.editorKind.set('parameter');
    return;
  }

  if (key === 'requestBodies') {
    host.activeExplorerSection.set('requestBodies');
    if (!host.hasWriteRoutes()) {
      host.selectedRequestBodyKey.set(null);
      host.selectedModelId.set(null);
      host.selectedParameterId.set(null);
      host.selectedResponseKey.set(null);
      host.selectedFieldId.set(null);
      host.editorKind.set('model');
      return;
    }

    const currentKey = host.selectedRequestBodyKey();
    if (!currentKey || !isValidRequestBodyRouteKey(currentKey, host.journeyRoutes())) {
      const firstKey = firstWriteRouteKey(host.journeyRoutes());
      if (firstKey) {
        host.selectRequestBodyRoute(firstKey);
      }
      return;
    }

    host.selectedModelId.set(null);
    host.selectedParameterId.set(null);
    host.selectedResponseKey.set(null);
    host.selectedFieldId.set(null);
    host.editorKind.set('requestBody');
    return;
  }

  if (key === 'responses') {
    host.activeExplorerSection.set('responses');
    if (host.journeyRoutes().length === 0) {
      host.selectedResponseKey.set(null);
      host.selectedModelId.set(null);
      host.selectedParameterId.set(null);
      host.selectedRequestBodyKey.set(null);
      host.selectedFieldId.set(null);
      host.editorKind.set('model');
      return;
    }

    const currentKey = host.selectedResponseKey();
    if (!currentKey || !isValidJourneyRouteKey(currentKey, host.journeyRoutes())) {
      const firstKey = firstJourneyRouteKey(host.journeyRoutes());
      if (firstKey) {
        host.selectResponseRoute(firstKey);
      }
      return;
    }

    host.selectedModelId.set(null);
    host.selectedParameterId.set(null);
    host.selectedRequestBodyKey.set(null);
    host.selectedFieldId.set(null);
    host.editorKind.set('response');
    return;
  }

  host.activeExplorerSection.set(key);
  host.editorKind.set('model');
}
