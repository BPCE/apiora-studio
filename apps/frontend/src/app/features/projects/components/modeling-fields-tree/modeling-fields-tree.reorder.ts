import type { ModelingField, ModelingModelType } from '@apiora/studio-spec';

import type { ModelingYamlPath } from '../../utils/modeling-yaml-order';
import type { ModelingReorder } from '../modeling-reorder/modeling-reorder.directive';

export interface ModelingFieldsReorder extends ModelingReorder {
  parentId: string | null;
}

/** Resolve stable field IDs to a schema collection, never following model references. */
export function resolveModelingFieldOrder(
  fields: ModelingField[],
  type: ModelingModelType,
  event: ModelingFieldsReorder,
): {
  path: ModelingYamlPath;
  from: string | number;
  to: string | number;
  fields: ModelingField[];
} | null {
  function visit(
    siblings: ModelingField[],
    parentType: string,
    parentId: string | null,
    path: ModelingYamlPath,
  ): ReturnType<typeof resolveModelingFieldOrder> {
    const collectionPath = [...path, parentType === 'object' ? 'properties' : parentType];
    if (parentId === event.parentId) {
      if (parentType === 'array') return null;
      const from = siblings.findIndex((field) => field.id === event.from);
      const to = siblings.findIndex((field) => field.id === event.to);
      if (from < 0 || to < 0 || from === to) return null;
      const source = siblings[from];
      const target = siblings[to];
      if (!source || !target) return null;
      const next = [...siblings];
      next.splice(to, 0, ...next.splice(from, 1));
      return {
        path: collectionPath,
        from: parentType === 'object' ? source.name : from,
        to: parentType === 'object' ? target.name : to,
        fields: next,
      };
    }
    for (let index = 0; index < siblings.length; index += 1) {
      const field = siblings[index];
      if (!field?.children || field.type === 'model') continue;
      const fieldPath =
        parentType === 'array'
          ? [...path, 'items']
          : [...collectionPath, parentType === 'object' ? field.name : index];
      const nested = visit(field.children, field.type, field.id, fieldPath);
      if (nested) {
        return {
          ...nested,
          fields: siblings.map((sibling) =>
            sibling.id === field.id ? { ...sibling, children: nested.fields } : sibling,
          ),
        };
      }
    }
    return null;
  }
  return visit(fields, type, null, []);
}
