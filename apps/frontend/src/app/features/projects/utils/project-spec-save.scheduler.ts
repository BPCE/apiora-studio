export interface SpecSaveSchedule {
  quietMs: number;
  maxWaitMs: number;
}

/** A bounded notification window in front of the existing serial PUT queue. No payload queue. */
export function createSpecSaveScheduler(
  commit: () => void,
  policy: SpecSaveSchedule,
): {
  schedule: () => void;
  flush: () => void;
  cancel: () => void;
  isPending: () => boolean;
} {
  let quiet: ReturnType<typeof setTimeout> | null = null;
  let deadline: ReturnType<typeof setTimeout> | null = null;
  const cancel = () => {
    if (quiet !== null) clearTimeout(quiet);
    if (deadline !== null) clearTimeout(deadline);
    quiet = null;
    deadline = null;
  };
  const flush = () => {
    const pending = deadline !== null;
    cancel();
    if (pending) commit();
  };
  return {
    schedule: () => {
      if (quiet !== null) clearTimeout(quiet);
      if (deadline === null) deadline = setTimeout(flush, policy.maxWaitMs);
      quiet = setTimeout(flush, policy.quietMs);
    },
    flush,
    cancel,
    isPending: () => deadline !== null,
  };
}
