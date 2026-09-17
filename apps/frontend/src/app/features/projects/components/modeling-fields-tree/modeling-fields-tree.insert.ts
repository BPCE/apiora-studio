import type { ModelingField, ModelingModelType } from '@apiora/studio-spec';

const CHILD_MARKER = '-child-';

export function insertModelingSiblingAfter(
  fields: ModelingField[],
  fieldId: string,
  sibling: ModelingField,
): { fields: ModelingField[]; siblingFieldId: string } | null {
  const parsed = parseModelingFieldId(fieldId);
  if (!isValidFieldIndex(parsed.index)) {
    return null;
  }

  if (parsed.parentFieldId === null) {
    if (parsed.index >= fields.length) {
      return null;
    }
    const next = [
      ...fields.slice(0, parsed.index + 1),
      sibling,
      ...fields.slice(parsed.index + 1),
    ];
    return { fields: next, siblingFieldId: String(parsed.index + 1) };
  }

  const next = insertChildAt(
    fields,
    parsed.parentFieldId,
    parsed.index + 1,
    sibling,
  );
  if (!next) {
    return null;
  }

  return {
    fields: next,
    siblingFieldId: `${parsed.parentFieldId}${CHILD_MARKER}${parsed.index + 1}`,
  };
}

export function canInsertModelingSibling(
  fields: ModelingField[],
  fieldId: string,
  rootType: ModelingModelType,
): boolean {
  const parsed = parseModelingFieldId(fieldId);
  if (!isValidFieldIndex(parsed.index)) {
    return false;
  }

  if (parsed.parentFieldId === null) {
    return rootType !== 'array' && parsed.index < fields.length;
  }

  const parent = findFieldByFieldId(fields, parsed.parentFieldId);
  if (!parent || parent.type === 'array') {
    return false;
  }

  return parsed.index < (parent.children?.length ?? 0);
}

function isValidFieldIndex(index: number): boolean {
  return Number.isInteger(index) && index >= 0;
}

function parseModelingFieldId(
  fieldId: string,
): { parentFieldId: string | null; index: number } {
  const split = fieldId.lastIndexOf(CHILD_MARKER);
  if (split === -1) {
    return { parentFieldId: null, index: Number.parseInt(fieldId, 10) };
  }

  return {
    parentFieldId: fieldId.slice(0, split),
    index: Number.parseInt(fieldId.slice(split + CHILD_MARKER.length), 10),
  };
}

function insertChildAt(
  fields: ModelingField[],
  parentFieldId: string,
  atIndex: number,
  child: ModelingField,
): ModelingField[] | null {
  let inserted = false;
  const next = fields.map((field, index) => {
    const id = String(index);
    if (id === parentFieldId) {
      const children = [...(field.children ?? [])];
      if (atIndex < 0 || atIndex > children.length) {
        return field;
      }
      children.splice(atIndex, 0, child);
      inserted = true;
      return { ...field, expanded: true, children };
    }

    if (parentFieldId.startsWith(`${id}${CHILD_MARKER}`) && field.children) {
      const nestedParentId = parentFieldId.slice(`${id}${CHILD_MARKER}`.length);
      const nested = insertChildAt(field.children, nestedParentId, atIndex, child);
      if (!nested) {
        return field;
      }
      inserted = true;
      return { ...field, children: nested };
    }

    return field;
  });

  return inserted ? next : null;
}

function findFieldByFieldId(
  fields: ModelingField[],
  fieldId: string,
): ModelingField | null {
  for (let index = 0; index < fields.length; index += 1) {
    const id = String(index);
    if (id === fieldId) {
      return fields[index] ?? null;
    }

    const field = fields[index];
    if (fieldId.startsWith(`${id}${CHILD_MARKER}`) && field?.children) {
      const childId = fieldId.slice(`${id}${CHILD_MARKER}`.length);
      const nested = findFieldByFieldId(field.children, childId);
      if (nested) {
        return nested;
      }
    }
  }

  return null;
}
