export type ProjectSpecFormat = 'yaml' | 'json';

export interface ProjectSpecModel {
  format: ProjectSpecFormat;
  content: string;
}
