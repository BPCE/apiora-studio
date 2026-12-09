import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join, posix } from 'node:path';

import { objectHash } from './s3-immutable-object';

const MAX_FILES = 10_000;
const MAX_BYTES = 50 * 1024 * 1024;
export const MAX_SOURCE_ARCHIVE_BYTES = 75 * 1024 * 1024;
const SKIP_NAMES = new Set(['.git', 'node_modules', '.DS_Store']);

type SourceFile = { path: string; bytes: string; size: number; sha256: string };
type SourceArchive = { format: 1; files: SourceFile[] };

function checkPath(path: string): void {
  if (
    !path ||
    path.includes('\\') ||
    path.includes(':') ||
    path.includes('\0') ||
    path.startsWith('/') ||
    path === '..' ||
    path.startsWith('../') ||
    posix.normalize(path) !== path ||
    path.split('/').some((part) => SKIP_NAMES.has(part))
  )
    throw new Error('Invalid source archive path');
}

/** A single object is the completeness boundary: no partially published tree is readable. */
export async function encodeSourceDirectory(
  directory: string,
): Promise<string> {
  const files: SourceFile[] = [];
  let total = 0;
  async function visit(root: string, prefix: string): Promise<void> {
    const entries = await readdir(root, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (SKIP_NAMES.has(entry.name)) continue;
      const path = prefix ? `${prefix}/${entry.name}` : entry.name;
      checkPath(path);
      if (entry.isDirectory()) {
        await visit(join(root, entry.name), path);
        continue;
      }
      if (!entry.isFile())
        throw new Error('Source trees must contain only regular files');
      const bytes = await readFile(join(root, entry.name));
      total += bytes.length;
      if (total > MAX_BYTES || files.length >= MAX_FILES)
        throw new Error('Source tree exceeds size or file limit');
      files.push({
        path,
        bytes: bytes.toString('base64'),
        size: bytes.length,
        sha256: objectHash(bytes),
      });
    }
  }
  await visit(directory, '');
  const content = JSON.stringify({ format: 1, files } satisfies SourceArchive);
  if (Buffer.byteLength(content) > MAX_SOURCE_ARCHIVE_BYTES)
    throw new Error('Source archive exceeds size limit');
  return content;
}

export async function decodeSourceDirectory(
  content: string,
  directory: string,
): Promise<void> {
  if (Buffer.byteLength(content) > MAX_SOURCE_ARCHIVE_BYTES)
    throw new Error('Source archive exceeds size limit');
  const archive = JSON.parse(content) as SourceArchive;
  if (
    archive?.format !== 1 ||
    !Array.isArray(archive.files) ||
    archive.files.length > MAX_FILES
  )
    throw new Error('Invalid source archive manifest');
  const seen = new Set<string>();
  let total = 0;
  const files = archive.files.map((file) => {
    if (
      !file ||
      typeof file.path !== 'string' ||
      typeof file.bytes !== 'string'
    )
      throw new Error('Invalid source archive entry');
    checkPath(file.path);
    if (seen.has(file.path)) throw new Error('Duplicate source archive path');
    seen.add(file.path);
    const bytes = Buffer.from(file.bytes, 'base64');
    total += bytes.length;
    if (
      total > MAX_BYTES ||
      bytes.length !== file.size ||
      objectHash(bytes) !== file.sha256 ||
      bytes.toString('base64') !== file.bytes
    )
      throw new Error('Source archive integrity check failed');
    return { path: file.path, bytes };
  });
  // Validate the entire manifest before writing any file.
  for (const file of files) {
    const path = join(directory, file.path);
    await mkdir(posix.dirname(path), { recursive: true });
    await writeFile(path, file.bytes, { flag: 'wx' });
  }
}
