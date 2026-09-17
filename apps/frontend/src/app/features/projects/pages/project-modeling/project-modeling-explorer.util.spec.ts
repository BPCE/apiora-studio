import { describe, expect, it } from 'vitest';

import {
  buildExplorerSectionMeta,
  firstJourneyRouteKey,
  firstWriteRouteKey,
  isExplorerFolderEmpty,
  isValidRequestBodyRouteKey,
  placeholderIconClass,
  resolvePlaceholderCopy,
  shouldShowModelWorkspace,
  showPlaceholderGoToPaths,
} from './project-modeling-explorer.util';
import { EXPLORER_IDLE_COPY } from './project-modeling.constants';

describe('project-modeling-explorer.util', () => {
  it('returns idle copy when no explorer folder is open', () => {
    expect(
      resolvePlaceholderCopy({
        anyFolderOpen: false,
        editorKind: 'model',
        activeSection: null,
        journeyRouteCount: 0,
        hasWriteRoutes: false,
      }),
    ).toEqual(EXPLORER_IDLE_COPY);
  });

  it('explains missing write routes for request bodies', () => {
    expect(buildExplorerSectionMeta('requestBodies', 2, false).desc).toContain(
      'No POST, PUT, or PATCH routes yet',
    );
  });

  it('validates request-body route keys and first write route', () => {
    const routes = [
      { method: 'GET', path: '/pets' },
      { method: 'POST', path: '/pets' },
    ];
    expect(isValidRequestBodyRouteKey('GET:/pets', routes)).toBe(false);
    expect(isValidRequestBodyRouteKey('POST:/pets', routes)).toBe(true);
    expect(firstWriteRouteKey(routes)).toBe('POST:/pets');
    expect(firstJourneyRouteKey(routes)).toBe('GET:/pets');
  });

  it('detects empty folders and path-placeholder states', () => {
    expect(
      isExplorerFolderEmpty('requestBodies', {
        modelsCount: 1,
        parametersCount: 1,
        hasWriteRoutes: false,
        journeyRouteCount: 2,
      }),
    ).toBe(true);
    expect(showPlaceholderGoToPaths('responses', 0)).toBe(true);
    expect(placeholderIconClass('requestBodies', 0)).toBe('ph-path');
  });

  it('hides the model workspace when another explorer section is active', () => {
    expect(
      shouldShowModelWorkspace({
        anyFolderOpen: true,
        modelsFolderOpen: true,
        editorKind: 'model',
        hasSelectedModel: true,
        section: 'parameters',
      }),
    ).toBe(false);
  });
});
