import { readFile } from "node:fs/promises";

import {
  attachYamlPositions,
  mapSpectralDiagnostics,
  type OpenApiDiagnostic,
} from "@apiora/oas-diagnostics";
import { getDefaultRulesetRef } from "./constants";
import { expandMissingOperationIdDiagnostics } from "./expand-missing-operation-id-diagnostics";
import { mapSpectralRuntimeErrors } from "./map-spectral-runtime-errors";
import { resolveRuleset } from "./resolve-ruleset";
import { rulesetRefKey } from "./ruleset-ref-key";
import type { RulesetRef } from "./types";
import * as spectralCore from "@stoplight/spectral-core";
import type { Spectral as SpectralInstance } from "@stoplight/spectral-core";

// Spectral is CommonJS: Node ESM cannot infer its tslib re-exports.
const { Spectral } =
  (spectralCore as typeof spectralCore & { default?: typeof spectralCore })
    .default ?? spectralCore;

export interface LintOpenApiOptions {
  attachPositions?: boolean;
  rulesetRef?: RulesetRef;
}

const spectralByRulesetKey = new Map<string, SpectralInstance>();

const getSpectral = async (
  rulesetRef: RulesetRef,
): Promise<SpectralInstance> => {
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
  return (await lintOpenApiContentResult(content, options)).diagnostics;
};

export const lintOpenApiContentResult = async (
  content: string,
  options: LintOpenApiOptions = {},
): Promise<SpectralAnalysisResult> => {
  const rulesetRef = options.rulesetRef ?? getDefaultRulesetRef();
  return runSpectralResult(content, await getSpectral(rulesetRef), options);
};

export interface SpectralAnalysisResult {
  quality: "complete" | "degraded";
  diagnostics: OpenApiDiagnostic[];
}

// Preserve the array-returning public API for existing consumers.
export const lintOpenApiWithRuleset = async (
  content: string,
  ruleset: Awaited<ReturnType<typeof resolveRuleset>>,
  options: Pick<LintOpenApiOptions, "attachPositions"> = {},
): Promise<OpenApiDiagnostic[]> =>
  (await lintOpenApiWithRulesetResult(content, ruleset, options)).diagnostics;

export const lintOpenApiWithRulesetResult = async (
  content: string,
  ruleset: Awaited<ReturnType<typeof resolveRuleset>>,
  options: Pick<LintOpenApiOptions, "attachPositions"> = {},
): Promise<SpectralAnalysisResult> => {
  const spectral = new Spectral();
  spectral.setRuleset(ruleset);
  return runSpectralResult(content, spectral, options);
};

const runSpectralResult = async (
  content: string,
  spectral: SpectralInstance,
  options: Pick<LintOpenApiOptions, "attachPositions">,
): Promise<SpectralAnalysisResult> => {
  let results;

  try {
    results = await spectral.run(content);
  } catch (error) {
    const diagnostics = expandMissingOperationIdDiagnostics(
      content,
      mapSpectralRuntimeErrors(error),
    );

    if (options.attachPositions === false) {
      return { quality: "degraded", diagnostics };
    }

    return {
      quality: "degraded",
      diagnostics: attachYamlPositions(diagnostics, content),
    };
  }

  const diagnostics = mapSpectralDiagnostics(results);

  if (options.attachPositions === false) {
    return { quality: "complete", diagnostics };
  }

  return {
    quality: "complete",
    diagnostics: attachYamlPositions(diagnostics, content),
  };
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
