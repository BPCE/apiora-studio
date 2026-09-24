import { Inject, Injectable } from '@nestjs/common';

import { INFO_EXTENSION_PORT } from '@infrastructure/tokens/port.tokens';

import { InfoExtensionConflictError } from '../errors/info-extension.error';

import type { CreateInfoExtensionModel } from '../models/create-info-extension.model';
import type { InfoExtensionModel } from '../models/info-extension.model';
import type { InfoExtensionPort } from '../ports/info-extension.port';

@Injectable()
export class CreateInfoExtensionUseCase {
  constructor(
    @Inject(INFO_EXTENSION_PORT)
    private readonly infoExtensionPort: InfoExtensionPort,
  ) {}

  async execute(model: CreateInfoExtensionModel): Promise<InfoExtensionModel> {
    const existing = await this.infoExtensionPort.findByKey(model.key);
    if (existing) {
      throw new InfoExtensionConflictError(
        `An extension with key "${model.key}" already exists.`,
      );
    }

    return this.infoExtensionPort.create(model);
  }
}
