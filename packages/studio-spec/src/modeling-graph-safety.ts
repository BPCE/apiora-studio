/** Processing budgets, independent of how many levels the visual tree has expanded. */
export const MODELING_GRAPH_LIMITS = { depth: 256, nodes: 1_000_000 } as const;
export const MODELING_UNSAFE_MESSAGE =
  'This YAML graph cannot be edited safely in Modeling. Its content is preserved. Use Code Editor to correct unsupported values, cycles or excessive nesting and alias expansion.';

export interface ModelingGraphSafety {
  safe: boolean;
  reason: 'cycle' | 'depth' | 'size' | 'expansion' | 'non-json' | 'precision' | null;
  shared: WeakSet<object>;
  expandedNodes: number;
}

/** Inspect object identity before any recursive projection, clone, stringify or noRefs dump. */
export function inspectModelingGraph(root: unknown): ModelingGraphSafety {
  const shared = new WeakSet<object>();
  const visiting = new WeakSet<object>();
  const weights = new WeakMap<object, number>();
  const stack = [{ value: root, depth: 0, exit: false }];
  let count = 0;
  const failure = (reason: ModelingGraphSafety['reason']): ModelingGraphSafety => ({
    safe: false,
    reason,
    shared,
    expandedNodes: MODELING_GRAPH_LIMITS.nodes + 1,
  });
  while (stack.length) {
    const frame = stack.pop();
    if (frame && typeof frame.value === 'number' && !Number.isFinite(frame.value))
      return failure('non-json');
    if (
      frame &&
      (typeof frame.value === 'bigint' ||
        (typeof frame.value === 'number' &&
          Number.isInteger(frame.value) &&
          !Number.isSafeInteger(frame.value)))
    )
      return failure('precision');
    if (!frame || !frame.value || typeof frame.value !== 'object') continue;
    const value = frame.value;
    if (frame.depth > MODELING_GRAPH_LIMITS.depth) return failure('depth');
    if (frame.exit) {
      let weight = 1;
      for (const child of Object.values(value))
        weight += child && typeof child === 'object' ? (weights.get(child) ?? 1) : 1;
      if (weight > MODELING_GRAPH_LIMITS.nodes) return failure('expansion');
      weights.set(value, weight);
      visiting.delete(value);
      continue;
    }
    if (visiting.has(value)) return failure('cycle');
    if (weights.has(value)) {
      shared.add(value);
      continue;
    }
    count += 1;
    if (count > MODELING_GRAPH_LIMITS.nodes) return failure('size');
    visiting.add(value);
    stack.push({ ...frame, exit: true });
    for (const child of Object.values(value))
      stack.push({ value: child, depth: frame.depth + 1, exit: false });
  }
  return {
    safe: true,
    reason: null,
    shared,
    expandedNodes: root && typeof root === 'object' ? (weights.get(root) ?? 1) : 1,
  };
}

export function assertSafeModelingGraph(value: unknown): void {
  if (!inspectModelingGraph(value).safe) throw new Error(MODELING_UNSAFE_MESSAGE);
}

/** A shared anchor is edited only in Code Editor; no implicit change-all or alias expansion. */
export function containsSharedModelingNode(value: unknown, shared: WeakSet<object>): boolean {
  const pending = [value];
  const seen = new WeakSet<object>();
  while (pending.length) {
    const node = pending.pop();
    if (!node || typeof node !== 'object' || seen.has(node)) continue;
    if (shared.has(node)) return true;
    seen.add(node);
    pending.push(...Object.values(node));
  }
  return false;
}
