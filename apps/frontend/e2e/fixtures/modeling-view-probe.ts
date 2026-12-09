import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';
import type { ProjectSpecSessionService } from '../../src/app/features/projects/services/project-spec-session.service';

export interface UiProbe {
  parses: number;
  writes: number;
  renders: number;
  builds: number;
  commits: number;
}
interface ModelingSurface {
  specSession: ProjectSpecSessionService;
  projectId: string;
  buildExportYaml: () => string;
  buildCurrentYaml: () => string;
}
export interface BrowserProbe {
  ng: { getComponent<T>(element: Element): T };
  modelingUiProbe: UiProbe;
}

export async function installViewProbe(page: Page, hostSelector = 'app-project-modeling-page') {
  await expect(page.locator('.swagger-ui .info')).toBeVisible();
  await page.evaluate((hostSelector) => {
    const browser = window as unknown as BrowserProbe;
    const element = document.querySelector(hostSelector);
    const previewElement = document.querySelector('app-swagger-preview');
    if (!element || !previewElement) throw new Error('Modeling surfaces missing');
    const host = browser.ng.getComponent<ModelingSurface>(element);
    const probe: UiProbe = { parses: 0, writes: 0, renders: 0, builds: 0, commits: 0 };
    browser.modelingUiProbe = probe;
    const session = host.specSession;
    const read = session.getModelingDocument.bind(session);
    session.getModelingDocument = (projectId, create) =>
      read(
        projectId,
        create
          ? (entry) => {
              probe.parses++;
              return create(entry);
            }
          : undefined,
      );
    const commit = session.commitModelingDocument.bind(session);
    session.commitModelingDocument = (...args) => {
      const changed = commit(...args);
      if (changed) probe.commits++;
      return changed;
    };
    const write = session.set.bind(session);
    session.set = (projectId, entry) => {
      probe.writes++;
      write(projectId, entry);
    };
    for (const key of ['buildExportYaml', 'buildCurrentYaml'] as const) {
      const build = host[key].bind(host);
      host[key] = () => {
        probe.builds++;
        return build();
      };
    }
    const preview = browser.ng.getComponent<{ render: (spec: unknown) => Promise<void> }>(
      previewElement,
    );
    const render = preview.render.bind(preview);
    preview.render = (spec) => {
      probe.renders++;
      return render(spec);
    };
  }, hostSelector);
}
