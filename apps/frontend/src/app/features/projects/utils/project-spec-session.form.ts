import { patchFormSource, type FormChange } from '@apiora/studio-spec';
import type { ProjectSpecSessionService } from '../services/project-spec-session.service';
import { sessionCandidate } from './project-spec-session.hydrate';
import { EMPTY_OPENAPI_YAML } from './project-spec-session.parse';

export function applyFormChanges(
  session: ProjectSpecSessionService,
  id: string,
  changes: FormChange[],
): boolean {
  const entry = session.get(id);
  if (!entry || session.recoveryDraft(id)) return false;
  try {
    const source = sessionCandidate(entry) || EMPTY_OPENAPI_YAML;
    const { yamlDocument, ...next } = patchFormSource(source, changes);
    if (next.persistedYaml === entry.persistedYaml) return true;
    return session.commitModelingDocument(
      id,
      entry,
      { ...entry, ...next, origin: 'form', exportLocked: true },
      yamlDocument,
    );
  } catch {
    return false;
  }
}
