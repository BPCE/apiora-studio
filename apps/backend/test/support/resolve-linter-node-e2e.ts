import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

/** Node major required by the linter consumer (see apps/linter and .nvmrc). */
export function requiredLinterNodeMajor(): number {
  const nvmrc = join(__dirname, '../../../../.nvmrc');

  if (existsSync(nvmrc)) {
    const major = Number(readFileSync(nvmrc, 'utf8').trim().split('.')[0]);

    if (Number.isInteger(major) && major > 0) return major;
  }

  return 24;
}

/**
 * Absolute Node binary that matches the linter runtime.
 * Prefers the current process when already on the required major; otherwise
 * resolves an nvm install so e2e still works if the shell is on another Node.
 */
export function resolveLinterNodeBinary(): string {
  const requiredMajor = requiredLinterNodeMajor();
  const currentMajor = Number(process.versions.node.split('.')[0]);

  if (currentMajor === requiredMajor) return process.execPath;

  const nvmRoot = process.env.NVM_DIR ?? join(homedir(), '.nvm');
  const versionsRoot = join(nvmRoot, 'versions', 'node');

  if (!existsSync(versionsRoot)) {
    throw new Error(
      `Linter e2e needs Node.js ${requiredMajor}; current is ${process.versions.node} and nvm was not found at ${nvmRoot}`,
    );
  }

  const installed = readdirSync(versionsRoot)
    .filter((name) => name.startsWith(`v${requiredMajor}.`))
    .sort()
    .reverse();

  for (const version of installed) {
    const binary = join(versionsRoot, version, 'bin', 'node');

    if (existsSync(binary)) return binary;
  }

  throw new Error(
    `Linter e2e needs Node.js ${requiredMajor}; install it (e.g. nvm install ${requiredMajor})`,
  );
}
