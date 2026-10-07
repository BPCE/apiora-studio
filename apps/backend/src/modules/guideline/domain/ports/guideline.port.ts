import type { GuidelineModel } from '../models/guideline.model';
import type { PersistGuidelineModel } from '../models/persist-guideline.model';
import type { UpdateGuidelineModel } from '../models/update-guideline.model';

export interface GuidelinePort {
  list(): Promise<GuidelineModel[]>;
  findById(id: string): Promise<GuidelineModel | null>;
  /** Highest current catalogue position, or `null` when the table is empty. */
  findMaxPosition(): Promise<number | null>;
  create(model: PersistGuidelineModel): Promise<GuidelineModel>;
  update(
    id: string,
    model: UpdateGuidelineModel,
  ): Promise<GuidelineModel | null>;
  deleteById(id: string): Promise<boolean>;
  /**
   * Rewrites `position` to match `ids` order (index = position).
   * `ids` must be a permutation of every existing guideline id.
   */
  reorder(ids: string[]): Promise<GuidelineModel[]>;
}
