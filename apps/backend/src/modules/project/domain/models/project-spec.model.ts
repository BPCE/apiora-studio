export type ProjectSpecFormat = 'yaml' | 'json';

export interface ProjectSpecModel {
  format: ProjectSpecFormat;
  content: string;
  specRevision?: string;
  etag?: string;
  lintGeneration?: string;
}
