import type { OpenApiDocument } from './info';
import { renameModelingSchemaRef } from './modeling-schema-ref';
import { modelingSchemaReferencePaths } from './modeling-schema-reference-paths';

/** Copy only reference ancestors; never mutate the form proposal or normalize opaque values. */
export function prepareModelingRenameProposal(
  proposal: OpenApiDocument,
  from: string,
  to: string,
): OpenApiDocument {
  const result = { ...proposal };
  const copies = new WeakMap<object, object>([[proposal, result]]);
  for (const path of modelingSchemaReferencePaths(proposal, from)) {
    let source: object = proposal;
    let target: object = result;
    for (const key of path.slice(0, -1)) {
      const child: unknown = Reflect.get(source, key);
      if (!child || typeof child !== 'object') throw new Error('Invalid schema reference path.');
      let copy = copies.get(child);
      if (!copy) {
        copy = Array.isArray(child) ? [...child] : { ...child };
        copies.set(child, copy);
      }
      Object.defineProperty(target, key, {
        value: copy,
        writable: true,
        enumerable: true,
        configurable: true,
      });
      source = child;
      target = copy;
    }
    const key = path.at(-1);
    if (key === undefined) continue;
    const ref: unknown = Reflect.get(source, key);
    if (typeof ref !== 'string') continue;
    Object.defineProperty(target, key, {
      value: renameModelingSchemaRef(ref, from, to),
      writable: true,
      enumerable: true,
      configurable: true,
    });
  }
  return result;
}
