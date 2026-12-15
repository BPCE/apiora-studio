import type { Signal, WritableSignal } from '@angular/core';

import type { ToastService } from '@apiora/angular-ui';

import {
  clearModelingSchemaRefsInEndpointSchemasDoc,
  isLeafModelingModelType,
  modelingSchemaReferencePaths,
  createEmptyModelingParameter,
  createNewModelingModel,
  normalizeModelingParameter,
  renameModelingSchemaRefsInEndpointSchemasDoc,
  type ModelingEndpointSchemaDoc,
  type ModelingField,
  type ModelingModel,
  type ModelingParameter,
} from '@apiora/studio-spec';

import type { ModelingFieldDetailModalService } from '../../components/modeling-field-detail-modal/modeling-field-detail-modal.service';
import type { ModelingSchemaRefPickerService } from '../../components/modeling-schema-ref-picker/modeling-schema-ref-picker.service';
import {
  MODELING_ENDPOINT_SCHEMA_TYPE_MENU_ITEMS,
  MODELING_MODEL_TYPE_MENU_ITEMS,
  modelingTypeMenuItemsForSpec,
} from '../../components/modeling-type-menu/modeling-type-menu.data';
import type { ModelingTypeMenuService } from '../../components/modeling-type-menu/modeling-type-menu.service';
import { prependModelingModel, type ModelingOrderHost } from './project-modeling-order.util';
import { nextNumericModelName, nextNumericParameterName } from './project-modeling-display.util';
import {
  endpointSchemaPatchForMenuType,
  normalizeEndpointSchemaFields,
  patchEndpointSchemaDoc,
  selectedEndpointSchemaKey,
} from './project-modeling-endpoint-schemas.util';
import { type ModelingExplorerHost } from './project-modeling-explorer.util';
import {
  applyDeletedModel,
  applyModelDescription,
  applyModelExemple,
  applyModelFields,
  applyModelShared,
  applyModelType,
  applyRenamedModel,
} from './project-modeling-models.util';

export type ModelingActionsHost = ModelingExplorerHost &
  Pick<ModelingOrderHost, 'specSession' | 'projectId'> & {
    specVersion: Signal<string>;
    toast: ToastService;
    modelExplorerSearchQuery: WritableSignal<string>;
    deleteModelTargetId: WritableSignal<string | null>;
    deleteModelModalOpen: WritableSignal<boolean>;
    selectedEndpointSchema: Signal<ModelingEndpointSchemaDoc | null>;
    endpointSchemaResolvedModel: Signal<ModelingModel | null>;
    typeMenu: ModelingTypeMenuService;
    schemaRefPicker: ModelingSchemaRefPickerService;
  };

export function addModelingParameter(host: ModelingActionsHost): void {
  const param = createEmptyModelingParameter();
  param.name = nextNumericParameterName(host.modelingParameters().parameters);
  host.modelingParameters.update((doc) => ({
    ...doc,
    parameters: [...doc.parameters, param],
  }));
  host.selectParameter(param.id);
  host.bumpSave();
}

export function removeModelingParameter(host: ModelingActionsHost, id: string): void {
  host.modelingParameters.update((doc) => ({
    ...doc,
    parameters: doc.parameters.filter((param) => param.id !== id),
  }));
  if (host.selectedParameterId() === id) {
    const next = host.modelingParameters().parameters[0];
    if (next) {
      host.selectParameter(next.id);
    } else {
      host.selectedParameterId.set(null);
      host.editorKind.set('parameter');
    }
  }
  host.bumpSave();
}

export function updateModelingParameter(
  host: ModelingActionsHost,
  id: string,
  patch: Partial<ModelingParameter>,
): void {
  host.modelingParameters.update((doc) => ({
    ...doc,
    parameters: doc.parameters.map((param) =>
      param.id === id ? normalizeModelingParameter({ ...param, ...patch }) : param,
    ),
  }));
  host.bumpSave();
}

export function patchSelectedEndpointSchema(
  host: ModelingActionsHost,
  patch: Partial<ModelingEndpointSchemaDoc>,
  persist = true,
): void {
  const kind = host.editorKind();
  const key = selectedEndpointSchemaKey(
    kind,
    host.selectedRequestBodyKey(),
    host.selectedResponseKey(),
  );
  if (!key) {
    return;
  }
  if (kind === 'requestBody') {
    host.modelingRequestBodies.update((doc) => patchEndpointSchemaDoc(doc, key, patch));
  } else if (kind === 'response') {
    host.modelingResponses.update((doc) => patchEndpointSchemaDoc(doc, key, patch));
  }
  if (persist) host.bumpSave();
}

