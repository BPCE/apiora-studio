import { Inject, Injectable } from '@nestjs/common';

import { INFO_EXTENSION_PORT } from '@infrastructure/tokens/port.tokens';

import { InfoExtensionNotFoundError } from '../errors/info-extension.error';

import type { InfoExtensionPort } from '../ports/info-extension.port';

@Injectable()
export class DeleteInfoExtensionUseCase {
  constructor(
    @Inject(INFO_EXTENSION_PORT)
    private readonly infoExtensionPort: InfoExtensionPort,
  ) {}

  async execute(id: string): Promise<void> {
    const deleted = await this.infoExtensionPort.deleteById(id);
    if (!deleted) {
      throw new InfoExtensionNotFoundError(id);
    }
  }
}
