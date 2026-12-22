import { expect, test } from '@playwright/test';
import { seedWorkspaceAuth } from './fixtures/auth';
import { installMockedProjectApi, openProjectStep } from './fixtures/project';

interface ReviewAceEditor {
  setValue(value: string, cursor: number): void;
  session: { getAnnotations(): Array<{ row: number; text: string }> };
  getCursorPosition(): { row: number; column: number };
}

declare global {
  interface Window {
    ace: { edit(element: Element): ReviewAceEditor };
  }
}

const SOURCE = `openapi: 3.1.0
info:
  title: Diagnostic positions
  version: 1.0.0
paths: {}
components:
  schemas:
    Customer:
      type: object
`;

test('Ace annotations, problem labels and activation use the same source position', async ({
  page,
}) => {
  await seedWorkspaceAuth(page);
  await installMockedProjectApi(page, SOURCE);
  await openProjectStep(page, 'modeling');
  await page.getByRole('button', { name: 'Code Editor', exact: true }).click();
  await page.locator('.ace_editor').waitFor();
  await page.evaluate((source) => {
    const mount = document.querySelector('.ace_editor');
    if (!mount) throw new Error('Ace editor is missing');
    const editor = window.ace.edit(mount);
    editor.setValue(source.replace('  version: 1.0.0\n', ''), -1);
  }, SOURCE);
  const problem = page
    .locator('.openapi-yaml-editor__problem-item')
    .filter({ hasText: 'info.version' });
  await expect(problem).toContainText('L2:1');
  await problem.click();
  const actual = await page.evaluate(() => {
    const mount = document.querySelector('.ace_editor');
    if (!mount) throw new Error('Ace editor is missing');
    const editor = window.ace.edit(mount);
    return {
      annotation: editor.session.getAnnotations().find((item) => item.text.includes('info.version'))
        ?.row,
      cursor: editor.getCursorPosition(),
    };
  });
  expect(actual.annotation).toBe(1);
  expect(actual.cursor).toEqual({ row: 1, column: 0 });
});

test('rapid replacements clear obsolete annotations immediately and save only the recovered source', async ({
  page,
}) => {
  await seedWorkspaceAuth(page);
  const api = await installMockedProjectApi(page, SOURCE);
  await openProjectStep(page, 'modeling');
  await page.getByRole('button', { name: 'Code Editor', exact: true }).click();
  const editor = page.locator('.ace_editor');
  await editor.evaluate((mount, source) => {
    window.ace.edit(mount).setValue(source.replace('  version: 1.0.0\n', ''), -1);
  }, SOURCE);
  const problems = page.locator('.openapi-yaml-editor__problem-item');
  await expect(problems.first()).toContainText('info.version');
  const saves: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'PUT' && request.url().endsWith('/spec')) {
      saves.push(request.postDataJSON().content);
    }
  });
  const recovered = SOURCE.replace('Diagnostic positions', 'Recovered diagnostics');
  const annotations = await editor.evaluate((mount, source) => {
    const ace = window.ace.edit(mount);
    ace.setValue('openapi: [', -1);
    ace.setValue(source, -1);
    return ace.session.getAnnotations();
  }, recovered);
  expect(annotations).toEqual([]);
  await expect.poll(() => api.getSpecContent()).toContain('Recovered diagnostics');
  expect(saves).toHaveLength(1);
  expect(saves[0]).toContain(recovered);
  await expect(problems).toHaveCount(0);
});
