import type { ImmutableObjectReference } from '@shared/ports/immutable-object-reference';

/** Snapshot content is the exact UTF-8 YAML bytes. */
export type SpecSnapshotReference = ImmutableObjectReference;

export interface SpecSnapshotPort {
  put(projectId: string, yaml: string): Promise<SpecSnapshotReference>;
  read(reference: SpecSnapshotReference): Promise<string>;
}

export {
  SnapshotIntegrityError,
  SnapshotNotFoundError,
} from '@apiora/lint-storage';
