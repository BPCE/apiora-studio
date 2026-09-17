/**
 * Run package ESLint only on staged files (same checks as CI package lint).
 * @param {string[]} files
 * @param {string} filter
 */
function eslintFix(files, filter) {
  const lintable = files.filter(
    (file) => !/(?:^|\/)eslint\.config\.[cm]?js$/.test(file),
  );
  if (lintable.length === 0) {
    return [];
  }

  const quoted = lintable.map((file) => JSON.stringify(file)).join(' ');
  return [`pnpm --filter ${filter} exec eslint --fix --max-warnings=0 ${quoted}`];
}

/** @type {import('lint-staged').Configuration} */
export default {
  'apps/backend/**/*.{ts,mts,cts,js,mjs,cjs}': (files) =>
    eslintFix(files, '@apiora/backend'),
  'apps/frontend/**/*.{ts,html}': (files) =>
    eslintFix(files, '@apiora/frontend'),
  'packages/studio-spec/src/**/*.ts': (files) => {
    if (files.length === 0) {
      return [];
    }
    const quoted = files.map((file) => JSON.stringify(file)).join(' ');
    return [`pnpm --filter @apiora/studio-spec exec prettier --write ${quoted}`];
  },
};
