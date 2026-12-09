export interface ModelingTypeMenuItem {
  type: string;
  icon: string;
  iconTone: string;
  labelTone: string;
}

export const MODELING_FIELD_TYPE_MENU_ITEMS: ModelingTypeMenuItem[] = [
  {
    type: 'string',
    icon: 'ph-text-aa',
    iconTone: 'modeling-type-menu__tone--green',
    labelTone: 'modeling-type-menu__label--green',
  },
  {
    type: 'integer',
    icon: 'ph-hash',
    iconTone: 'modeling-type-menu__tone--yellow',
    labelTone: 'modeling-type-menu__label--yellow',
  },
  {
    type: 'number',
    icon: 'ph-number-square-one',
    iconTone: 'modeling-type-menu__tone--orange',
    labelTone: 'modeling-type-menu__label--orange',
  },
  {
    type: 'boolean',
    icon: 'ph-toggle-left',
    iconTone: 'modeling-type-menu__tone--purple',
    labelTone: 'modeling-type-menu__label--purple',
  },
  {
    type: 'object',
    icon: 'ph-brackets-curly',
    iconTone: 'modeling-type-menu__tone--red',
    labelTone: 'modeling-type-menu__label--red',
  },
  {
    type: 'array',
    icon: 'ph-brackets-square',
    iconTone: 'modeling-type-menu__tone--blue',
    labelTone: 'modeling-type-menu__label--blue',
  },
  {
    type: 'model',
    icon: 'ph-database',
    iconTone: 'modeling-type-menu__tone--cyan',
    labelTone: 'modeling-type-menu__label--cyan',
  },
  {
    type: 'allOf',
    icon: 'ph-intersect',
    iconTone: 'modeling-type-menu__tone--indigo',
    labelTone: 'modeling-type-menu__label--indigo',
  },
  {
    type: 'oneOf',
    icon: 'ph-circle-half',
    iconTone: 'modeling-type-menu__tone--teal',
    labelTone: 'modeling-type-menu__label--teal',
  },
  {
    type: 'anyOf',
    icon: 'ph-circles-three',
    iconTone: 'modeling-type-menu__tone--amber',
    labelTone: 'modeling-type-menu__label--amber',
  },
];

/** Reusable parameters: primitive types only. */
export const MODELING_PARAMETER_TYPE_MENU_ITEMS: ModelingTypeMenuItem[] =
  MODELING_FIELD_TYPE_MENU_ITEMS.slice(0, 4);

const SCHEMA_SLOT_MODEL_ITEM: ModelingTypeMenuItem = {
  type: 'model',
  icon: 'ph-database',
  iconTone: 'modeling-type-menu__tone--cyan',
  labelTone: 'modeling-type-menu__label--cyan',
};

/** Anonymous schema slots support every schema type, including nested compositions. */
export function schemaSlotTypeMenuItems(specVersion = '3.0.3'): ModelingTypeMenuItem[] {
  return modelingTypeMenuItemsForSpec(MODELING_FIELD_TYPE_MENU_ITEMS, specVersion);
}

export function modelingTypeMenuItemsForSpec(
  items: ModelingTypeMenuItem[],
  specVersion: string,
): ModelingTypeMenuItem[] {
  return items.filter(
    (item) => !specVersion.startsWith('2') || !['oneOf', 'anyOf'].includes(item.type),
  );
}

export const MODELING_MODEL_TYPE_MENU_ITEMS: ModelingTypeMenuItem[] = [
  ...MODELING_FIELD_TYPE_MENU_ITEMS.slice(0, 4),
  {
    type: 'object',
    icon: 'ph-brackets-curly',
    iconTone: 'modeling-type-menu__tone--red',
    labelTone: 'modeling-type-menu__label--red',
  },
  {
    type: 'allOf',
    icon: 'ph-intersect',
    iconTone: 'modeling-type-menu__tone--indigo',
    labelTone: 'modeling-type-menu__label--indigo',
  },
  {
    type: 'oneOf',
    icon: 'ph-circle-half',
    iconTone: 'modeling-type-menu__tone--teal',
    labelTone: 'modeling-type-menu__label--teal',
  },
  {
    type: 'anyOf',
    icon: 'ph-circles-three',
    iconTone: 'modeling-type-menu__tone--amber',
    labelTone: 'modeling-type-menu__label--amber',
  },
];

/** Request body / response root schema: reuse a model ($ref) or inline composition. */
export const MODELING_ENDPOINT_SCHEMA_TYPE_MENU_ITEMS: ModelingTypeMenuItem[] = [
  SCHEMA_SLOT_MODEL_ITEM,
  ...MODELING_MODEL_TYPE_MENU_ITEMS,
];
