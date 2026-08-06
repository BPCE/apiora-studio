# @apiora/oas-parser

Fast OpenAPI syntax and structural validation. No Spectral. Runs in the browser, Node, and VS Code.

Part of the OpenAPI stack with `@apiora/oas-diagnostics` (shared problem format) and `@apiora/oas-spectral` (Spectral lint). Governance rules live in `@apiora/oas-spectral`, not here.

| Package | Role |
|---------|------|
| `@apiora/oas-diagnostics` | Shared `CheckProblem` / `OpenApiDiagnostic` types and helpers |
| **`@apiora/oas-parser`** | **This package:** YAML parse + structural rules (`checkOpenApi`) |
| `@apiora/oas-spectral` | Spectral lint + ruleset resolution (Node only) |

In the Apiora app: editor Problems on type, `PUT /spec` admission (`validateProjectSpecYaml`).

## What `@apiora/oas-parser` checks

| Level | Scope |
|-------|--------|
| `syntax` (default for API admission) | Valid YAML, root object |
| `structural` (default for editors) | `openapi`, `info`, `paths`, `servers`, … |

## Install (monorepo)

```json
{
  "dependencies": {
    "@apiora/oas-parser": "workspace:*"
  }
}
```

Build `@apiora/oas-diagnostics` first, then:

```bash
pnpm --filter @apiora/oas-diagnostics build
pnpm --filter @apiora/oas-parser build
```

## Usage

```ts
import { checkOpenApi, validateProjectSpecYaml } from '@apiora/oas-parser';

const result = checkOpenApi(yamlText, { level: 'structural' });
// { ok, document, problems: [{ severity, code, message, line?, column? }] }

const admission = validateProjectSpecYaml(yamlText);
// { valid: true } | { valid: false, message }
```

Problems use types from `@apiora/oas-diagnostics` (`CheckProblem`).

Project lifecycle helpers:

```ts
import {
  buildInitialOpenApiSpecYaml,
  updateOpenApiInfoTitleInYaml,
} from '@apiora/oas-parser';
```

## VS Code extension

Register a document validator for `yaml` / `openapi` files.

```ts
import * as vscode from 'vscode';
import { checkOpenApi } from '@apiora/oas-parser';

function validateOpenApiDocument(document: vscode.TextDocument): vscode.Diagnostic[] {
  const result = checkOpenApi(document.getText(), { level: 'structural' });

  return result.problems.map((problem) => {
    const line = Math.max(0, (problem.line ?? 1) - 1);
    const column = Math.max(0, (problem.column ?? 1) - 1);
    const range = new vscode.Range(line, column, line, Number.MAX_SAFE_INTEGER);
    const severity =
      problem.severity === 'error'
        ? vscode.DiagnosticSeverity.Error
        : problem.severity === 'warn'
          ? vscode.DiagnosticSeverity.Warning
          : vscode.DiagnosticSeverity.Information;

    return new vscode.Diagnostic(range, problem.message, severity);
  });
}

// vscode.languages.createDiagnosticCollection('apiora-oas-parser')
// Run on onDidChangeTextDocument (debounced) and onDidOpenTextDocument
```

Recommended UX:

- **on type** (debounced 300 ms): `@apiora/oas-parser` (`checkOpenApi`)
- **on save**: `@apiora/oas-spectral` (`lintOpenApiContent`)

## Scripts

| Script | Action |
|--------|--------|
| `pnpm build` | Build `dist/` |
| `pnpm test` | Unit tests |

## Related packages

- `@apiora/oas-diagnostics` - problem types, JSON Pointer and line helpers
- `@apiora/oas-spectral` - Spectral lint runner (Node)
