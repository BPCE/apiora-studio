import type { OpenApiDiagnostic } from '@apiora/oas-diagnostics';

export const SPECTRAL_RUNTIME_ERROR_CODE = 'spectral-ruleset-runtime';

const extractFunctionError = (
  message: string,
): { functionName?: string; detail?: string } => {
  const match = message.match(
    /Function \\"([^"]+)\\" threw an exception: (.+?)(?:"\)|$)/,
  );
  if (!match) {
    return { detail: message };
  }
  return { functionName: match[1], detail: match[2] };
};

const buildRuntimeDiagnosticMessage = (
  functionName: string | undefined,
  detail: string | undefined,
): string => {
  if (functionName === 'validateOpIDNaming') {
    return 'At least one operation is missing operationId (ruleset rule "validateOpIDNaming").';
  }

  if (functionName) {
    return `Ruleset function "${functionName}" crashed while linting the spec${
      detail ? `: ${detail}` : ''
    }.`;
  }

  return `Spectral ruleset runtime error${detail ? `: ${detail}` : ''}.`;
};

const runtimeDiagnosticFromError = (error: unknown): OpenApiDiagnostic => {
  const message = error instanceof Error ? error.message : String(error);
  const { functionName, detail } = extractFunctionError(message);

  return {
    severity: 'error',
    code: SPECTRAL_RUNTIME_ERROR_CODE,
    path: '#/paths',
    message: buildRuntimeDiagnosticMessage(functionName, detail ?? message),
  };
};

const dedupeRuntimeDiagnostics = (
  diagnostics: OpenApiDiagnostic[],
): OpenApiDiagnostic[] => {
  const seen = new Set<string>();
  return diagnostics.filter((diagnostic) => {
    const key = `${diagnostic.code}:${diagnostic.message}`;
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
};

export const mapSpectralRuntimeErrors = (error: unknown): OpenApiDiagnostic[] => {
  if (error instanceof AggregateError && error.errors.length > 0) {
    return dedupeRuntimeDiagnostics(
      error.errors.map((subError) => runtimeDiagnosticFromError(subError)),
    );
  }

  return [runtimeDiagnosticFromError(error)];
};
