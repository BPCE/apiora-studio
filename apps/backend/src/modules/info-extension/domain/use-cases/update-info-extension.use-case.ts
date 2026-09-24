import { Inject, Injectable } from '@nestjs/common';

import { INFO_EXTENSION_PORT } from '@infrastructure/tokens/port.tokens';

import {
  InfoExtensionConflictError,
  InfoExtensionNotFoundError,
} from '../errors/info-extension.error';

import type { InfoExtensionModel } from '../models/info-extension.model';
import type { UpdateInfoExtensionModel } from '../models/update-info-extension.model';
import type { InfoExtensionPort } from '../ports/info-extension.port';

@Injectable()
export class UpdateInfoExtensionUseCase {
  constructor(
    @Inject(INFO_EXTENSION_PORT)
    private readonly infoExtensionPort: InfoExtensionPort,
  ) {}

  async execute(
    id: string,
    model: UpdateInfoExtensionModel,
  ): Promise<InfoExtensionModel> {
    const existing = await this.infoExtensionPort.findByKey(model.key);
    if (existing && existing.id !== id) {
      throw new InfoExtensionConflictError(
        `An extension with key "${model.key}" already exists.`,
      );
    }

    const updated = await this.infoExtensionPort.update(id, model);
    if (!updated) {
      throw new InfoExtensionNotFoundError(id);
    }

    return updated;
  }
}
