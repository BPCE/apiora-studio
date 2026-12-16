import type { OpenApiDiagnostic } from './types';

/** Evidence attached to a particular durable execution, never a project's latest display. */
export interface LintAnalysisEvidence {
  jobId: string;
  projectId: string;
  revision: string;
  generation: string;
  snapshotHash: string | null;
  rulesetVersionId: string;
  bundleHash: string | null;
  policyId: string;
  protocolVersion: number;
  engineId: string;
  status: string;
  quality: 'complete' | 'degraded' | 'failed' | null;
  raw: OpenApiDiagnostic[] | null;
  studio: OpenApiDiagnostic[] | null;
}

const key = (d: OpenApiDiagnostic) =>
  JSON.stringify([d.code, d.severity, d.path, d.message]);
const fromKey = (value: string): OpenApiDiagnostic => {
  const [code, severity, path, message] = JSON.parse(value) as [
    string,
    OpenApiDiagnostic['severity'],
    string,
    string,
  ];
  return { code, severity, path, message };
};
const multiset = (diagnostics: OpenApiDiagnostic[], positions = false) =>
  diagnostics
    .map((d) =>
      positions
        ? JSON.stringify([key(d), d.line ?? null, d.column ?? null])
        : key(d),
    )
    .sort();
const same = (a: string[], b: string[]) =>
  JSON.stringify(a) === JSON.stringify(b);

export function compareDiagnostics(
  left: OpenApiDiagnostic[],
  right: OpenApiDiagnostic[],
) {
  // Sorted multisets retain duplicate diagnostics and duplicate positions.
  const a = multiset(left),
    b = multiset(right);
  const onlyLeft: string[] = [],
    onlyRight: string[] = [];
  let i = 0,
    j = 0;

  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      i++;
      j++;
    } else if (j >= b.length || (i < a.length && a[i]! < b[j]!))
      onlyLeft.push(a[i++]!);
    else onlyRight.push(b[j++]!);
  }

  const groups = new Map<string, [OpenApiDiagnostic[], OpenApiDiagnostic[]]>();

  for (const [side, diagnostics] of [
    [0, left],
    [1, right],
  ] as const)
    for (const d of diagnostics) {
      const group = groups.get(key(d)) ?? [[], []];
      group[side].push(d);
      groups.set(key(d), group);
    }

  let compared = 0,
    positionsDiffer = false;

  for (const [l, r] of groups.values()) {
    // Pair positions only inside equal diagnostic multisets with positions on both sides.
    if (
      !l.length ||
      l.length !== r.length ||
      [...l, ...r].some((d) => d.line === undefined && d.column === undefined)
    )
      continue;

    compared += l.length;
    positionsDiffer ||= !same(multiset(l, true), multiset(r, true));
  }

  return {
    identical: !onlyLeft.length && !onlyRight.length,
    onlyLeft: onlyLeft.map(fromKey),
    onlyRight: onlyRight.map(fromKey),
    positions: {
      status: positionsDiffer
        ? 'different'
        : !left.length && !right.length
          ? 'identical'
          : !compared
            ? 'unavailable'
            : compared === left.length && compared === right.length
              ? 'identical'
              : 'partial',
      compared,
      leftAvailable: left.filter(
        (d) => d.line !== undefined || d.column !== undefined,
      ).length,
      rightAvailable: right.filter(
        (d) => d.line !== undefined || d.column !== undefined,
      ).length,
    },
  };
}

export function compareLintAnalyses(
  legacy: LintAnalysisEvidence,
  shadow: LintAnalysisEvidence,
) {
  const reasons: string[] = [];

  for (const field of [
    'projectId',
    'revision',
    'generation',
    'snapshotHash',
    'rulesetVersionId',
    'bundleHash',
    'policyId',
    'protocolVersion',
  ] as const)
    if (legacy[field] !== shadow[field]) reasons.push(`different-${field}`);

  if (
    !legacy.snapshotHash ||
    !shadow.snapshotHash ||
    !legacy.bundleHash ||
    !shadow.bundleHash
  )
    reasons.push('missing-immutable-input');

  if (
    legacy.engineId !== 'spectral-legacy-v1' ||
    !/^spectral-piscina-v1:[a-f0-9]{64}$/.test(shadow.engineId)
  )
    reasons.push('unexpected-engine');

  if (legacy.policyId !== 'studio-v1' || legacy.protocolVersion !== 1)
    reasons.push('unsupported-policy-or-protocol');

  const { raw: _lr, studio: _ls, ...legacyIdentity } = legacy;
  const { raw: _vr, studio: _vs, ...shadowIdentity } = shadow;
  const evidence = { legacy: legacyIdentity, shadow: shadowIdentity };

  if (reasons.length)
    return { status: 'not-comparable' as const, reasons, evidence };

  if (
    [legacy, shadow].some(
      (a) =>
        a.quality === 'degraded' ||
        a.quality === 'failed' ||
        a.status === 'degraded' ||
        a.status === 'failed',
    )
  )
    return {
      status: 'unhealthy' as const,
      reasons: ['degraded-or-failed-analysis'],
      evidence,
    };

  if (
    [legacy, shadow].some(
      (a) =>
        a.status !== 'succeeded' ||
        a.quality !== 'complete' ||
        !a.raw ||
        !a.studio,
    )
  )
    return {
      status: 'not-comparable' as const,
      reasons: ['missing-complete-execution'],
      evidence,
    };

  const raw = compareDiagnostics(legacy.raw!, shadow.raw!);
  const studio = compareDiagnostics(legacy.studio!, shadow.studio!);
  const positions = [raw.positions.status, studio.positions.status];
  const different =
    !raw.identical || !studio.identical || positions.includes('different');
  const incomplete = positions.some(
    (status) => status === 'unavailable' || status === 'partial',
  );
  return {
    status: different
      ? ('different' as const)
      : incomplete
        ? ('not-comparable' as const)
        : ('identical' as const),
    reasons:
      different && positions.includes('different')
        ? ['different-positions']
        : !different && incomplete
          ? ['incomplete-positions']
          : [],
    raw,
    studio,
    evidence,
  };
}
