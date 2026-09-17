import { isSpecRecord, readSpecString, readSpecStringArray } from '../spec-record';

export function serversFromSwagger2(doc: Record<string, unknown>): Array<{
  url: string;
  description?: string;
}> {
  const host = readSpecString(doc['host']);
  const basePath = readSpecString(doc['basePath']);
  const schemes = readSpecStringArray(doc['schemes']) ?? (host ? ['https'] : []);

  if (!host && !basePath) {
    return [];
  }

  if (!host) {
    return [{ url: basePath.startsWith('/') ? basePath : `/${basePath}` }];
  }

  const prefixes = schemes.length > 0 ? schemes : ['https'];
  return prefixes.map((scheme) => ({
    url: `${scheme}://${host}${basePath}`,
  }));
}

export function swagger2ToServersForm(doc: Record<string, unknown>): Array<{
  url: string;
  description: string;
}> {
  return serversFromSwagger2(doc).map((server) => ({
    url: server.url,
    description: '',
  }));
}

function parseServerUrl(url: string): {
  scheme: string;
  host: string;
  basePath: string;
} | null {
  const trimmed = url.trim();
  if (!trimmed) {
    return null;
  }

  if (trimmed.startsWith('/')) {
    return { scheme: '', host: '', basePath: trimmed.replace(/\/$/, '') };
  }

  const withScheme = trimmed.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):\/\/([^/?#]+)(.*)$/);
  if (withScheme) {
    const pathname = (withScheme[3] ?? '').split(/[?#]/)[0] ?? '';
    return {
      scheme: withScheme[1] ?? '',
      host: withScheme[2] ?? '',
      basePath: pathname === '/' ? '' : pathname.replace(/\/$/, ''),
    };
  }

  const slash = trimmed.indexOf('/');
  if (slash === -1) {
    return { scheme: '', host: trimmed, basePath: '' };
  }

  return {
    scheme: '',
    host: trimmed.slice(0, slash),
    basePath: trimmed.slice(slash).replace(/\/$/, ''),
  };
}

export function serversToSwagger2(servers: unknown): {
  host?: string;
  basePath?: string;
  schemes?: string[];
} {
  if (!Array.isArray(servers) || servers.length === 0) {
    return {};
  }

  const parsed = servers
    .map((entry) => (isSpecRecord(entry) ? parseServerUrl(readSpecString(entry['url'])) : null))
    .filter((entry): entry is { scheme: string; host: string; basePath: string } => entry !== null);

  const first = parsed[0];
  if (!first) {
    return {};
  }

  const sameOrigin = parsed.filter(
    (entry) => entry.host === first.host && entry.basePath === first.basePath,
  );
  const schemes = [...new Set(sameOrigin.map((entry) => entry.scheme).filter(Boolean))];

  const result: { host?: string; basePath?: string; schemes?: string[] } = {};
  if (first.host) {
    result.host = first.host;
  }
  if (first.basePath) {
    result.basePath = first.basePath;
  }
  if (schemes.length > 0) {
    result.schemes = schemes;
  }
  return result;
}
