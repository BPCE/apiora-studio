import { mock, mockReset } from 'jest-mock-extended';

import type { MockProxy } from 'jest-mock-extended';

import { GuidelineValidationError } from '@modules/guideline/domain/errors/guideline.error';
import { ReorderGuidelinesUseCase } from '@modules/guideline/domain/use-cases/reorder-guidelines.use-case';

import type { GuidelinePort } from '@modules/guideline/domain/ports/guideline.port';

describe('[UNIT] ReorderGuidelinesUseCase', () => {
  let useCase: ReorderGuidelinesUseCase;
  const guidelinePort: MockProxy<GuidelinePort> = mock<GuidelinePort>();

  const a = {
    id: '11111111-1111-4111-8111-111111111111',
    title: 'A',
    content: 'a',
    position: 0,
    createdAt: new Date('2026-08-26T10:00:00.000Z'),
    updatedAt: new Date('2026-08-26T10:00:00.000Z'),
  };
  const b = {
    id: '22222222-2222-4222-8222-222222222222',
    title: 'B',
    content: 'b',
    position: 1,
    createdAt: new Date('2026-08-26T11:00:00.000Z'),
    updatedAt: new Date('2026-08-26T11:00:00.000Z'),
  };

  beforeEach(() => {
    mockReset(guidelinePort);
    useCase = new ReorderGuidelinesUseCase(guidelinePort);
  });

  it('rejects when ids are not a full permutation', async () => {
    guidelinePort.list.mockResolvedValue([a, b]);

    await expect(useCase.execute([a.id])).rejects.toBeInstanceOf(
      GuidelineValidationError,
    );
    expect(guidelinePort.reorder.mock.calls).toEqual([]);
  });

  it('persists a valid permutation via the port', async () => {
    const reordered = [
      { ...b, position: 0 },
      { ...a, position: 1 },
    ];
    guidelinePort.list.mockResolvedValue([a, b]);
    guidelinePort.reorder.calledWith([b.id, a.id]).mockResolvedValue(reordered);

    await expect(useCase.execute([b.id, a.id])).resolves.toEqual(reordered);
    expect(guidelinePort.reorder.mock.calls).toEqual([[[b.id, a.id]]]);
  });
});
