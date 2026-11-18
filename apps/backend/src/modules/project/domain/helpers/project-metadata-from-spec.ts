import { detectSpecIdentity, parseOpenApiInfoFields } from '@apiora/oas-parser';
import { parse } from 'yaml';

import { slugify } from '@common/utils/slugify.util';

import type { ProjectModel } from '../models/project.model';
import type { ProjectSpecMetadata } from '../models/project-spec-metadata.model';
import type { UpdateProjectPatchModel } from '../models/update-project-patch.model';

type ProjectMetadataSnapshot = Pick<
  ProjectModel,
  'title' | 'slug' | 'description' | 'documentVersion' | 'specVersion'
>;

export function buildProjectMetadataPatchFromSpec(
  project: ProjectMetadataSnapshot,
  content: string,
): UpdateProjectPatchModel {
  const metadata = readProjectSpecMetadata(content);
  return metadata ? buildProjectMetadataPatch(project, metadata) : {};
}

export function readProjectSpecMetadata(
  content: string,
): ProjectSpecMetadata | null {
  try {
    return prepareProjectSpecMetadata(parse(content));
  } catch {
    return null;
  }
}

export function prepareProjectSpecMetadata(
  document: unknown,
): ProjectSpecMetadata {
  return {
    ...parseOpenApiInfoFields(document),
    specVersion: isSpecMapping(document)
      ? detectSpecIdentity(document).version
      : null,
  };
}

export function buildProjectMetadataPatch(
  project: ProjectMetadataSnapshot,
  info: ProjectSpecMetadata,
): UpdateProjectPatchModel {
  const patch: UpdateProjectPatchModel = {};
  if (info.specVersion && info.specVersion !== project.specVersion) {
    patch.specVersion = info.specVersion;
  }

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