export function openEndpointSchemaRefPicker(host: ModelingActionsHost): void {
  const schema = host.selectedEndpointSchema();
  if (!schema) {
    return;
  }
  host.schemaRefPicker.open('endpoint-schema-root', schema.schemaRef, (ref) => {
    patchSelectedEndpointSchema(host, { sourceMode: 'ref', schemaRef: ref, fields: [] });
  });
}

export function openEndpointSchemaTypeMenu(host: ModelingActionsHost, event: MouseEvent): void {
  event.stopPropagation();
  const anchor = event.currentTarget;
  if (!(anchor instanceof HTMLElement)) {
    return;
  }
  host.typeMenu.open(
    anchor,
    modelingTypeMenuItemsForSpec(MODELING_ENDPOINT_SCHEMA_TYPE_MENU_ITEMS, host.specVersion()),
    'model',
    (type) => {
      const patch = endpointSchemaPatchForMenuType(
        type,
        host.selectedEndpointSchema()?.fields ?? [],
      );
      if (patch === 'open-ref-picker') {
        openEndpointSchemaRefPicker(host);
        return;
      }
      patchSelectedEndpointSchema(host, patch);
    },
  );
}

export function openEndpointReferencedModel(host: ModelingActionsHost): void {
  const resolved = host.endpointSchemaResolvedModel();
  if (!resolved) {
    return;
  }
  host.selectModel(resolved.id);
}

export function addModelingModel(
  host: ModelingActionsHost,
  orderHost: ModelingOrderHost,
): ModelingModel | null {
  const doc = host.specSession.get(host.projectId)?.doc;
  const schemas = doc?.['swagger'] ? doc['definitions'] : doc?.components?.['schemas'];
  const names =
    schemas && typeof schemas === 'object'
      ? Object.keys(schemas).map((name) => ({ name }))
      : host.models();
  const model = createNewModelingModel(nextNumericModelName(names));
  if (!prependModelingModel(orderHost, model)) {
    host.toast.show('Cannot create a model. Check the YAML schema collection.', {
      variant: 'danger',
    });
    return null;
  }
  host.modelExplorerSearchQuery.set('');
  host.selectModel(model.id);
  return model;
}

export function requestDeleteModelingModel(host: ModelingActionsHost, id: string): void {
  host.deleteModelTargetId.set(id);
  host.deleteModelModalOpen.set(true);
}

export function closeDeleteModelingModelModal(host: ModelingActionsHost): void {
  host.deleteModelModalOpen.set(false);
  host.deleteModelTargetId.set(null);
}

export function confirmDeleteModelingModel(host: ModelingActionsHost): void {
  const id = host.deleteModelTargetId();
  if (!id) {
    return;
  }

  const deleted = host.models().find((model) => model.id === id);
  const deletedName = deleted?.name.trim() ?? '';
  const doc = host.specSession.get(host.projectId)?.doc;
  const nativeSchemas = doc?.['swagger'] ? doc['definitions'] : doc?.components?.['schemas'];
  const nativeSchema =
    nativeSchemas && typeof nativeSchemas === 'object'
      ? (nativeSchemas as Record<string, unknown>)[deletedName]
      : undefined;
  if (nativeSchema && /"\$(?:id|anchor|dynamicAnchor)"\s*:/.test(JSON.stringify(nativeSchema))) {
    host.toast.show(
      'This model contains schema identifiers or anchors. Delete it and update references explicitly in Code Editor.',
      { variant: 'danger' },
    );
    closeDeleteModelingModelModal(host);
    return;
  }
  if (
    doc &&
    deletedName &&
    modelingSchemaReferencePaths(doc, deletedName).some((path) => {
      const root = doc['swagger']
        ? ['definitions', deletedName]
        : ['components', 'schemas', deletedName];
      return !root.every((key, index) => path[index] === key);
    })
  ) {
    host.toast.show(
      'This model is referenced by the contract. Update its references in Code Editor before deleting it.',
      { variant: 'danger' },
    );
    closeDeleteModelingModelModal(host);
    return;
  }
  host.models.update((list) => applyDeletedModel(list, id, deletedName));

  if (deletedName) {
    host.modelingRequestBodies.update((doc) =>
      clearModelingSchemaRefsInEndpointSchemasDoc(doc, deletedName),
    );
    host.modelingResponses.update((doc) =>
      clearModelingSchemaRefsInEndpointSchemasDoc(doc, deletedName),
    );
  }

  if (host.selectedModelId() === id) {
    const next = host.models()[0];
    if (next) {
      host.selectModel(next.id);
    } else {
      host.selectedModelId.set(null);
      host.selectedFieldId.set(null);
    }
  }
  closeDeleteModelingModelModal(host);
  host.bumpSave();
}

