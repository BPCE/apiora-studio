import { mock, mockReset } from 'jest-mock-extended';

import type { MockProxy } from 'jest-mock-extended';

import { ListGuidelinesUseCase } from '@modules/guideline/domain/use-cases/list-guidelines.use-case';

import type { GuidelinePort } from '@modules/guideline/domain/ports/guideline.port';

describe('[UNIT] ListGuidelinesUseCase', () => {
  let useCase: ListGuidelinesUseCase;
  const guidelinePort: MockProxy<GuidelinePort> = mock<GuidelinePort>();

  beforeEach(() => {
    mockReset(guidelinePort);
    useCase = new ListGuidelinesUseCase(guidelinePort);
  });

  it('returns all guidelines from the port', async () => {
    const items = [
      {
        id: 'f47ac10b-58cc-4372-a567-0e02b2c3d479',
        title: 'Pagination',
        content: 'Use cursors.',
        position: 0,
        createdAt: new Date('2026-08-26T10:00:00.000Z'),
        updatedAt: new Date('2026-08-26T10:00:00.000Z'),
      },
    ];
    guidelinePort.list.mockResolvedValue(items);

    await expect(useCase.execute()).resolves.toEqual(items);
  });
});
