const ACE_SCRIPT_URL = '/ace/ace.js';

export const ACE_EDITOR_BASE_PATH = '/ace';

let loadPromise: Promise<void> | null = null;

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${src}"]`);
    if (existing) {
      resolve();
      return;
    }

    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(`Failed to load script: ${src}`));
    document.head.appendChild(script);
  });
}

/** Loads Ace from bundled assets under /ace (no CDN). */
export function ensureAceEditorLoaded(): Promise<void> {
  if (loadPromise) {
    return loadPromise;
  }

  loadPromise = loadScript(ACE_SCRIPT_URL);
  return loadPromise;
}
