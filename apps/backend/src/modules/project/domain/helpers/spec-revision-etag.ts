import { ProjectValidationError } from '../errors/project.error';

/** Strong ETag for a project specification revision (`"<projectId>:<revision>"`). */
export const specEtag = (projectId: string, revision: bigint): string =>
  `"${projectId}:${revision}"`;

/** Parse If-Match / ETag into the expected revision for a project, or `undefined` when absent. */
export function parseSpecRevisionEtag(
  projectId: string,
  etag: string | undefined,
): bigint | undefined {
  if (etag === undefined) return undefined;

  const match = /^"([0-9a-f-]{36}):(0|[1-9][0-9]*)"$/i.exec(etag);

  if (!match || match[1] !== projectId)
    throw new ProjectValidationError('Invalid If-Match');

  return BigInt(match[2]);
}
