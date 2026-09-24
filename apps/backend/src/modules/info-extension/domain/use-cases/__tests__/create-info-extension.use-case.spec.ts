import { mock, mockReset } from 'jest-mock-extended';

import type { MockProxy } from 'jest-mock-extended';

import { InfoExtensionConflictError } from '@modules/info-extension/domain/errors/info-extension.error';
import { CreateInfoExtensionUseCase } from '@modules/info-extension/domain/use-cases/create-info-extension.use-case';

import type { InfoExtensionPort } from '@modules/info-extension/domain/ports/info-extension.port';

describe('[UNIT] CreateInfoExtensionUseCase', () => {
  let useCase: CreateInfoExtensionUseCase;
  const infoExtensionPort: MockProxy<InfoExtensionPort> =
    mock<InfoExtensionPort>();

  beforeEach(() => {
    mockReset(infoExtensionPort);
    useCase = new CreateInfoExtensionUseCase(infoExtensionPort);
  });

  it('persists a new extension when the key is free', async () => {
    const model = { key: 'x-vendor-tag', value: 'billing' };
    const created = {
      id: '11111111-1111-4111-8111-111111111111',
      ...model,
      createdAt: new Date('2026-09-24T10:00:00.000Z'),
      updatedAt: new Date('2026-09-24T10:00:00.000Z'),
    };
    infoExtensionPort.findByKey.mockResolvedValue(null);
    infoExtensionPort.create.mockResolvedValue(created);

    await expect(useCase.execute(model)).resolves.toEqual(created);
  });

  it('rejects a duplicate key', async () => {
    infoExtensionPort.findByKey.mockResolvedValue({
      id: '11111111-1111-4111-8111-111111111111',
      key: 'x-vendor-tag',
      value: 'billing',
      createdAt: new Date('2026-09-24T10:00:00.000Z'),
      updatedAt: new Date('2026-09-24T10:00:00.000Z'),
    });

    await expect(
      useCase.execute({ key: 'x-vendor-tag', value: 'other' }),
    ).rejects.toBeInstanceOf(InfoExtensionConflictError);
    expect(infoExtensionPort.create.mock.calls).toEqual([]);
  });
});
