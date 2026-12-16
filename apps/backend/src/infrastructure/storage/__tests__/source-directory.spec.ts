import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  decodeSourceDirectory,
  encodeSourceDirectory,
} from '../source-directory';

describe('Complete source archives', () => {
  let root: string;
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'apiora-source-test-'));
  });
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('preserves binary bytes, relative dependency paths and excludes Git metadata', async () => {
    await mkdir(join(root, 'rulesets'));
    await mkdir(join(root, '.git'));
    await writeFile(
      join(root, 'rulesets/main.yaml'),
      'extends: ./dependency.yaml\n',
    );
    const binary = Buffer.from([0, 255, 128]);
    await writeFile(join(root, 'rulesets/dependency.yaml'), binary);
    await writeFile(join(root, '.git/config'), 'private clone configuration');
    const archive = await encodeSourceDirectory(root);
    expect(archive).not.toContain('private clone');
    const destination = join(root, 'output');
    await mkdir(destination);
    await decodeSourceDirectory(archive, destination);
    expect(
      await readFile(join(destination, 'rulesets/dependency.yaml')),
    ).toEqual(binary);
    expect(
      await readFile(join(destination, 'rulesets/main.yaml'), 'utf8'),
    ).toBe('extends: ./dependency.yaml\n');
    await expect(readFile(join(destination, '.git/config'))).rejects.toThrow();
  });

  it.each([
    '../escape',
    '/absolute',
    'folder/../escape',
    'folder\\escape',
    '.git/config',
  ])('rejects unsafe path %s before extraction', async (path) => {
    await writeFile(join(root, 'main.yaml'), 'rules: {}');
    const archive = JSON.parse(await encodeSourceDirectory(root));
    archive.files[0].path = path;
    await expect(
      decodeSourceDirectory(JSON.stringify(archive), join(root, 'output')),
    ).rejects.toThrow('path');
  });

  it('rejects missing data, changed bytes and duplicate paths', async () => {
    await writeFile(join(root, 'main.yaml'), 'rules: {}');
    const archive = JSON.parse(await encodeSourceDirectory(root));
    archive.files[0].bytes = Buffer.from('changed').toString('base64');
    await expect(
      decodeSourceDirectory(JSON.stringify(archive), root),
    ).rejects.toThrow('integrity');
    const valid = JSON.parse(await encodeSourceDirectory(root));
    valid.files.push(valid.files[0]);
    await expect(
      decodeSourceDirectory(JSON.stringify(valid), root),
    ).rejects.toThrow('Duplicate');
    await expect(decodeSourceDirectory('{"format":1}', root)).rejects.toThrow(
      'manifest',
    );
  });

  it('refuses symlinks rather than persisting files outside the source tree', async () => {
    await symlink('/etc/hosts', join(root, 'external'));
    await expect(encodeSourceDirectory(root)).rejects.toThrow('regular files');
  });
});
