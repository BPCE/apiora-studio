import {
  inspectModelingGraph,
  MODELING_GRAPH_LIMITS,
  MODELING_UNSAFE_MESSAGE,
} from './modeling-graph-safety';
import { isAlias, isMap, isScalar, isSeq, parseDocument } from 'yaml';
import type { Document, Node } from 'yaml';
import type { ModelingYamlPath } from './modeling-yaml-order';

export interface ModelingYamlSafety {
  safe: boolean;
  readOnlyPaths: ModelingYamlPath[];
  message: string | null;
  readOnlySchemaNames: ReadonlySet<string>;
}

/** Inspect native YAML before a partial form adapter or noRefs serializer can traverse it. */
export function inspectModelingYaml(source: string, parsed?: Document): ModelingYamlSafety {
  const refused: ModelingYamlSafety = {
    safe: false,
    readOnlyPaths: [],
    message: MODELING_UNSAFE_MESSAGE,
    readOnlySchemaNames: new Set(),
  };
  try {
    const document = parsed ?? parseDocument(source);
    if (document.errors.length) return refused;
    const aliases = new WeakSet<object>();
    const stack: { node: Node | null; depth: number; path: ModelingYamlPath }[] = [
      { node: document.contents, depth: 0, path: [] },
    ];
    const locations: { node: object; path: ModelingYamlPath }[] = [];
    let count = 0;
    while (stack.length) {
      const entry = stack.pop();
      if (!entry?.node) continue;
      if (entry.depth > MODELING_GRAPH_LIMITS.depth || ++count > MODELING_GRAPH_LIMITS.nodes)
        return refused;
      if (
        entry.node.tag &&
        !['str', 'int', 'float', 'bool', 'null', 'map', 'seq'].some(
          (tag) => entry.node?.tag === `tag:yaml.org,2002:${tag}`,
        )
      )
        return refused;
      locations.push({ node: entry.node, path: entry.path });
      if (isAlias(entry.node)) {
        const target = entry.node.resolve(document);
        if (!target) return refused;
        aliases.add(target);
      }
      if (isMap(entry.node)) {
        if (
          entry.node.items.some(
            (pair) => pair.key !== null && typeof pair.key === 'object' && !isScalar(pair.key),
          )
        )
          return refused;
        for (const pair of entry.node.items)
          if (pair.value && typeof pair.value === 'object')
            stack.push({
              node: pair.value as Node,
              depth: entry.depth + 1,
              path: [...entry.path, String(pair.key)],
            });
      } else if (isSeq(entry.node)) {
        entry.node.items.forEach((child, index) => {
          if (child && typeof child === 'object')
            stack.push({
              node: child as Node,
              depth: entry.depth + 1,
              path: [...entry.path, index],
            });
        });
      }
    }
    if (!inspectModelingGraph(document.toJS({ maxAliasCount: 100 })).safe) return refused;
    const schemas = document.getIn(
      document.has('swagger') ? ['definitions'] : ['components', 'schemas'],
      true,
    );
    const readOnlySchemaNames = new Set<string>();
    if (isMap(schemas)) {
      for (const pair of schemas.items) {
        const nodes = [pair.value];
        while (nodes.length) {
          const node = nodes.pop();
          if (!node || typeof node !== 'object') continue;
          if (isAlias(node) || aliases.has(node)) {
            readOnlySchemaNames.add(String(pair.key));
            break;
          }
          nodes.push(...children(node as Node));
        }
      }
    }
    return {
      safe: true,
      message: null,
      readOnlySchemaNames,
      readOnlyPaths: locations
        .filter((entry) => isAlias(entry.node) || aliases.has(entry.node))
        .map((entry) => entry.path),
    };
  } catch {
    return refused;
  }
}

function children(node: Node): Node[] {
  if (isMap(node))
    return node.items.flatMap((pair) =>
      pair.value && typeof pair.value === 'object' ? [pair.value as Node] : [],
    );
  if (isSeq(node))
    return node.items.filter((item): item is Node => !!item && typeof item === 'object');
  return [];
}
