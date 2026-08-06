/**
 * Resolves the API title shown in studio forms when PostgreSQL `projects.title`
 * and OpenAPI `info.title` drift (e.g. another tab autosaved a stale info snapshot).
 */
export function resolveOpenApiInfoTitle(
  projectTitle: string,
  yamlInfoTitle: string,
): string {
  const dbTitle = projectTitle.trim();
  const yamlTitle = yamlInfoTitle.trim();

  if (!dbTitle) {
    return yamlTitle;
  }
  if (!yamlTitle) {
    return dbTitle;
  }
  if (yamlTitle !== dbTitle) {
    return dbTitle;
  }
  return yamlTitle;
}
