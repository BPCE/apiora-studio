import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { ModelingYamlDocument } from '@apiora/studio-spec';
import { parse } from 'yaml';
import { ProjectSpecSessionService } from './project-spec-session.service';
import type { ProjectSpecSessionEntry } from './project-spec-session.service';
import {
  commitModelingEdit,
  getModelingSessionDocument,
} from '../pages/project-modeling/project-modeling-edit.util';

const PROJECT_ID = randomUUID();
const OTHER_PROJECT_ID = randomUUID();
const SOURCE = `openapi: 3.1.0
info: { title: Customer API, version: 1.0.0 }
paths: {}
components:
  schemas:
    Customer: { type: object, description: Initial }
`;
function entry(yaml = SOURCE): ProjectSpecSessionEntry {
  return {
    doc: parse(yaml),
    exportYaml: yaml,
    persistedYaml: yaml,
    origin: 'code',
    exportLocked: true,
  };
}

describe('local-draft-bound Modeling AST', () => {
  it('reuses the committed AST for successive unsaved drafts and invalidates on external writers', () => {
    const session = new ProjectSpecSessionService();
    session.set(PROJECT_ID, entry());
    const initial = getModelingSessionDocument(session, PROJECT_ID);
    expect(getModelingSessionDocument(session, PROJECT_ID)).toBe(initial);
    const changed = SOURCE.replace('Initial', 'Changed');
    expect(commitModelingEdit(session, PROJECT_ID, changed, changed, { kind: 'model' })).toBe(true);
    const committed = getModelingSessionDocument(session, PROJECT_ID);
    expect(committed).not.toBe(initial);
    expect(committed?.source).toBe(session.get(PROJECT_ID)?.persistedYaml);
    expect(parse(committed?.source ?? '')).toEqual(session.get(PROJECT_ID)?.doc);
    session.set(PROJECT_ID, entry(SOURCE.replace('Initial', 'Code Editor')));
    expect(getModelingSessionDocument(session, PROJECT_ID)).not.toBe(committed);
    expect(getModelingSessionDocument(session, PROJECT_ID)?.source).toContain('Code Editor');
  });

  it('rejects stale transactions independently of backend revision and retains the latest draft', () => {
    const session = new ProjectSpecSessionService();
    const previous = entry();
    session.set(PROJECT_ID, previous);
    const stale = ModelingYamlDocument.parse(SOURCE);
    const latest = entry(SOURCE.replace('Initial', 'New draft'));
    session.set(PROJECT_ID, latest);
    expect(session.commitModelingDocument(PROJECT_ID, previous, previous, stale)).toBe(false);
    expect(session.get(PROJECT_ID)).toBe(latest);
    expect(getModelingSessionDocument(session, PROJECT_ID)?.source).toContain('New draft');
  });

  it('isolates failed mutations and no-ops without replacing the AST or local generation', () => {
    const session = new ProjectSpecSessionService();
    session.set(PROJECT_ID, entry());
    const snapshot = getModelingSessionDocument(session, PROJECT_ID);
    const revision = session.getRevision();
    expect(commitModelingEdit(session, PROJECT_ID, SOURCE, SOURCE, { kind: 'model' })).toBe(false);
    expect(commitModelingEdit(session, PROJECT_ID, '[invalid', '[invalid', { kind: 'model' })).toBe(
      false,
    );
    expect(getModelingSessionDocument(session, PROJECT_ID)).toBe(snapshot);
    expect(session.getRevision()).toBe(revision);
    const fork = snapshot?.fork();
    fork?.setIn(['info', 'title'], 'Unpublished');
    expect(snapshot?.fork().getIn(['info', 'title'])).toBe('Customer API');
  });

  it('bounds retained ASTs to the active project and releases them without losing drafts', () => {
    const session = new ProjectSpecSessionService();
    session.set(PROJECT_ID, entry());
    session.set(OTHER_PROJECT_ID, entry(SOURCE.replace('Customer API', 'Account API')));
    const first = getModelingSessionDocument(session, PROJECT_ID);
    getModelingSessionDocument(session, OTHER_PROJECT_ID);
    expect(getModelingSessionDocument(session, PROJECT_ID)).not.toBe(first);
    const second = getModelingSessionDocument(session, PROJECT_ID);
    session.releaseModelingDocument(PROJECT_ID);
    expect(session.get(PROJECT_ID)?.persistedYaml).toBe(SOURCE);
    expect(getModelingSessionDocument(session, PROJECT_ID)).not.toBe(second);
    session.clear(PROJECT_ID);
    expect(getModelingSessionDocument(session, PROJECT_ID)).toBeNull();
    expect(session.get(OTHER_PROJECT_ID)).not.toBeNull();
    session.clear();
    expect(getModelingSessionDocument(session, OTHER_PROJECT_ID)).toBeNull();
  });
});
