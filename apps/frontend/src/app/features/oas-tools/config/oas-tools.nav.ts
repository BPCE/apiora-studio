export const OAS_TOOLS_PATHS = {
  diff: '/workspace/oas/diff',
  check: '/workspace/oas/check',
  edit: '/workspace/oas/edit',
} as const;

export type OasToolId = keyof typeof OAS_TOOLS_PATHS;
