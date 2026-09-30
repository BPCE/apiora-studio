import { mock, mockReset } from 'jest-mock-extended';

import type { MockProxy } from 'jest-mock-extended';

import { GuidelineNotFoundError } from '@modules/guideline/domain/errors/guideline.error';
import { UpdateGuidelineUseCase } from '@modules/guideline/domain/use-cases/update-guideline.use-case';

import type { GuidelinePort } from '@modules/guideline/domain/ports/guideline.port';

describe('[UNIT] UpdateGuidelineUseCase', () => {
  let useCase: UpdateGuidelineUseCase;
  const guidelinePort: MockProxy<GuidelinePort> = mock<GuidelinePort>();

  beforeEach(() => {
    mockReset(guidelinePort);
    useCase = new UpdateGuidelineUseCase(guidelinePort);
  });

  it('returns the updated guideline', async () => {
    const id = '11111111-1111-4111-8111-111111111111';
    const model = { title: 'Pagination', content: 'Use cursors.' };
    const updated = {
      id,
      title: model.title,
      content: model.content,
      position: 0,
      createdAt: new Date('2026-08-26T10:00:00.000Z'),
      updatedAt: new Date('2026-08-26T11:00:00.000Z'),
    };
    guidelinePort.update.calledWith(id, model).mockResolvedValue(updated);

    await expect(useCase.execute(id, model)).resolves.toEqual(updated);
  });

  it('throws when the guideline does not exist', async () => {
    const id = '11111111-1111-4111-8111-111111111111';
    const model = { title: 'Pagination', content: 'Use cursors.' };
    guidelinePort.update.calledWith(id, model).mockResolvedValue(null);

    await expect(useCase.execute(id, model)).rejects.toBeInstanceOf(
      GuidelineNotFoundError,
    );
  });
});
