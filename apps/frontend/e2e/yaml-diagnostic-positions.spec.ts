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
