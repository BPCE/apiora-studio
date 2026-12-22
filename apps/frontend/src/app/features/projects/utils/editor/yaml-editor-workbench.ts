import { ACE_EDITOR_BASE_PATH } from './ace-editor.loader';
import type {
  YamlWorkbenchElements,
  YamlWorkbenchOptions,
  YamlWorkbenchProblem,
  YamlWorkbenchSeverity,
} from './yaml-editor-workbench.types';

type AceEditorInstance = {
  setValue: (text: string, cursorPos: number) => void;
  getValue: () => string;
  destroy: () => void;
  resize: () => void;
  setOptions: (options: Record<string, unknown>) => void;
  setTheme: (theme: string) => void;
  setFontSize: (size: number) => void;
  setReadOnly: (flag: boolean) => void;
  focus: () => void;
  gotoLine: (line: number, col: number, animate: boolean) => void;
  scrollToLine: (line: number, center: boolean, animate: boolean, callback: () => void) => void;
  renderer: { setPadding: (n: number) => void };
  session: {
    setUseWrapMode: (flag: boolean) => void;
    setMode: (mode: string) => void;
    on: (event: string, callback: () => void) => void;
    setAnnotations: (annotations: AceAnnotation[]) => void;
    clearAnnotations: () => void;
    removeMarker: (id: number) => void;
    addMarker: (range: unknown, className: string, type: string) => number;
  };
};

type AceAnnotation = {
  row: number;
  column: number;
  text: string;
  type: string;
};

type AceGlobal = {
  edit: (element: string | HTMLElement) => AceEditorInstance;
  config: { set: (key: string, value: string) => void };
  require: (module: string) => {
    Range: new (startRow: number, startCol: number, endRow: number, endCol: number) => unknown;
  };
};

type NormalizedProblem = {
  message: string;
  row: number | null;
  column: number | null;
  severity: YamlWorkbenchSeverity;
  source: string;
  code: string;
};

function getAce(): AceGlobal {
  const ace = (globalThis as { ace?: AceGlobal }).ace;
  if (!ace) {
    throw new Error('Ace editor is not available');
  }
  return ace;
}

function normalizeSeverity(raw: unknown): YamlWorkbenchSeverity {
  const value = String(raw ?? 'error').toLowerCase();
  if (value === 'warn') {
    return 'warning';
  }
  if (value === 'warning' || value === 'info' || value === 'error') {
    return value;
  }
  return 'error';
}

function readStoredNumber(key: string): number | null {
  try {
    const stored = Number(localStorage.getItem(key));
    return Number.isFinite(stored) ? stored : null;
  } catch {
    return null;
  }
}

function writeStoredNumber(key: string, value: number): void {
  try {
    localStorage.setItem(key, String(value));
  } catch {
    /* ignore quota / private mode */
  }
}

/**
 * Ace YAML editor with resizable Problems panel (Angular port of the template workbench).
 */
export class YamlEditorWorkbench {
  private readonly elements: YamlWorkbenchElements;
  private readonly onChange: (text: string, context: { language: string }) => void;
  private readonly aceBase: string;
  private readonly consoleStorageKey: string;
  private readonly minConsoleHeight: number;
  private readonly maxConsoleHeight: number;
  private readonly fontSizeStorageKey: string;
  private readonly minFontSize: number;
  private readonly maxFontSize: number;
  private readonly defaultFontSize: number;
  private readonly detectLanguage: boolean;

  private editor: AceEditorInstance | null = null;
  private rangeCtor:
    | (new (startRow: number, startCol: number, endRow: number, endCol: number) => unknown)
    | null = null;
  private muteEvents = false;
  private consoleHeight: number;
  private currentLanguage: 'yaml' | 'json';
  private currentProblems: NormalizedProblem[] = [];
  private markerIds: number[] = [];
  private fontSize: number;
  private readOnly: boolean;

  private themeObserver: MutationObserver | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private windowResizeHandler: (() => void) | null = null;
  private splitterPointerDownHandler: ((event: PointerEvent) => void) | null = null;

