const MARKDOWN_IMPORT_EXTENSION = /\.(md|markdown)$/i;

export function isMarkdownImportFileName(fileName: string): boolean {
  return MARKDOWN_IMPORT_EXTENSION.test(fileName.trim());
}

export function normalizeMarkdownImportContent(content: string): string {
  return content.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
}

export function titleFromMarkdownFileName(fileName: string): string {
  const base = fileName.trim().replace(MARKDOWN_IMPORT_EXTENSION, '');
  return base.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
}
