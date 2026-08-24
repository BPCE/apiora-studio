const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const applyInline = (value: string): string =>
  escapeHtml(value)
    .replace(/`([^`]+)`/g, '<code class="project-guidelines-panel__code">$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

const isListItem = (line: string): boolean => /^[-*]\s+/.test(line);

/** Escapes user markdown then applies a small safe subset: paragraphs, lists, `code`, **bold**. */
export const renderGuidelineMarkdown = (markdown: string): string => {
  const lines = markdown.replace(/\r\n/g, '\n').trim().split('\n');
  if (lines.length === 1 && lines[0] === '') {
    return '';
  }

  const blocks: string[] = [];
  let paragraph: string[] = [];
  let list: string[] = [];

  const flushParagraph = (): void => {
    if (!paragraph.length) {
      return;
    }
    blocks.push(`<p>${paragraph.map(applyInline).join('<br />')}</p>`);
    paragraph = [];
  };

  const flushList = (): void => {
    if (!list.length) {
      return;
    }
    const items = list.map((item) => `<li>${applyInline(item.replace(/^[-*]\s+/, ''))}</li>`);
    blocks.push(`<ul>${items.join('')}</ul>`);
    list = [];
  };

  for (const line of lines) {
    if (line.trim() === '') {
      flushParagraph();
      flushList();
      continue;
    }
    if (isListItem(line)) {
      flushParagraph();
      list.push(line);
      continue;
    }
    flushList();
    paragraph.push(line);
  }

  flushParagraph();
  flushList();
  return blocks.join('');
};
