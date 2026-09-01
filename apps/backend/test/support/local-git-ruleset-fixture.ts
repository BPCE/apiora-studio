import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export type LocalGitRulesetFixture = {
  repoUrl: string;
  ref: string;
  entryPath: string;
  /** Rewrite the Spectral entry and commit (for sync e2e). */
  commitEntryChange: (content: string) => Promise<void>;
  cleanup: () => Promise<void>;
};

/**
 * Offline Git fixture for ruleset e2e: init a temp repo with a Spectral entry.
 * Avoids cloning GitHub / Bitbucket during tests.
 */
export const createLocalGitRulesetFixture =
  async (): Promise<LocalGitRulesetFixture> => {
    const dir = await mkdtemp(join(tmpdir(), 'apiora-e2e-ruleset-'));
    const entryPath = '.spectral.yml';

    await writeFile(
      join(dir, entryPath),
      'extends:\n  - spectral:oas\nrules: {}\n',
      'utf8',
    );

    await execFileAsync('git', ['init', '-b', 'main'], { cwd: dir });
    await execFileAsync('git', ['config', 'user.email', 'e2e@apiora.test'], {
      cwd: dir,
    });
    await execFileAsync('git', ['config', 'user.name', 'Apiora E2E'], {
      cwd: dir,
    });
    await execFileAsync('git', ['add', '.'], { cwd: dir });
    await execFileAsync('git', ['commit', '-m', 'e2e ruleset'], { cwd: dir });

    const commitEntryChange = async (content: string): Promise<void> => {
      await writeFile(join(dir, entryPath), content, 'utf8');
      await execFileAsync('git', ['add', entryPath], { cwd: dir });
      await execFileAsync('git', ['commit', '-m', 'e2e ruleset update'], {
        cwd: dir,
      });
    };

    return {
      repoUrl: pathToFileURL(dir).href,
      ref: 'main',
      entryPath,
      commitEntryChange,
      cleanup: async () => {
        await rm(dir, { recursive: true, force: true });
      },
    };
  };
