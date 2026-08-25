import { describe, expect, it } from 'vitest';

import {
  createGuidelineRecord,
  parseGuidelinesJson,
  sortGuidelines,
  updateGuidelineRecord,
} from './guidelines-catalog.util';
import { renderGuidelineMarkdown } from './render-guideline-markdown';

describe('guidelines catalog', () => {
  it('rejects empty title or content', () => {
    expect(createGuidelineRecord({ title: '  ', content: 'body' }).ok).toBe(false);
    expect(createGuidelineRecord({ title: 'Title', content: '' }).ok).toBe(false);
  });

  it('creates a guideline with trimmed fields', () => {
    const result = createGuidelineRecord({ title: '  Pagination  ', content: '  Use `limit`.  ' });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.item.title).toBe('Pagination');
      expect(result.item.content).toBe('Use `limit`.');
      expect(result.item.id.startsWith('gl-')).toBe(true);
    }
  });

  it('updates an existing guideline', () => {
    const created = createGuidelineRecord({ title: 'Old', content: 'Before' });
    expect(created.ok).toBe(true);
    if (!created.ok) {
      return;
    }

    const updated = updateGuidelineRecord([created.item], created.item.id, {
      title: 'New',
      content: 'After',
    });
    expect(updated.ok).toBe(true);
    if (updated.ok) {
      expect(updated.item.title).toBe('New');
      expect(updated.item.content).toBe('After');
      expect(updated.item.updatedAt).toBeTruthy();
    }
  });

  it('parses stored JSON and ignores invalid payloads', () => {
    expect(parseGuidelinesJson(null)).toBeNull();
    expect(parseGuidelinesJson('{')).toBeNull();
    expect(
      parseGuidelinesJson(
        JSON.stringify([{ id: 'gl-1', title: 'Paging', content: 'Use cursors.' }]),
      )?.[0]?.title,
    ).toBe('Paging');
  });

  it('sorts by last activity then by title', () => {
    const older = {
      id: 'gl-1',
      title: 'Versioning',
      content: 'Use /v1.',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: null,
    };
    const newer = {
      id: 'gl-2',
      title: 'Pagination',
      content: 'Use cursors.',
      createdAt: '2026-08-24T00:00:00.000Z',
      updatedAt: null,
    };

    expect(sortGuidelines([older, newer], 'recent').map((item) => item.id)).toEqual([
      'gl-2',
      'gl-1',
    ]);
    expect(sortGuidelines([newer, older], 'title-asc').map((item) => item.title)).toEqual([
      'Pagination',
      'Versioning',
    ]);
    expect(sortGuidelines([older, newer], 'title-desc').map((item) => item.title)).toEqual([
      'Versioning',
      'Pagination',
    ]);
  });
});

describe('renderGuidelineMarkdown', () => {
  it('escapes HTML and renders lists, code, and bold', () => {
    const html = renderGuidelineMarkdown(
      'Use `<script>` tags never.\n\n- Prefer `limit`\n- Keep **stable** ids',
    );
    expect(html).toContain('&lt;script&gt;');
    expect(html).not.toContain('<script>');
    expect(html).toContain('<ul>');
    expect(html).toContain('<code class="project-guidelines-panel__code">limit</code>');
    expect(html).toContain('<strong>stable</strong>');
  });
});
