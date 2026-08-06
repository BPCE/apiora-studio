/** Debounce when applying valid YAML edits from Code Editor to the form/spec. */
export const PROJECT_STEP_CODE_PARSE_DEBOUNCE_MS = 280;

/** Debounce when refreshing Code Editor text after form edits. */
export const PROJECT_STEP_CODE_FORM_SYNC_DEBOUNCE_MS = 300;

export const PROJECT_STEP_CODE_CONSOLE_HEIGHT_KEY = {
  info: 'Apiora-info-code-console-height-v1',
  needs: 'Apiora-needs-code-console-height-v1',
  paths: 'Apiora-paths-code-console-height-v1',
  modeling: 'Apiora-modeling-code-console-height-v1',
  security: 'Apiora-security-code-console-height-v1',
  endpoints: 'Apiora-endpoints-code-console-height-v1',
} as const;
