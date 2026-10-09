/** Short ticks first, then 5s gaps (~3 min total) for large Spectral runs. */
export const PROJECT_LINT_POLL_DELAYS_MS: readonly number[] = (() => {
  const delays = [0, 150, 250, 400, 600, 1_000, 1_500, 2_000, 3_000];
  let elapsed = delays.reduce((sum, ms) => sum + ms, 0);
  while (elapsed < 180_000) {
    delays.push(5_000);
    elapsed += 5_000;
  }
  return delays;
})();
