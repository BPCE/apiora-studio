import { readFileSync } from 'node:fs';
import { expect, type Page } from '@playwright/test';
import type { MockedProjectApi } from './project';
import { selectors } from './selectors';

export async function openCodeEditor(page: Page): Promise<void> {
  await page.locator(selectors.codeTab).click();
  await expect(page.locator(selectors.aceEditor)).toBeVisible({ timeout: 20_000 });
}

export async function setAceYaml(page: Page, yaml: string): Promise<void> {
  await openCodeEditor(page);
  await page.waitForFunction(() => !!(window as unknown as { ace?: unknown }).ace);

  await page.evaluate((text) => {
    const mount = document.querySelector('.ace_editor');
    if (!mount) {
      throw new Error('Ace editor mount not found');
    }
    const aceGlobal = (
      window as unknown as {
        ace: { edit: (node: Element) => { setValue: (v: string, cursor: number) => void } };
      }
    ).ace;
    const editor = aceGlobal.edit(mount);
    editor.setValue(text, -1);
  }, yaml);

  await page.waitForTimeout(800);
}

export async function readAceYaml(page: Page): Promise<string> {
  return page.evaluate(() => {
    const mount = document.querySelector('.ace_editor');
    if (!mount) {
      return '';
    }
    const aceGlobal = (
      window as unknown as { ace: { edit: (node: Element) => { getValue: () => string } } }
    ).ace;
    return aceGlobal.edit(mount).getValue();
  });
}

export async function readRejectedDraft(
  page: Page,
  api: MockedProjectApi,
  original: string,
): Promise<string> {
  await expect(page.getByText(/too large for Apiora/).first()).toBeVisible();
  await openCodeEditor(page);
  await expect(page.getByRole('button', { name: 'Download unsaved draft' })).toBeVisible();
  const draft = await readAceYaml(page);
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download unsaved draft' }).click();
  expect(readFileSync(await (await pending).path(), 'utf8')).toBe(draft);
  expect(api.getSpecRevision()).toBe(1);
  expect(api.getSpecContent()).toBe(original);
  return draft;
}
