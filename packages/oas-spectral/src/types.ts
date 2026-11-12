export const BUILTIN_RULESET_IDS = ["oas-default"] as const;

export type BuiltinRulesetId = (typeof BUILTIN_RULESET_IDS)[number];

export type RulesetRef =
  | { kind: "builtin"; id: BuiltinRulesetId }
  | { kind: "file"; path: string }
  | { kind: "bundle"; path: string; hash: string };
