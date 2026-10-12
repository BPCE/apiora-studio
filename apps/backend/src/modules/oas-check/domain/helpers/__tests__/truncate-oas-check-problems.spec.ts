import { truncateOasCheckProblems } from '../truncate-oas-check-problems';

describe('[UNIT] truncateOasCheckProblems', () => {
  it('returns the same list when under the cap', () => {
    const problems = [
      {
        severity: 'error' as const,
        code: 'a',
        message: 'a',
      },
    ];
    expect(truncateOasCheckProblems(problems, 10)).toEqual({
      problems,
      truncated: false,
    });
  });

  it('keeps a balanced sample across severities', () => {
    const problems = [
      ...Array.from({ length: 20 }, (_, index) => ({
        severity: 'error' as const,
        code: `e-${index}`,
        message: 'e',
      })),
      ...Array.from({ length: 20 }, (_, index) => ({
        severity: 'warn' as const,
        code: `w-${index}`,
        message: 'w',
      })),
      ...Array.from({ length: 20 }, (_, index) => ({
        severity: 'info' as const,
        code: `i-${index}`,
        message: 'i',
      })),
    ];

    const { problems: picked, truncated } = truncateOasCheckProblems(
      problems,
      9,
    );

    expect(truncated).toBe(true);
    expect(picked).toHaveLength(9);
    expect(picked.filter((item) => item.severity === 'error')).toHaveLength(3);
    expect(picked.filter((item) => item.severity === 'warn')).toHaveLength(3);
    expect(picked.filter((item) => item.severity === 'info')).toHaveLength(3);
  });
});
