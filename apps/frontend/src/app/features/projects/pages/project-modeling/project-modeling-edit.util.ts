import {
  mutateModelingYaml,
  ModelingYamlDocument,
  mergeModelingStudioYaml,
  type OpenApiDocument,
  type ModelingEditContext,
} from '@apiora/studio-spec';
import type { ProjectSpecSessionService } from '../../services/project-spec-session.service';

/** Commit the domain mutation atomically; Angular owns only session publication. */
export function commitModelingEdit(
  session: ProjectSpecSessionService,
  projectId: string,
  exportYaml: string | OpenApiDocument,
  persistedYaml: string,
  context: ModelingEditContext,
  onRefused?: (message: string) => void,
): boolean {
  const entry = session.get(projectId);
  if (!entry) return false;
  const result = mutateModelingYaml(
    entry,
    exportYaml,
    persistedYaml,
    context,
    onRefused,
    getModelingSessionDocument(session, projectId) ?? undefined,
  );
  if (!result) return false;
  const { yamlDocument, ...updated } = result;
  return session.commitModelingDocument(
    projectId,
    entry,
    { ...entry, ...updated, exportLocked: true, origin: 'form' },
    yamlDocument,
  );
}

/** Keep YAML construction inside the lazy Modeling feature; the root session holds only derived data. */
export function getModelingSessionDocument(
  session: ProjectSpecSessionService,
  projectId: string,
): ModelingYamlDocument | null {
  return session.getModelingDocument(projectId, (entry) =>
    ModelingYamlDocument.parse(mergeModelingStudioYaml(entry.exportYaml, entry.persistedYaml)),
  );
}
