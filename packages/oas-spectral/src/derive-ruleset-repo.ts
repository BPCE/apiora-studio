export type DerivedRulesetRepo = {
  repoUrl: string;
  ref: string;
};

/** Derive a git clone URL from a GitHub raw ruleset file URL. */
export const deriveGitHubRepoFromRawUrl = (
  rawUrl: string,
): DerivedRulesetRepo | null => {
  const parsed = new URL(rawUrl);
  if (parsed.hostname !== 'raw.githubusercontent.com') {
    return null;
  }

  const segments = parsed.pathname.split('/').filter(Boolean);
  if (segments.length < 4) {
    return null;
  }

  const org = segments[0];
  const repo = segments[1];
  const ref = segments[2];
  if (!org || !repo || !ref) {
    return null;
  }

  return {
    repoUrl: `https://github.com/${org}/${repo}.git`,
    ref,
  };
};

export const mainRulesetFileNameFromUrl = (rulesetUrl: string): string => {
  const pathname = new URL(rulesetUrl).pathname;
  const fileName = pathname.split('/').pop();
  if (!fileName) {
    throw new Error(`Could not resolve main ruleset file name from URL: ${rulesetUrl}`);
  }

  return fileName;
};
