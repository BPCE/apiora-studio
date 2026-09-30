import { describe, expect, it } from 'vitest';

import { sortGuidelines, truncateGuidelinePreview, validateGuidelineFields } from './guidelines-catalog.util';
import { renderGuidelineMarkdown } from './render-guideline-markdown';

describe('guidelines catalog util', () => {
  it('rejects empty title or content', () => {
    expect(validateGuidelineFields('  ', 'body')).toBe('Title and content are required.');
    expect(validateGuidelineFields('Title', '')).toBe('Title and content are required.');
  });

  it('sorts by catalogue position, last activity, then by title', () => {
    const older = {
      id: '11111111-1111-4111-8111-111111111111',
      title: 'Versioning',
      content: 'Use /v1.',
      position: 1,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    const newer = {
      id: '22222222-2222-4222-8222-222222222222',
      title: 'Pagination',
      content: 'Use cursors.',
      position: 0,
      createdAt: '2026-08-24T00:00:00.000Z',
      updatedAt: '2026-08-24T00:00:00.000Z',
    };

    expect(sortGuidelines([older, newer], 'manual').map((item) => item.id)).toEqual([
      newer.id,
      older.id,
    ]);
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

  it('builds a plain-text list preview without raw markdown syntax', () => {
    const preview = truncateGuidelinePreview(
      [
        '<!-- markdownlint-disable MD060 -->',
        '',
        '# Backend stack',
        '',
        '![logo](./img/x.png)',
        '',
        '**Apiora** uses [NestJS](https://nestjs.com).',
        '',
        '```mermaid',
        'flowchart TD',
        '  A-->B',
        '```',
      ].join('\n'),
      80,
    );
    expect(preview).toBe('Backend stack Apiora uses NestJS.');
    expect(preview).not.toContain('markdownlint');
    expect(preview).not.toContain('![logo]');
    expect(preview).not.toContain('flowchart');
  });
});

describe('renderGuidelineMarkdown', () => {
  it('escapes HTML in inline code and renders lists, code, and bold', () => {
    const html = renderGuidelineMarkdown(
      'Use `<script>` tags never.\n\n- Prefer `limit`\n- Keep **stable** ids',
    );
    expect(html).toContain('&lt;script&gt;');
    expect(html).not.toContain('<script>');
    expect(html).toContain('<ul>');
    expect(html).toContain('<code class="project-guidelines-panel__code">limit</code>');
    expect(html).toContain('<strong>stable</strong>');
  });

  it('renders author HTML tags such as pre and br', () => {
    const html = renderGuidelineMarkdown(
      [
        '## Good',
        '',
        '<pre># Section: paths<br>paths:<br>  /payments:<br>    post:</pre>',
        '',
        '## Bad',
        '',
        '<pre># no Idempotency-Key<br>paths:<br>  /payments:</pre>',
      ].join('\n'),
    );
    expect(html).toContain('<pre>');
    expect(html).toContain('<br>');
    expect(html).not.toContain('&lt;pre&gt;');
    expect(html).not.toContain('&lt;br&gt;');
    expect(html).toContain('/payments:');
  });

  it('strips dangerous HTML while keeping safe tags', () => {
    const html = renderGuidelineMarkdown(
      '<script>alert(1)</script><pre onclick="alert(1)">safe</pre><img src="javascript:alert(1)" alt="x">',
    );
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('alert(1)');
    expect(html).toContain('<pre>');
    expect(html).toContain('safe');
    expect(html).not.toContain('onclick');
    expect(html).not.toContain('javascript:');
  });

  it('renders headings, links, images, tables, fences, and mermaid placeholders', () => {
    const html = renderGuidelineMarkdown(
      [
        '# Title',
        '',
        'See [docs](https://example.com).',
        '',
        '![logo](./apps/frontend/public/img/logo-reveal.png)',
        '',
        '| A | B |',
        '|---|---|',
        '| 1 | 2 |',
        '',
        '```bash',
        'pnpm install',
        '```',
        '',
        '```mermaid',
        'flowchart TD',
        '  A-->B',
        '```',
      ].join('\n'),
    );
    expect(html).toContain('<h1>');
    expect(html).toContain('href="https://example.com"');
    expect(html).toContain('src="/img/logo-reveal.png"');
    expect(html).toContain('<table>');
    expect(html).toContain('<pre>');
    expect(html).toContain('pnpm install');
    expect(html).toContain('class="guideline-mermaid"');
    expect(html).toContain('flowchart TD');
    expect(html).not.toContain('```mermaid');
  });

  it('strips HTML comments outside fences but keeps them inside code blocks', () => {
    const html = renderGuidelineMarkdown(
      [
        '<!-- markdownlint-disable MD060 -->',
        '',
        '# Title',
        '',
        '```html',
        '<!-- keep me -->',
        '```',
      ].join('\n'),
    );
    expect(html).not.toContain('markdownlint-disable');
    expect(html).toContain('&lt;!-- keep me --&gt;');
    expect(html).toContain('<h1>');
  });
});
