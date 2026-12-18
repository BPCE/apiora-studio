/** Stable selectors for project journey e2e. */
export const selectors = {
  infoTitle: '#api-title',
  infoDescription: '#api-description',
  infoVersion: '#api-version',
  needsWhos: '#needs-whos',
  codeTab: 'button:has-text("Code Editor")',
  formTab: 'button:has-text("API Info")',
  exportButton: 'button:has-text("Export")',
  swaggerRoot:
    '.swagger-preview:not(:has(.swagger-preview__freeze.is-active)) .swagger-preview__host .swagger-ui',
  aceEditor: '.ace_editor',
  aceTextInput: '.ace_text-input',
  stepNavNeeds: 'a.apiora-step-nav-link:has-text("Needs")',
  stepNavInfo: 'a.apiora-step-nav-link:has-text("Info")',
  stepNavPaths: 'a.apiora-step-nav-link:has-text("Paths")',
  stepNavModeling: 'a.apiora-step-nav-link:has-text("Modeling")',
  stepNavSecurity: 'a.apiora-step-nav-link:has-text("Security")',
  stepNavEndpoints: 'a.apiora-step-nav-link:has-text("Endpoints")',
  pathsForm: '.project-paths__form',
  modelingRoot: '.project-modeling',
  securityRoot: '.project-security, app-project-security-page',
  endpointsRoot: '.project-endpoints, app-project-endpoints-page',
} as const;
