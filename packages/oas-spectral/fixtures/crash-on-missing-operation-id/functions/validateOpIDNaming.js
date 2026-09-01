/**
 * Minimal fixture mirroring DigitalOcean's validateOpIDNaming crash when
 * operationId is undefined (used by package unit tests in CI).
 */
export default (input) => {
  const operationId = input.operationId;
  const suffix = operationId.split('_')[1];
  if (!suffix) {
    return [{ message: 'operationId suffix is missing' }];
  }
};
