import {
  detectSpecIdentity,
  parseOpenApiInfoFieldsFromYaml,
} from '@apiora/oas-parser';
import { parse } from 'yaml';

import { slugify } from '@common/utils/slugify.util';

import type { ProjectModel } from '../models/project.model';
import type { UpdateProjectPatchModel } from '../models/update-project-patch.model';

type ProjectMetadataSnapshot = Pick<
  ProjectModel,
  'title' | 'slug' | 'description' | 'documentVersion' | 'specVersion'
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

  const nextVersion = info.version ?? '';
  if (nextVersion !== project.documentVersion) {
    patch.documentVersion = nextVersion;
  }

  const nextTitle = info.title ?? '';
  if (nextTitle !== project.title) {
    patch.title = nextTitle;
    if (nextTitle) {
      const slug = slugify(nextTitle);
      if (slug && slug !== project.slug) {
        patch.slug = slug;
      }
    }
  }

  return patch;
}

function isSpecMapping(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
