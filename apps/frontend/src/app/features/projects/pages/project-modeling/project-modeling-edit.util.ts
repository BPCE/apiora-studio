import {
  mutateModelingYaml,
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
    session.getModelingDocument(projectId) ?? undefined,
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
