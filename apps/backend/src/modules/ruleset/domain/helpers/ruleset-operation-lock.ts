const operationTails = new Map<string, Promise<void>>();

/**
 * Serialize mutating operations for one ruleset in this API process.
 * The V1 backend is single-instance; a distributed lock is required before
 * running multiple API replicas.
 */
export const withRulesetOperationLock = async <T>(
  rulesetId: string,
  operation: () => Promise<T>,
): Promise<T> => {
  const previous = operationTails.get(rulesetId) ?? Promise.resolve();
  let releaseCurrent: () => void = () => undefined;
  const current = new Promise<void>((resolve) => {
    releaseCurrent = resolve;
  });
  operationTails.set(rulesetId, current);

  await previous.catch(() => undefined);
  try {
    return await operation();
  } finally {
    releaseCurrent();
    if (operationTails.get(rulesetId) === current) {
      operationTails.delete(rulesetId);
    }
  }
};
