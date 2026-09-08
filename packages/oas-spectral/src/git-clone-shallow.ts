import { execFile } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { promisify } from 'node:util';

import {
  redactGitCredentialsFromText,
  stripGitCredentialsFromUrl,
} from './git-auth';

const execFileAsync = promisify(execFile);

/** Avoid interactive credential prompts that hang non-TTY Nest processes. */
const GIT_NON_INTERACTIVE_ENV = {
  GIT_TERMINAL_PROMPT: '0',
  GIT_ASKPASS: 'echo',
} as const;

const GIT_CLONE_TIMEOUT_MS = 120_000;

const gitExecOptions = {
  timeout: GIT_CLONE_TIMEOUT_MS,
  env: { ...process.env, ...GIT_NON_INTERACTIVE_ENV },
};

export const formatGitCloneError = (
  error: unknown,
  repoUrl: string,
  ref: string,
): string => {
  const cleanRepoUrl = stripGitCredentialsFromUrl(repoUrl);
  if (
    error &&
    typeof error === 'object' &&
    'killed' in error &&
    (error as { killed?: boolean }).killed
  ) {
    return `git clone timed out after ${GIT_CLONE_TIMEOUT_MS / 1000}s (${cleanRepoUrl} @ ${ref})`;
  }

  const stderr =
    error && typeof error === 'object' && 'stderr' in error
      ? String((error as { stderr: unknown }).stderr).trim()
      : '';
  if (stderr) {
    if (
      /authentication failed|could not read (?:username|password)|terminal prompts disabled/i.test(
        stderr,
      )
    ) {
      return `Git authentication failed for ${cleanRepoUrl}. Check the repository URL and read token.`;
    }
    const branchMissing = stderr
      .split('\n')
      .map((line) => line.trim())
      .find((line) => /Remote branch .+ not found/i.test(line));
    if (branchMissing) {
      return `${redactGitCredentialsFromText(branchMissing)} (repo: ${cleanRepoUrl})`;
    }
    return redactGitCredentialsFromText(stderr);
  }

  return redactGitCredentialsFromText(
    error instanceof Error ? error.message : String(error),
  );
};

/** Shallow-clone a Git repository at ref and return the resolved commit SHA. */
export const gitCloneShallow = async (
  repoUrl: string,
  ref: string,
  targetDir: string,
): Promise<string> => {
  await mkdir(targetDir, { recursive: true });
  const args = ['clone', '--depth', '1'];
  const branch = ref.trim();
  if (branch) {
    args.push('--branch', branch);
  }
  args.push(repoUrl, targetDir);

  try {
    await execFileAsync('git', args, gitExecOptions);
    const { stdout } = await execFileAsync(
      'git',
      ['-C', targetDir, 'rev-parse', 'HEAD'],
      gitExecOptions,
    );
    return stdout.trim();
  } catch (error) {
    throw new Error(formatGitCloneError(error, repoUrl, branch || 'HEAD'));
  }
};
