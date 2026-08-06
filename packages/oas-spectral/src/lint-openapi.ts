import { readFile } from "node:fs/promises";

import {
  attachYamlPositions,
  mapSpectralDiagnostics,
  type OpenApiDiagnostic,
} from "@apiora/oas-diagnostics";
import { getDefaultRulesetRef } from "./constants";
import { resolveRuleset } from "./resolve-ruleset";
import { rulesetRefKey } from "./ruleset-ref-key";
import type { RulesetRef } from "./types";
import { Spectral } from "@stoplight/spectral-core";

export interface LintOpenApiOptions {
  attachPositions?: boolean;
  rulesetRef?: RulesetRef;
}

const spectralByRulesetKey = new Map<string, Spectral>();

const getSpectral = async (rulesetRef: RulesetRef): Promise<Spectral> => {
  const cacheKey = rulesetRefKey(rulesetRef);
  const cached = spectralByRulesetKey.get(cacheKey);
  if (cached) {
    return cached;
  }

  const instance = new Spectral();
  instance.setRuleset(await resolveRuleset(rulesetRef));
  spectralByRulesetKey.set(cacheKey, instance);
  return instance;
};

export const lintOpenApiContent = async (
  content: string,
  options: LintOpenApiOptions = {},
): Promise<OpenApiDiagnostic[]> => {
  const rulesetRef = options.rulesetRef ?? getDefaultRulesetRef();
  const spectral = await getSpectral(rulesetRef);
  const results = await spectral.run(content);
  const diagnostics = mapSpectralDiagnostics(results);

  if (options.attachPositions === false) {
    return diagnostics;
  }

  return attachYamlPositions(diagnostics, content);
};

export const lintOpenApiFile = async (
  filePath: string,
  options: LintOpenApiOptions = {},
): Promise<OpenApiDiagnostic[]> => {
  const content = await readFile(filePath, "utf8");
  return lintOpenApiContent(content, options);
};

export const resetSpectralRunnerForTests = (): void => {
  spectralByRulesetKey.clear();
};
