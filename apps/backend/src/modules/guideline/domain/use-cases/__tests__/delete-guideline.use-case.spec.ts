import { mock, mockReset } from 'jest-mock-extended';

import type { MockProxy } from 'jest-mock-extended';

import { GuidelineNotFoundError } from '@modules/guideline/domain/errors/guideline.error';
import { DeleteGuidelineUseCase } from '@modules/guideline/domain/use-cases/delete-guideline.use-case';

import type { GuidelinePort } from '@modules/guideline/domain/ports/guideline.port';

describe('[UNIT] DeleteGuidelineUseCase', () => {
  let useCase: DeleteGuidelineUseCase;
  const guidelinePort: MockProxy<GuidelinePort> = mock<GuidelinePort>();

  beforeEach(() => {
    mockReset(guidelinePort);
    useCase = new DeleteGuidelineUseCase(guidelinePort);
  });

  it('deletes an existing guideline', async () => {
    const id = 'f47ac10b-58cc-4372-a567-0e02b2c3d479';
    guidelinePort.deleteById.calledWith(id).mockResolvedValue(true);

    await expect(useCase.execute(id)).resolves.toBeUndefined();
  });

  it('throws when the guideline does not exist', async () => {
    const id = 'f47ac10b-58cc-4372-a567-0e02b2c3d479';
    guidelinePort.deleteById.calledWith(id).mockResolvedValue(false);

    await expect(useCase.execute(id)).rejects.toBeInstanceOf(
      GuidelineNotFoundError,
    );
  });
});
