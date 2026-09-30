import type { CreateGuidelineModel } from '../models/create-guideline.model';
import type { GuidelineModel } from '../models/guideline.model';
import type { UpdateGuidelineModel } from '../models/update-guideline.model';

export interface GuidelinePort {
  list(): Promise<GuidelineModel[]>;
  findById(id: string): Promise<GuidelineModel | null>;
  create(model: CreateGuidelineModel): Promise<GuidelineModel>;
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
