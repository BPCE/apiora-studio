import { signal } from '@angular/core';
import { buildSchemaFromModel, tryParseModelFromSchema } from '@apiora/studio-spec';
import { describe, expect, it, vi } from 'vitest';

import { ModelingFieldDetailModalService } from '../../components/modeling-field-detail-modal/modeling-field-detail-modal.service';
import { openModelingRootDetails } from './project-modeling-actions.util';

const EMAIL = { type: 'string', format: 'test', description: 'Original description' };
function createHost(schema: Record<string, unknown> = EMAIL) {
  const model = tryParseModelFromSchema('Email', schema);
  if (!model) throw new Error('Missing root model');
  return {
    models: signal([model]),
    selectedModelId: signal<string | null>(model.id),
    specVersion: signal('3.0.2'),
    bumpSave: vi.fn(),
  };
}

describe('reusable schema detail edits', () => {
  it('does not save an unchanged or canceled root draft', () => {
    const host = createHost();
    const modal = new ModelingFieldDetailModalService();
    openModelingRootDetails(host, modal);
    modal.save();
    openModelingRootDetails(host, modal);
    modal.patchField({ format: 'Draft:Format' });
    modal.close();
    expect(host.bumpSave).not.toHaveBeenCalled();
    expect(host.models().map(buildSchemaFromModel)).toEqual([EMAIL]);
  });

  it('merges a format edit into the latest root metadata instead of restoring an old draft', () => {
    const host = createHost();
    const modal = new ModelingFieldDetailModalService();
    openModelingRootDetails(host, modal);
    modal.patchField({ format: 'Vendor:Format' });
    host.models.update((models) =>
      models.map((model) => ({
        ...model,
        schemaExtras: { description: 'Concurrent description' },
        fields: model.fields.map((field) => ({ ...field, description: 'Concurrent description' })),
      })),
    );
    modal.save();
    expect(host.bumpSave).toHaveBeenCalledTimes(1);
    expect(host.models().map(buildSchemaFromModel)).toEqual([
      { ...EMAIL, format: 'Vendor:Format', description: 'Concurrent description' },
    ]);
  });

  it.each(['selection', 'type', 'reference'] as const)(
    'rejects a root draft after a concurrent %s change',
    (change) => {
      const host = createHost({ $ref: '#/components/schemas/EmailValue' });
      const modal = new ModelingFieldDetailModalService();
      openModelingRootDetails(host, modal);
      modal.patchField({ schemaRef: '#/components/schemas/DraftValue' });
      if (change === 'selection') {
        host.selectedModelId.set(null);
      } else {
        host.models.update((models) =>
          models.map((model) =>
            change === 'type'
              ? {
                  ...model,
                  type: 'string',
                  fields: model.fields.map((field) => ({ ...field, type: 'string' })),
                }
              : {
                  ...model,
                  fields: model.fields.map((field) => ({
                    ...field,
                    schemaRef: '#/components/schemas/ConcurrentValue',
                  })),
                },
          ),
        );
      }
      const before = host.models();
      modal.save();
      expect(host.bumpSave).not.toHaveBeenCalled();
      expect(host.models()).toBe(before);
    },
  );
});
