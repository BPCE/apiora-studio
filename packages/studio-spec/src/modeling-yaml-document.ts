import { parseDocument } from 'yaml';
import type { Document } from 'yaml';
import { inspectModelingYaml } from './modeling-yaml-safety';
import type { ModelingYamlSafety } from './modeling-yaml-safety';

/** A derived snapshot of one exact local YAML draft, never a backend revision cache. */
export class ModelingYamlDocument {
  private constructor(
    readonly source: string,
    private readonly document: Document,
    readonly safety: ModelingYamlSafety,
  ) {}

  static parse(source: string): ModelingYamlDocument {
    const document = parseDocument(source, { uniqueKeys: true });
    return ModelingYamlDocument.fromMutation(source, document);
  }

  /** Adopt only a private transaction's AST, after validating the complete result. */
  static fromMutation(source: string, document: Document): ModelingYamlDocument {
    const safety = inspectModelingYaml(source, document);
    if (!safety.safe) throw new Error(safety.message ?? 'Cannot safely edit this YAML document.');
    return new ModelingYamlDocument(source, document, safety);
  }

  /** Failed operations discard this isolated copy; the published draft cannot be mutated. */
  fork(): Document {
    return this.document.clone();
  }
}
