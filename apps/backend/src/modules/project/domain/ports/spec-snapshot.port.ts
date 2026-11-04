/** An exact immutable YAML object. contentHash is SHA-256 of the UTF-8 bytes. */
export interface SpecSnapshotReference {
  bucket: string;
  key: string;
  versionId: string | null;
  contentHash: string;
  byteLength: number;
}

export interface SpecSnapshotPort {
  put(projectId: string, yaml: string): Promise<SpecSnapshotReference>;
  read(reference: SpecSnapshotReference): Promise<string>;
}

export class SnapshotNotFoundError extends Error {}
export class SnapshotIntegrityError extends Error {}
