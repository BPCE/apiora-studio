/** Internal diagnostic pointers use RFC 6901 escaping, but are not URI-encoded. */
export const jsonPointerToSegments = (
  pointer: string,
  format: 'internal' | 'uri-fragment' = 'internal',
): string[] | null => {
  let value = pointer;
  if (value.startsWith('#')) {
    value = value.slice(1);
    if (format === 'uri-fragment') {
      try {
        value = decodeURIComponent(value);
      } catch {
        return null;
      }
    }
  } else if (format === 'uri-fragment') return null;
  if (value === '') return [];
  if (!value.startsWith('/') || /~(?:[^01]|$)/.test(value)) return null;
  return value
    .slice(1)
    .split('/')
    .map((part) => part.replace(/~1/g, '/').replace(/~0/g, '~'));
};
