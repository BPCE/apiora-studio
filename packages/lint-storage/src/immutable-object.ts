/** Exact immutable object bytes; contentHash is SHA-256 of the transported body. */
export interface ImmutableObjectReference {
  bucket: string;
  key: string;
  versionId: string | null;
  contentHash: string;
  byteLength: number;
}

export class SnapshotNotFoundError extends Error {}

export class SnapshotIntegrityError extends Error {}
