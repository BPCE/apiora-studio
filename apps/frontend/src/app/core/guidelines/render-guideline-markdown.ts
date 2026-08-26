import MarkdownIt from 'markdown-it';
import multimdTable from 'markdown-it-multimd-table';

/** Repo README paths like `./apps/frontend/public/img/x.png` → served as `/img/x.png`. */
const PUBLIC_ASSET_PREFIX = /^(?:\.\/)?apps\/frontend\/public\//;

const rewriteGuidelineAssetUrl = (url: string): string => {
  const trimmed = url.trim();
  if (PUBLIC_ASSET_PREFIX.test(trimmed)) {
    return `/${trimmed.replace(PUBLIC_ASSET_PREFIX, '')}`;
  }
  return trimmed;
};

const fenceInfoName = (info: string): string => info.trim().split(/\s+/)[0]?.toLowerCase() ?? '';

/**
 * Drops HTML comments (e.g. markdownlint directives) outside fenced code.
 * With `html: false`, markdown-it would otherwise show them as literal text.
 */
const stripHtmlCommentsOutsideFences = (markdown: string): string =>
  markdown
    .split(/(```[\s\S]*?```|~~~[\s\S]*?~~~)/)
    .map((part) => {
      if (part.startsWith('```') || part.startsWith('~~~')) {
        return part;
      }
      return part.replace(/<!--[\s\S]*?-->/g, '');
    })
    .join('');

const md = new MarkdownIt({
  html: false,
  linkify: true,
  typographer: false,
  breaks: false,
}).use(multimdTable);

const defaultCodeInline =
  md.renderer.rules['code_inline'] ??
  ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options));

md.renderer.rules['code_inline'] = (tokens, idx, options, env, self) => {
  tokens[idx].attrJoin('class', 'project-guidelines-panel__code');
  return defaultCodeInline(tokens, idx, options, env, self);
};

const defaultImage =
  md.renderer.rules['image'] ??
  ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options));

md.renderer.rules['image'] = (tokens, idx, options, env, self) => {
  const srcIndex = tokens[idx].attrIndex('src');
  const attrs = tokens[idx].attrs;
  if (srcIndex >= 0 && attrs) {
    attrs[srcIndex][1] = rewriteGuidelineAssetUrl(String(attrs[srcIndex][1]));
  }
  return defaultImage(tokens, idx, options, env, self);
};

const defaultFence =
  md.renderer.rules['fence'] ??
  ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options));

md.renderer.rules['fence'] = (tokens, idx, options, env, self) => {
  const token = tokens[idx];
  if (fenceInfoName(token.info) === 'mermaid') {
    const source = md.utils.escapeHtml(token.content.trim());
    return `<div class="guideline-mermaid" aria-busy="true">${source}</div>\n`;
  }
  return defaultFence(tokens, idx, options, env, self);
};

/** Renders guideline markdown to safe HTML (no raw HTML; links validated by markdown-it). */
export const renderGuidelineMarkdown = (markdown: string): string => {
  const trimmed = stripHtmlCommentsOutsideFences(markdown.replace(/\r\n/g, '\n')).trim();
  if (!trimmed) {
    return '';
  }
  return md.render(trimmed);
};
