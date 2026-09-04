/** Default HTTP access-token username for Bitbucket Server / Data Center. */
export const DEFAULT_BITBUCKET_GIT_USERNAME = 'x-token-auth';

/**
 * Strip userinfo (credentials) from an HTTPS Git URL so catalogue storage never
 * persists tokens pasted into the repository field.
 */
export const stripGitCredentialsFromUrl = (repoUrl: string): string => {
  const trimmed = repoUrl.trim();
  try {
    const url = new URL(trimmed);
    if (!url.username && !url.password) {
      return trimmed;
    }
    url.username = '';
    url.password = '';
    return url.toString();
  } catch {
    return trimmed;
  }
};

/**
 * Build an authenticated HTTPS clone URL:
 * `https://x-token-auth:<token>@host/scm/.../repo.git`
 *
 * Credentials are for the clone process only — persist the clean URL via
 * {@link stripGitCredentialsFromUrl}.
 */
export const buildAuthenticatedGitCloneUrl = (
  repoUrl: string,
  token: string,
  username: string = DEFAULT_BITBUCKET_GIT_USERNAME,
): string => {
  const cleanUrl = stripGitCredentialsFromUrl(repoUrl);
  const trimmedToken = token.trim();
  const trimmedUsername = username.trim() || DEFAULT_BITBUCKET_GIT_USERNAME;
  if (!trimmedToken) {
    return cleanUrl;
  }

  try {
    const url = new URL(cleanUrl);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return cleanUrl;
    }
    url.username = trimmedUsername;
    url.password = trimmedToken;
    return url.toString();
  } catch {
    return cleanUrl;
  }
};

/** Resolve the URL passed to `git clone` (authenticated when a token is set). */
export const resolveGitCloneUrl = (
  repoUrl: string,
  gitToken?: string | null,
): string => {
  const token = gitToken?.trim();
  if (!token) {
    return stripGitCredentialsFromUrl(repoUrl);
  }
  return buildAuthenticatedGitCloneUrl(repoUrl, token);
};
