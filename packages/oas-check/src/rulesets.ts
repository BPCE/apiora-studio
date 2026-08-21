import type { CheckProblem } from '@apiora/oas-diagnostics';

export const OAS_CHECK_RULESET_IDS = ['bpce-strict', 'oas-recommended', 'lightweight'] as const;

export type OasCheckRulesetId = (typeof OAS_CHECK_RULESET_IDS)[number];

export type StyleSeverity = Extract<CheckProblem['severity'], 'error' | 'warn'>;

export interface StyleRuleToggle {
  enabled: boolean;
  severity: StyleSeverity;
}

export interface OasCheckRuleset {
  id: OasCheckRulesetId;
  label: string;
  requireOperationId: StyleRuleToggle;
  requireSummary: StyleRuleToggle;
  requireTags: StyleRuleToggle;
  require4xx: StyleRuleToggle;
}

export const OAS_CHECK_RULESETS: Record<OasCheckRulesetId, OasCheckRuleset> = {
  'bpce-strict': {
    id: 'bpce-strict',
    label: 'BPCE strict',
    requireOperationId: { enabled: true, severity: 'error' },
    requireSummary: { enabled: true, severity: 'warn' },
    requireTags: { enabled: true, severity: 'warn' },
    require4xx: { enabled: true, severity: 'warn' },
  },
  'oas-recommended': {
    id: 'oas-recommended',
    label: 'OAS recommended',
    requireOperationId: { enabled: true, severity: 'warn' },
    requireSummary: { enabled: true, severity: 'warn' },
    requireTags: { enabled: false, severity: 'warn' },
    require4xx: { enabled: false, severity: 'warn' },
  },
  lightweight: {
    id: 'lightweight',
    label: 'Lightweight',
    requireOperationId: { enabled: false, severity: 'warn' },
    requireSummary: { enabled: false, severity: 'warn' },
    requireTags: { enabled: false, severity: 'warn' },
    require4xx: { enabled: false, severity: 'warn' },
  },
};

export const OAS_CHECK_RULESET_OPTIONS: ReadonlyArray<{
  id: OasCheckRulesetId;
  label: string;
}> = OAS_CHECK_RULESET_IDS.map((id) => ({
  id,
  label: OAS_CHECK_RULESETS[id].label,
}));

export const isOasCheckRulesetId = (value: string): value is OasCheckRulesetId =>
  (OAS_CHECK_RULESET_IDS as readonly string[]).includes(value);

export const resolveOasCheckRuleset = (value: string | null | undefined): OasCheckRuleset => {
  if (value && isOasCheckRulesetId(value)) {
    return OAS_CHECK_RULESETS[value];
  }
  return OAS_CHECK_RULESETS['bpce-strict'];
};
