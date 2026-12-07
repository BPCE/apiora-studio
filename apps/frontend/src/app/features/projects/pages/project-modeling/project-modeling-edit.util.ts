import { mutateModelingYaml, type ModelingEditContext } from '@apiora/studio-spec';
import type { ProjectSpecSessionService } from '../../services/project-spec-session.service';

/** Commit the domain mutation atomically; Angular owns only session publication. */
export function commitModelingEdit(
  session: ProjectSpecSessionService,
  projectId: string,
  exportYaml: string,
  persistedYaml: string,
  context: ModelingEditContext,
  onRefused?: (message: string) => void,
): boolean {
  const entry = session.get(projectId);
  if (!entry) return false;
  const result = mutateModelingYaml(entry, exportYaml, persistedYaml, context, onRefused);
  if (!result) return false;
  session.set(projectId, { ...entry, ...result, exportLocked: true, origin: 'form' });
  return true;
}
