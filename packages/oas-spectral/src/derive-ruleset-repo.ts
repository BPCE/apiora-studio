export type DerivedRulesetRepo = {
  repoUrl: string;
  ref: string;
};

export type RulesetGitSource = {
  repoUrl: string;
  ref: string;
  /**
   * Path inside the repo to the Spectral entry file.
   * Optional on input: the importer auto-detects well-known locations when omitted.
   */
  entryPath?: string;
};

const looksLikeGitCloneUrl = (url: string): boolean => {
  try {
    const { pathname } = new URL(url);
    if (/\.ya?ml$/i.test(pathname)) {
      return false;
    }
    const lower = pathname.toLowerCase();
    return lower.endsWith('.git') || lower.includes('/scm/');
  } catch {
    return false;
  }
};

const parseGitHubRawPath = (
  pathname: string,
): { org: string; repo: string; ref: string; entryPath: string } | null => {
  const segments = pathname.split('/').filter(Boolean);
  if (segments.length < 4) {
    return null;
  }

  const org = segments[0];
  const repo = segments[1];
  if (!org || !repo) {
    return null;
  }

  if (segments[2] === 'refs' && segments[3] === 'heads' && segments.length >= 6) {
    const ref = segments[4];
    const entryPath = segments.slice(5).join('/');
    if (!ref || !entryPath) {
      return null;
    }
    return { org, repo, ref, entryPath };
  }

  const ref = segments[2];
  const entryPath = segments.slice(3).join('/');
  if (!ref || !entryPath) {
    return null;
  }

  return { org, repo, ref, entryPath };
};

/** Derive a git clone URL from a GitHub raw ruleset file URL. */
export const deriveGitHubRepoFromRawUrl = (
  rawUrl: string,
): DerivedRulesetRepo | null => {
  const parsed = new URL(rawUrl);
  if (parsed.hostname !== 'raw.githubusercontent.com') {
    return null;
  }

  const path = parseGitHubRawPath(parsed.pathname);
  if (!path) {
    return null;
  }

  return {
    repoUrl: `https://github.com/${path.org}/${path.repo}.git`,
    ref: path.ref,
  };
};

export const mainRulesetFileNameFromUrl = (rulesetUrl: string): string => {
  const pathname = new URL(rulesetUrl).pathname;
  const fileName = pathname.split('/').pop();
  if (!fileName) {
    throw new Error(
      `Could not resolve main ruleset file name from URL: ${rulesetUrl}`,
    );
  }

  return fileName;
};

/**
 * Normalize a Git clone URL or GitHub raw file URL into structured Git source.
 * Returns null when the URL cannot be mapped to a Git repository.
 */
export const deriveRulesetGitSourceFromUrl = (
  url: string,
  refOverride?: string,
): RulesetGitSource | null => {
  const trimmed = url.trim();
  if (!trimmed) {
    return null;
  }

  if (trimmed.startsWith('file:')) {
    return null;
  }

  if (looksLikeGitCloneUrl(trimmed)) {
    return {
      repoUrl: trimmed,
      ref: refOverride?.trim() || 'main',
    };
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.hostname !== 'raw.githubusercontent.com') {
      return null;
    }

    const path = parseGitHubRawPath(parsed.pathname);
    if (!path) {
      return null;
    }

    return {
      repoUrl: `https://github.com/${path.org}/${path.repo}.git`,
      ref: refOverride?.trim() || path.ref,
      entryPath: path.entryPath,
    };
  } catch {
    return null;
  }
};
