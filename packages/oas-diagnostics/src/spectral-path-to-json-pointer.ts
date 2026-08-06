export const spectralPathToJsonPointer = (
  path: ReadonlyArray<string | number>,
): string => {
  if (!path.length) {
    return '#';
  }

  const encoded = path.map((segment) =>
    String(segment).replace(/~/g, '~0').replace(/\//g, '~1'),
  );

  return `#/${encoded.join('/')}`;
};