  constructor(options: YamlWorkbenchOptions) {
    this.elements = options.elements;
    this.onChange = options.onChange ?? (() => undefined);
    this.aceBase = options.aceBase ?? ACE_EDITOR_BASE_PATH;
    this.consoleStorageKey = options.consoleStorageKey ?? '';
    this.minConsoleHeight = options.minConsoleHeight ?? 96;
    this.maxConsoleHeight = options.maxConsoleHeight ?? 360;
    this.consoleHeight = options.initialConsoleHeight ?? 144;
    this.fontSizeStorageKey = options.fontSizeStorageKey ?? '';
    this.minFontSize = Math.max(6, options.minFontSize ?? 9);
    this.maxFontSize = Math.min(32, options.maxFontSize ?? 22);
    this.defaultFontSize = Number.isFinite(options.initialFontSize)
      ? (options.initialFontSize as number)
      : 15;
    this.detectLanguage = options.detectLanguage !== false;
    this.currentLanguage = options.initialLanguage === 'json' ? 'json' : 'yaml';
    this.readOnly = !!options.readOnly;

    this.fontSize = this.resolveInitialFontSize();
  }

  init(): void {
    this.restoreConsoleHeight();
    this.initEditor();
    this.initConsoleResizer();
    this.renderProblems([]);
  }

  destroy(): void {
    this.themeObserver?.disconnect();
    this.themeObserver = null;
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;

    if (this.windowResizeHandler) {
      window.removeEventListener('resize', this.windowResizeHandler);
      this.windowResizeHandler = null;
    }

    if (this.splitterPointerDownHandler) {
      this.elements.splitter.removeEventListener('pointerdown', this.splitterPointerDownHandler);
      this.splitterPointerDownHandler = null;
    }

    this.editor?.destroy();
    this.editor = null;
  }

  getEditor(): AceEditorInstance | null {
    return this.editor;
  }

  resize(): void {
    this.editor?.resize();
  }

  setText(text: string, silent = false): void {
    if (!this.editor) {
      return;
    }
    this.muteEvents = silent;
    this.editor.setValue(String(text ?? ''), -1);
    this.muteEvents = false;
  }

  getText(): string {
    return this.editor?.getValue() ?? '';
  }

  setProblems(messages: YamlWorkbenchProblem[]): void {
    if (!messages.length && !this.currentProblems.length) return;
    this.renderProblems(messages);
  }

  adjustFontSize(delta: number): void {
    this.setFontSize(this.fontSize + Number(delta || 0));
  }

  setFontSize(px: number): void {
    const next = Math.round(Number(px));
    if (!Number.isFinite(next)) {
      return;
    }
    this.fontSize = Math.min(this.maxFontSize, Math.max(this.minFontSize, next));
    this.editor?.setFontSize(this.fontSize);
    if (this.fontSizeStorageKey) {
      writeStoredNumber(this.fontSizeStorageKey, this.fontSize);
    }
    this.resize();
  }

  getFontSize(): number {
    return this.fontSize;
  }

  setReadOnly(flag: boolean): void {
    this.readOnly = !!flag;
    this.editor?.setReadOnly(this.readOnly);
  }

  private resolveInitialFontSize(): number {
    let size = Math.min(
      this.maxFontSize,
      Math.max(this.minFontSize, Math.round(this.defaultFontSize)),
    );

    if (this.fontSizeStorageKey) {
      const stored = readStoredNumber(this.fontSizeStorageKey);
      if (stored != null) {
        size = Math.min(this.maxFontSize, Math.max(this.minFontSize, Math.round(stored)));
      }
    }

    if (size < this.defaultFontSize) {
      size = this.defaultFontSize;
      if (this.fontSizeStorageKey) {
        writeStoredNumber(this.fontSizeStorageKey, size);
      }
    }

    return size;
  }

  private restoreConsoleHeight(): void {
    if (!this.consoleStorageKey) {
      return;
    }
    const stored = readStoredNumber(this.consoleStorageKey);
    if (stored != null) {
      this.consoleHeight = Math.min(this.maxConsoleHeight, Math.max(this.minConsoleHeight, stored));
    }
    this.applyConsoleHeight();
  }

