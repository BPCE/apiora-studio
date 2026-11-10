/* eslint-disable @typescript-eslint/unbound-method -- Assertions inspect jest-mock-extended spies, without invoking detached methods. */
import { mock } from 'jest-mock-extended';

import { summarizeOasDiagnostics } from '../../helpers/summarize-oas-diagnostics';
import { CheckOasUseCase } from '../check-oas.use-case';

import type { CheckJobPort } from '../../ports/check-job.port';

describe('CheckOasUseCase — asynchronous queue', () => {
  it('submits a workspace-scoped request and immediately returns its queued ticket', async () => {
    const jobs = mock<CheckJobPort>();
    const useCase = new CheckOasUseCase(jobs);
    const ticket = {
      jobId: 'id',
      status: 'queued' as const,
      quality: null,
      expiresAt: new Date().toISOString(),
      result: null,
    };
    jobs.create.mockResolvedValue(ticket);
    const input = { content: 'openapi: 3.0.3', requestId: 'request' };
    expect(await useCase.execute(input, 'workspace')).toEqual(ticket);
    expect(jobs.create).toHaveBeenCalledWith('workspace', input);
    await useCase.get('workspace', 'id');
    expect(jobs.get).toHaveBeenCalledWith('workspace', 'id');
  });

  it('keeps the response projection and complete severity counts while bounding problems', () => {
    const diagnostic = {
      severity: 'error' as const,
      code: 'business',
      message: 'Required',
      path: '#/info',
      line: 1,
      column: 1,
    };
    const result = summarizeOasDiagnostics(
      Array.from({ length: 2100 }, () => diagnostic),
      'ruleset',
    );
    expect(result.summary.error).toBe(2100);
    expect(result.problems).toHaveLength(2000);
    expect(result.problemsTruncated).toBe(true);
  });
});
