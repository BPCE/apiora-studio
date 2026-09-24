import { Inject, Injectable } from '@nestjs/common';

import { INFO_EXTENSION_PORT } from '@infrastructure/tokens/port.tokens';

import type { InfoExtensionModel } from '../models/info-extension.model';
import type { InfoExtensionPort } from '../ports/info-extension.port';

@Injectable()
export class ListInfoExtensionsUseCase {
  constructor(
    @Inject(INFO_EXTENSION_PORT)
    private readonly infoExtensionPort: InfoExtensionPort,
  ) {}

  async execute(): Promise<InfoExtensionModel[]> {
    return this.infoExtensionPort.list();
  }
}
