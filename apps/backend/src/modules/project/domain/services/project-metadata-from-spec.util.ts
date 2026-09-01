import {
  detectSpecIdentity,
  parseOpenApiInfoFieldsFromYaml,
} from '@apiora/oas-parser';
import { parse } from 'yaml';

import type { ProjectModel } from '../models/project.model';
import type { UpdateProjectPatchModel } from '../models/update-project-patch.model';

type ProjectMetadataSnapshot = Pick<
  ProjectModel,
  'description' | 'documentVersion' | 'specVersion'
>;

export function buildProjectMetadataPatchFromSpec(
  project: ProjectMetadataSnapshot,
  content: string,
): UpdateProjectPatchModel {
  const patch: UpdateProjectPatchModel = {};

  let parsed: unknown;
  try {
    parsed = parse(content);
  } catch {
    return patch;
  }

  if (isSpecMapping(parsed)) {
    const specVersion = detectSpecIdentity(parsed).version;
    if (specVersion && specVersion !== project.specVersion) {
      patch.specVersion = specVersion;
    }
  }

  const info = parseOpenApiInfoFieldsFromYaml(content);
  if (info.description !== project.description) {
    patch.description = info.description;
  }
  if (info.version && info.version !== project.documentVersion) {
    patch.documentVersion = info.version;
  }

  return patch;
}

function isSpecMapping(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
