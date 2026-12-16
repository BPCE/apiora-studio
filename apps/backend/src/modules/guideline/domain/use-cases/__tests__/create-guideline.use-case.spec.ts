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

  it('appends at position 0 when the catalogue is empty', async () => {
    const model = { title: 'Pagination', content: 'Use cursors.' };
    const created = {
      id: 'f47ac10b-58cc-4372-a567-0e02b2c3d479',
      title: model.title,
      content: model.content,
      position: 0,
      createdAt: new Date('2026-08-26T10:00:00.000Z'),
      updatedAt: new Date('2026-08-26T10:00:00.000Z'),
    };
    guidelinePort.findMaxPosition.mockResolvedValue(null);
    guidelinePort.create.mockResolvedValue(created);

    await expect(useCase.execute(model)).resolves.toEqual(created);
    expect(guidelinePort.findMaxPosition.mock.calls).toEqual([[]]);
    expect(guidelinePort.create.mock.calls).toEqual([
      [{ title: model.title, content: model.content, position: 0 }],
    ]);
  });

  it('appends after the current max position', async () => {
    const model = { title: 'Errors', content: 'Use problem+json.' };
    const created = {
      id: '550e8400-e29b-41d4-a716-446655440000',
      title: model.title,
      content: model.content,
      position: 3,
      createdAt: new Date('2026-08-26T10:00:00.000Z'),
      updatedAt: new Date('2026-08-26T10:00:00.000Z'),
    };
    guidelinePort.findMaxPosition.mockResolvedValue(2);
    guidelinePort.create.mockResolvedValue(created);

    await expect(useCase.execute(model)).resolves.toEqual(created);
    expect(guidelinePort.create.mock.calls).toEqual([
      [{ title: model.title, content: model.content, position: 3 }],
    ]);
  });
});
