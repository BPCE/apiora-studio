const DRAFT_KEY = 'Apiora-oas-edit-draft-v1';

export function readOasEditDraft(): string {
  try {
    return localStorage.getItem(DRAFT_KEY) ?? '';
  } catch {
    return '';
  }
}

export function writeOasEditDraft(yaml: string): void {
  try {
    localStorage.setItem(DRAFT_KEY, yaml);
  } catch {
    /* quota / private mode */
  }
}
