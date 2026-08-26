import { describe, expect, it } from 'vitest';

import { sortGuidelines, validateGuidelineFields } from './guidelines-catalog.util';
import { renderGuidelineMarkdown } from './render-guideline-markdown';

describe('guidelines catalog util', () => {
  it('rejects empty title or content', () => {
    expect(validateGuidelineFields('  ', 'body')).toBe('Title and content are required.');
    expect(validateGuidelineFields('Title', '')).toBe('Title and content are required.');
  });

  it('sorts by last activity then by title', () => {
    const older = {
      id: '11111111-1111-4111-8111-111111111111',
      title: 'Versioning',
      content: 'Use /v1.',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    const newer = {
      id: '22222222-2222-4222-8222-222222222222',
      title: 'Pagination',
      content: 'Use cursors.',
      createdAt: '2026-08-24T00:00:00.000Z',
      updatedAt: '2026-08-24T00:00:00.000Z',
    };

    expect(sortGuidelines([older, newer], 'recent').map((item) => item.id)).toEqual([
      newer.id,
      older.id,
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
