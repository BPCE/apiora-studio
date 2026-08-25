export interface Guideline {
  id: string;
  title: string;
  content: string;
  createdAt: string;
  updatedAt: string | null;
}

export const GUIDELINE_TITLE_MAX = 200;
export const GUIDELINE_CONTENT_MAX = 20_000;
export const GUIDELINES_STORAGE_KEY = 'Apiora-admin-guidelines';
export const GUIDELINES_REVISION_KEY = 'Apiora-admin-guidelines-revision';
export const GUIDELINES_CATALOG_REVISION = '2';
export const GUIDELINES_PER_PAGE = 10;