  private normalizeProblems(messages: YamlWorkbenchProblem[] | undefined): NormalizedProblem[] {
    if (!Array.isArray(messages)) {
      return [];
    }

    return messages
      .map((item) => {
        if (item == null) {
          return null;
        }
        if (typeof item === 'string') {
          return {
            message: item,
            row: null,
            column: null,
            severity: 'error' as const,
            source: 'parser',
            code: '',
          };
        }
        if (typeof item !== 'object') {
          return null;
        }

        const msg = String(item.message ?? '').trim();
        if (!msg) {
          return null;
        }

        const rowSource = item.row ?? item.line;
        const row = Number(rowSource);
        const col = Number(item.column);

        return {
          message: msg,
          row: Number.isFinite(row) && row >= 0 ? row : null,
          column: Number.isFinite(col) && col >= 0 ? col : null,
          severity: normalizeSeverity(item.severity),
          source: String(item.source ?? 'parser'),
          code: String(item.code ?? ''),
        };
      })
      .filter((item): item is NormalizedProblem => item != null);
  }

  private clearProblemMarkers(): void {
    if (!this.editor) {
      return;
    }
    for (const id of this.markerIds) {
      this.editor.session.removeMarker(id);
    }
    this.markerIds = [];
    this.editor.session.clearAnnotations();
  }

  private severityToAceType(severity: YamlWorkbenchSeverity): string {
    if (severity === 'warning') {
      return 'warning';
    }
    if (severity === 'info') {
      return 'info';
    }
    return 'error';
  }

  private markerClassForSeverity(severity: YamlWorkbenchSeverity): string {
    if (severity === 'warning') {
      return 'openapi-yaml-editor__problem-line--warning';
    }
    if (severity === 'info') {
      return 'openapi-yaml-editor__problem-line--info';
    }
    return 'openapi-yaml-editor__problem-line--error';
  }

  private applyProblemDecorations(): void {
    if (!this.editor) {
      return;
    }
    this.clearProblemMarkers();
    if (!this.currentProblems.length) {
      return;
    }

    const annotations: AceAnnotation[] = [];
    for (const problem of this.currentProblems) {
      if (problem.row == null) {
        continue;
      }
      annotations.push({
        row: problem.row,
        column: problem.column ?? 0,
        text: problem.message,
        type: this.severityToAceType(problem.severity),
      });
      if (this.rangeCtor) {
        const range = new this.rangeCtor(problem.row, 0, problem.row, 1);
        const markerId = this.editor.session.addMarker(
          range,
          this.markerClassForSeverity(problem.severity),
          'fullLine',
        );
        this.markerIds.push(markerId);
      }
    }
    this.editor.session.setAnnotations(annotations);
  }

  private focusProblem(problem: NormalizedProblem): void {
    if (!this.editor || problem.row == null) {
      return;
    }
    const row = problem.row + 1;
    const col = problem.column ?? 0;
    this.editor.focus();
    this.editor.gotoLine(row, col, true);
    this.editor.scrollToLine(row, true, true, () => undefined);
  }

  private renderProblems(messages: YamlWorkbenchProblem[]): void {
    const { consoleOutput, consoleCount } = this.elements;
    this.currentProblems = this.normalizeProblems(messages);
    this.applyProblemDecorations();
    consoleCount.textContent = String(this.currentProblems.length);

    if (!this.currentProblems.length) {
      consoleOutput.textContent = 'No parse issues.';
      return;
    }

    consoleOutput.replaceChildren();
    const list = document.createElement('div');
    list.className = 'openapi-yaml-editor__problems-list';

    for (const problem of this.currentProblems) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'openapi-yaml-editor__problem-item';

      const location =
        problem.row != null ? `L${problem.row + 1}:${(problem.column ?? 0) + 1}` : 'Global';
      const severity = problem.severity.toUpperCase();
      const code = problem.code ? ` ${problem.code}` : '';

      const main = document.createElement('div');
      main.className = 'openapi-yaml-editor__problem-main';

      const dot = document.createElement('span');
      dot.className = `openapi-yaml-editor__problem-dot openapi-yaml-editor__problem-dot--${problem.severity}`;
      dot.setAttribute('aria-hidden', 'true');

      const msgEl = document.createElement('div');
      msgEl.className = 'openapi-yaml-editor__problem-msg';
      msgEl.textContent = problem.message;

      const metaEl = document.createElement('div');
      metaEl.className = 'openapi-yaml-editor__problem-meta';
      metaEl.textContent = `${severity}${code} - ${location}`;

      main.append(dot, msgEl);
      btn.append(main, metaEl);
      btn.addEventListener('click', () => this.focusProblem(problem));
      list.append(btn);
    }

