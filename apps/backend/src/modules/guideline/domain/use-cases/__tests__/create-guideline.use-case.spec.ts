import { mock, mockReset } from 'jest-mock-extended';

import type { MockProxy } from 'jest-mock-extended';

import { CreateGuidelineUseCase } from '@modules/guideline/domain/use-cases/create-guideline.use-case';

import type { GuidelinePort } from '@modules/guideline/domain/ports/guideline.port';

describe('[UNIT] CreateGuidelineUseCase', () => {
  let useCase: CreateGuidelineUseCase;
  const guidelinePort: MockProxy<GuidelinePort> = mock<GuidelinePort>();

  beforeEach(() => {
    mockReset(guidelinePort);
    useCase = new CreateGuidelineUseCase(guidelinePort);
  });

  it('persists the guideline via the port', async () => {
    const model = { title: 'Pagination', content: 'Use cursors.' };
    const created = {
      id: '11111111-1111-4111-8111-111111111111',
      title: model.title,
      content: model.content,
      position: 0,
      createdAt: new Date('2026-08-26T10:00:00.000Z'),
      updatedAt: new Date('2026-08-26T10:00:00.000Z'),
    };
    guidelinePort.create.calledWith(model).mockResolvedValue(created);

    await expect(useCase.execute(model)).resolves.toEqual(created);
    expect(guidelinePort.create.mock.calls).toEqual([[model]]);
  });
});
