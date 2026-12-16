import type { OpenApiInfoFields } from '@apiora/oas-parser';

export interface ProjectSpecMetadata extends OpenApiInfoFields {
  specVersion: string | null;
}
