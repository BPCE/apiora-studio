export const YAML_CODE_FONT_SIZE_STORAGE_KEY = 'Apiora-yaml-code-font-size-v1';
export const YAML_CODE_FONT_SIZE_DEFAULT = 15;
export const YAML_CODE_FONT_SIZE_MIN = 9;
export const YAML_CODE_FONT_SIZE_MAX = 22;

export function clampYamlCodeFontSize(size: number): number {
  if (!Number.isFinite(size)) {
    return YAML_CODE_FONT_SIZE_DEFAULT;
  }
  return Math.min(YAML_CODE_FONT_SIZE_MAX, Math.max(YAML_CODE_FONT_SIZE_MIN, Math.round(size)));
}

export function readStoredYamlCodeFontSize(): number {
  try {
    const stored = Number(localStorage.getItem(YAML_CODE_FONT_SIZE_STORAGE_KEY));
    if (Number.isFinite(stored)) {
      return clampYamlCodeFontSize(stored);
    }
  } catch {
    /* ignore storage errors */
  }
  return YAML_CODE_FONT_SIZE_DEFAULT;
}

export function storeYamlCodeFontSize(size: number): void {
  try {
    localStorage.setItem(YAML_CODE_FONT_SIZE_STORAGE_KEY, String(clampYamlCodeFontSize(size)));
  } catch {
    /* ignore storage errors */
  }
}

export function getActiveFullscreenElement(): Element | null {
  return (
    document.fullscreenElement ??
    (document as Document & { webkitFullscreenElement?: Element }).webkitFullscreenElement ??
    null
  );
}

export async function exitDocumentFullscreen(): Promise<void> {
  if (document.exitFullscreen) {
    await document.exitFullscreen().catch(() => undefined);
    return;
  }
  const webkitExit = (document as Document & { webkitExitFullscreen?: () => void })
    .webkitExitFullscreen;
  if (webkitExit) {
    try {
      webkitExit.call(document);
    } catch {
      /* ignore */
    }
  }
}

export async function requestElementFullscreen(element: HTMLElement): Promise<void> {
  const request =
    element.requestFullscreen?.bind(element) ??
    (
      element as HTMLElement & { webkitRequestFullscreen?: () => void }
    ).webkitRequestFullscreen?.bind(element);
  if (!request) {
    return;
  }
  await Promise.resolve(request()).catch(() => undefined);
}
