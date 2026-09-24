import type { CreateInfoExtensionModel } from '../models/create-info-extension.model';
import type { InfoExtensionModel } from '../models/info-extension.model';
import type { UpdateInfoExtensionModel } from '../models/update-info-extension.model';

export interface InfoExtensionPort {
  list(): Promise<InfoExtensionModel[]>;
  findById(id: string): Promise<InfoExtensionModel | null>;
  findByKey(key: string): Promise<InfoExtensionModel | null>;
  create(model: CreateInfoExtensionModel): Promise<InfoExtensionModel>;
  update(
    id: string,
    model: UpdateInfoExtensionModel,
  ): Promise<InfoExtensionModel | null>;
  deleteById(id: string): Promise<boolean>;
}
