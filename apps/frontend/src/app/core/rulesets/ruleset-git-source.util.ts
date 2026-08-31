export type DerivedRulesetGitSource = {
  repoUrl: string;
  ref: string;
  entryPath: string;
};

/**
 * Client-side helper: normalize a GitHub raw file URL into Git source fields.
 * Mirrors packages/oas-spectral deriveRulesetGitSourceFromUrl for admin UX.
 */
export const deriveGitSourceFromRawUrl = (
  rawUrl: string,
): DerivedRulesetGitSource | null => {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return null;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.hostname !== 'raw.githubusercontent.com') {
      return null;
    }

    const segments = parsed.pathname.split('/').filter(Boolean);
    if (segments.length < 4) {
      return null;
    }

    const [org, repo, ...rest] = segments;
    if (!org || !repo) {
      return null;
    }

    let ref: string;
    let entryPath: string;

    if (rest[0] === 'refs' && rest[1] === 'heads' && rest.length >= 4) {
      ref = rest[2]!;
      entryPath = rest.slice(3).join('/');
    } else {
      ref = rest[0]!;
      entryPath = rest.slice(1).join('/');
    }

    if (!ref || !entryPath) {
      return null;
    }

    return {
      repoUrl: `https://github.com/${org}/${repo}.git`,
      ref,
      entryPath,
    };
  } catch {
    return null;
  }
};

/** Suggest a human name from an entry path like rulesets/main-universal-ruleset.yaml */
export const suggestRulesetName = (entryPath: string): string => {
  const fileName = entryPath.split('/').pop() ?? entryPath;
  const base = fileName.replace(/\.ya?ml$/i, '');
  return base
    .split(/[-_]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
};