export function updateModelingModelName(host: ModelingActionsHost, id: string, name: string): void {
  const current = host.models().find((model) => model.id === id);
  const oldName = current?.name.trim() ?? '';
  const newName = name.trim();
  const doc = host.specSession.get(host.projectId)?.doc;
  const schemas = doc?.['swagger'] ? doc['definitions'] : doc?.components?.['schemas'];
  if (
    !newName ||
    (newName !== oldName &&
      schemas &&
      typeof schemas === 'object' &&
      Object.hasOwn(schemas, newName))
  ) {
    host.toast.show('Choose a non-empty, unique model name. Use Delete model to remove a model.', {
      variant: 'danger',
    });
    return;
  }
  host.models.update((list) => applyRenamedModel(list, id, oldName, newName));

  if (oldName && newName && oldName !== newName) {
    host.modelingRequestBodies.update((doc) =>
      renameModelingSchemaRefsInEndpointSchemasDoc(doc, oldName, newName),
    );
    host.modelingResponses.update((doc) =>
      renameModelingSchemaRefsInEndpointSchemasDoc(doc, oldName, newName),
    );
  }

  host.bumpSave({
    kind: 'model',
    ...(oldName && oldName !== newName ? { rename: { from: oldName, to: newName } } : {}),
  });
}

export function setModelingModelShared(host: ModelingActionsHost, shared: boolean): void {
  const id = host.selectedModelId();
  if (!id) {
    return;
  }
  host.models.update((list) => applyModelShared(list, id, shared));
  host.bumpSave();
}

export function updateModelingModelType(host: ModelingActionsHost, type: string): void {
  const id = host.selectedModelId();
  if (!id) {
    return;
  }
  host.models.update((list) => applyModelType(list, id, type));
  host.bumpSave();
}

export function updateModelingModelExemple(host: ModelingActionsHost, exemple: string): void {
  const id = host.selectedModelId();
  if (!id) {
    return;
  }
  host.models.update((list) => applyModelExemple(list, id, exemple));
  host.bumpSave();
}

export function updateModelingModelDescription(
  host: ModelingActionsHost,
  description: string,
): void {
  const id = host.selectedModelId();
  if (!id) {
    return;
  }
  host.models.update((list) => applyModelDescription(list, id, description));
  host.bumpSave();
}

export function updateSelectedModelingModelFields(
  host: Pick<ModelingActionsHost, 'models' | 'selectedModelId' | 'bumpSave'>,
  fields: ModelingField[],
  persist = true,
): void {
  const id = host.selectedModelId();
  if (!id) {
    return;
  }
  host.models.update((list) => applyModelFields(list, id, fields));
  if (persist) host.bumpSave();
}

export function setEndpointSchemaSourceMode(
  host: ModelingActionsHost,
  mode: 'inline' | 'ref',
): void {
  patchSelectedEndpointSchema(host, { sourceMode: mode });
}

export function updateEndpointSchemaFields(
  host: ModelingActionsHost,
  fields: ModelingField[],
  persist = true,
): void {
  patchSelectedEndpointSchema(
    host,
    {
      fields: normalizeEndpointSchemaFields(fields),
      sourceMode: 'inline',
    },
    persist,
  );
}

export function updateEndpointSchemaExemple(host: ModelingActionsHost, exemple: string): void {
  patchSelectedEndpointSchema(host, { exemple });
}

export function updateEndpointSchemaRef(host: ModelingActionsHost, schemaRef: string): void {
  patchSelectedEndpointSchema(host, { sourceMode: 'ref', schemaRef });
}

export function openModelingModelTypeMenu(host: ModelingActionsHost, event: MouseEvent): void {
  event.stopPropagation();
  const anchor = event.currentTarget;
  if (!(anchor instanceof HTMLElement)) {
    return;
  }
  host.typeMenu.open(
    anchor,
    modelingTypeMenuItemsForSpec(MODELING_MODEL_TYPE_MENU_ITEMS, host.specVersion()),
    'model',
    (type) => updateModelingModelType(host, type),
  );
}

/** Edit a reusable primitive/reference through the existing anonymous-schema modal. */
export function openModelingRootDetails(
  host: Pick<ModelingActionsHost, 'models' | 'selectedModelId' | 'specVersion' | 'bumpSave'>,
  modal: ModelingFieldDetailModalService,
): void {
  const model = host.models().find((candidate) => candidate.id === host.selectedModelId());
  const field = model?.fields[0];
  if (!model || !field || !isLeafModelingModelType(model.type)) return;
  modal.openField(
    field,
    (patch) => {
      const current = host.models().find((candidate) => candidate.id === host.selectedModelId());
      const target = current?.fields[0];
      if (
        !current ||
        current.id !== model.id ||
        current.type !== model.type ||
        !target ||
        target.id !== field.id ||
        target.type !== field.type ||
        target.schemaRef !== field.schemaRef
      )
        return;
      updateSelectedModelingModelFields(host, [{ ...target, ...patch }]);
    },
    false,
    host.specVersion(),
  );
}
