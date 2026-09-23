const DEFAULT_TIMEOUT_MS = 1500;

/** Reachability check that does not need CORS (opaque response is enough). */
export async function probeLocalDocs(
  docsUrl: string,
  timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<boolean> {
  try {
    await fetch(docsUrl, {
      method: 'GET',
      mode: 'no-cors',
      cache: 'no-store',
      signal: AbortSignal.timeout(timeoutMs),
    });
    return true;
  } catch {
    return false;
  }
}

export function redirectToDocs(docsUrl: string): void {
  window.location.replace(docsUrl);
}
