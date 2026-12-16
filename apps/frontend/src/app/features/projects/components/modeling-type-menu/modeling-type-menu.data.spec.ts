import { schemaSlotTypeMenuItems } from './modeling-type-menu.data';

describe('schema slot type choices', () => {
  it('offers anonymous nested schemas and references for OAS 3', () => {
    expect(schemaSlotTypeMenuItems('3.1.0').map((item) => item.type)).toEqual(
      expect.arrayContaining(['model', 'object', 'array', 'allOf', 'oneOf', 'anyOf']),
    );
  });

  it('excludes oneOf and anyOf when editing Swagger 2', () => {
    const types = schemaSlotTypeMenuItems('2.0').map((item) => item.type);
    expect(types).toContain('allOf');
    expect(types).not.toContain('oneOf');
    expect(types).not.toContain('anyOf');
  });
});
