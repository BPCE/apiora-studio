import {
  checkProblemsToWorkbenchSeverity,
  type CheckProblem,
} from "@apiora/oas-diagnostics";
import { checkOpenApi } from "@apiora/oas-parser";

export type YamlParseProblem = {
  message: string;
  line?: number;
  column?: number;
  severity: "error" | "warning" | "info";
  code?: string;
};

export type YamlParseResult =
  | { ok: true; doc: Record<string, unknown> }
  | { ok: false; problems: YamlParseProblem[] };

const toWorkbenchProblem = (problem: CheckProblem): YamlParseProblem => ({
  message: problem.message,
  line: problem.line,
  column: problem.column,
  severity: checkProblemsToWorkbenchSeverity(problem.severity),
  code: problem.code,
});

export function parseYamlText(text: string): YamlParseResult {
  const result = checkOpenApi(text, { level: "structural" });
  if (result.ok) {
    return { ok: true, doc: result.document ?? {} };
  }

  return {
    ok: false,
    problems: result.problems.map(toWorkbenchProblem),
  };
}

export function checkOpenApiForEditor(text: string): YamlParseProblem[] {
  const trimmed = String(text ?? "").trim();
  if (!trimmed) {
    return [];
  }

  const result = checkOpenApi(text, { level: "structural" });
  return result.problems.map(toWorkbenchProblem);
}
