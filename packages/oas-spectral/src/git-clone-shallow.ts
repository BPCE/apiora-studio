import { execFile } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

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
  await execFileAsync('git', args);
  const { stdout } = await execFileAsync('git', [
    '-C',
    targetDir,
    'rev-parse',
    'HEAD',
  ]);
  return stdout.trim();
};