    consoleOutput.append(list);
  }

  private setLanguage(language: 'yaml' | 'json'): void {
    this.currentLanguage = language;
    if (!this.editor) {
      return;
    }
    this.editor.session.setMode(language === 'json' ? 'ace/mode/json' : 'ace/mode/yaml');
  }

  private detectLanguageFromText(text: string): 'yaml' | 'json' {
    const trimmed = String(text ?? '').trim();
    if (!trimmed) {
      return this.currentLanguage;
    }
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      return 'json';
    }
    return 'yaml';
  }

  private applyConsoleHeight(): void {
    this.elements.consolePanel.style.height = `${this.consoleHeight}px`;
    this.editor?.resize();
  }

  private initConsoleResizer(): void {
    const { splitter } = this.elements;
    this.applyConsoleHeight();

    this.splitterPointerDownHandler = (event: PointerEvent) => {
      event.preventDefault();
      splitter.setPointerCapture(event.pointerId);
      const startY = event.clientY;
      const startHeight = this.consoleHeight;

      const onMove = (moveEvent: PointerEvent) => {
        const delta = startY - moveEvent.clientY;
        this.consoleHeight = Math.min(
          this.maxConsoleHeight,
          Math.max(this.minConsoleHeight, startHeight + delta),
        );
        this.applyConsoleHeight();
      };

      const onUp = (upEvent: PointerEvent) => {
        splitter.releasePointerCapture(upEvent.pointerId);
        splitter.removeEventListener('pointermove', onMove);
        splitter.removeEventListener('pointerup', onUp);
        splitter.removeEventListener('pointercancel', onUp);
        if (this.consoleStorageKey) {
          writeStoredNumber(this.consoleStorageKey, this.consoleHeight);
        }
      };

      splitter.addEventListener('pointermove', onMove);
      splitter.addEventListener('pointerup', onUp);
      splitter.addEventListener('pointercancel', onUp);
    };

    splitter.addEventListener('pointerdown', this.splitterPointerDownHandler);
  }

  private applyTheme(): void {
    if (!this.editor) {
      return;
    }
    const dark = document.documentElement.classList.contains('dark');
    this.editor.setTheme(dark ? 'ace/theme/tomorrow_night' : 'ace/theme/chrome');
  }

  private initEditor(): void {
    const ace = getAce();
    ace.config.set('basePath', this.aceBase);

    this.editor = ace.edit(this.elements.aceMount);
    try {
      this.rangeCtor = ace.require('ace/range').Range;
    } catch {
      this.rangeCtor = null;
    }

    this.editor.setOptions({
      fontSize: this.fontSize,
      showPrintMargin: false,
      tabSize: 2,
      useSoftTabs: true,
      wrap: false,
      showLineNumbers: true,
      showGutter: true,
      highlightActiveLine: true,
      scrollPastEnd: 0.35,
      readOnly: this.readOnly,
    });
    this.editor.renderer.setPadding(8);
    this.editor.session.setUseWrapMode(false);
    this.setLanguage(this.currentLanguage);
    this.applyTheme();

    this.editor.session.on('change', () => {
      if (this.muteEvents) {
        return;
      }
      const text = this.getText();
      if (this.detectLanguage) {
        this.setLanguage(this.detectLanguageFromText(text));
      }
      this.onChange(text, { language: this.currentLanguage });
    });

    this.themeObserver = new MutationObserver(() => this.applyTheme());
    this.themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });

    const observeTarget = this.elements.container ?? this.elements.host;
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(observeTarget);

    this.windowResizeHandler = () => this.resize();
    window.addEventListener('resize', this.windowResizeHandler);
    requestAnimationFrame(() => this.resize());
  }
}
