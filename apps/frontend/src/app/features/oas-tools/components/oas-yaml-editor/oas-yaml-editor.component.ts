import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  OnDestroy,
  output,
  signal,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';

import { LARGE_OPENAPI_IMPORT_CHARS } from '../../../projects/utils/openapi-import-size.util';
import {
  ensureAceEditorLoaded,
  ACE_EDITOR_BASE_PATH,
} from '../../../projects/utils/editor/ace-editor.loader';

type AceEditorInstance = {
  setValue: (text: string, cursorPos: number) => void;
  getValue: () => string;
  destroy: () => void;
  resize: () => void;
  focus: () => void;
  gotoLine: (line: number, col: number, animate: boolean) => void;
  scrollToLine: (line: number, center: boolean, animate: boolean, callback: () => void) => void;
  setOptions: (options: Record<string, unknown>) => void;
  setTheme: (theme: string) => void;
  renderer: { setPadding: (n: number) => void };
  selection: {
    setSelectionRange: (
      range: {
        start: { row: number; column: number };
        end: { row: number; column: number };
      },
      reverse?: boolean,
    ) => void;
  };
  session: {
    setUseWrapMode: (flag: boolean) => void;
    setUseWorker: (flag: boolean) => void;
    setMode: (mode: string) => void;
    getLine: (row: number) => string;
    on: (event: string, callback: () => void) => void;
  };
};

type AceGlobal = {
  edit: (element: string | HTMLElement) => AceEditorInstance;
  config: { set: (key: string, value: string) => void };
};

const YAML_CHANGE_DEBOUNCE_MS = 200;

@Component({
  selector: 'app-oas-yaml-editor',
  standalone: true,
  templateUrl: './oas-yaml-editor.component.html',
  styleUrl: './oas-yaml-editor.component.scss',
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OasYamlEditorComponent implements AfterViewInit, OnDestroy {
  readonly yaml = input('');
  readonly ariaLabel = input('OpenAPI YAML editor');

  readonly yamlChange = output<string>();

  private readonly hostRef = viewChild.required<ElementRef<HTMLElement>>('host');
  private readonly aceMountRef = viewChild.required<ElementRef<HTMLElement>>('aceMount');

  private editor: AceEditorInstance | null = null;
  private readonly editorReady = signal(false);
  private themeObserver: MutationObserver | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private muteEvents = false;
  private readonly destroyRef = inject(DestroyRef);
  private initStarted = false;
  private changeTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    effect(() => {
      const text = this.yaml();
      if (!this.editorReady() || !this.editor || this.muteEvents) {
        return;
      }
      if (text === this.editor.getValue()) {
        return;
      }
      this.writeYaml(text);
    });
  }

  ngAfterViewInit(): void {
    void this.initEditor();
  }

  ngOnDestroy(): void {
    if (this.changeTimer != null) {
      clearTimeout(this.changeTimer);
      this.changeTimer = null;
    }
    this.themeObserver?.disconnect();
    this.themeObserver = null;
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.editorReady.set(false);
    this.editor?.destroy();
    this.editor = null;
  }

  flushPendingChange(): void {
    if (this.changeTimer == null || !this.editor || this.muteEvents) return;
    clearTimeout(this.changeTimer);
    this.changeTimer = null;
    this.yamlChange.emit(this.editor.getValue());
  }

  focusLocation(line?: number, column?: number): void {
    if (!this.editor || line == null || line < 1) {
      return;
    }

    const row = line - 1;
    const col = Math.max(0, (column ?? 1) - 1);
    const lineText = this.editor.session.getLine(row) ?? '';
    const endCol = Math.max(col + 1, lineText.length);

    this.editor.gotoLine(line, col, false);
    this.editor.scrollToLine(row, true, false, () => undefined);
    this.editor.selection.setSelectionRange(
      {
        start: { row, column: col },
        end: { row, column: endCol },
      },
      false,
    );
    this.editor.focus();
  }

  private async initEditor(): Promise<void> {
    if (this.initStarted) {
      return;
    }
    this.initStarted = true;

    try {
      await ensureAceEditorLoaded();
      if (this.destroyRef.destroyed) return;
      const ace = (globalThis as { ace?: AceGlobal }).ace;
      if (!ace) {
        return;
      }

      ace.config.set('basePath', ACE_EDITOR_BASE_PATH);
      this.editor = ace.edit(this.aceMountRef().nativeElement);
      this.applyEditorOptions(this.yaml().length);
      this.editor.renderer.setPadding(8);
      this.editor.session.setUseWrapMode(false);
      this.editor.session.setUseWorker(false);
      this.editor.session.setMode('ace/mode/yaml');
      this.applyTheme();

      this.editor.session.on('change', () => {
        if (this.muteEvents || !this.editor) {
          return;
        }
        if (this.changeTimer != null) {
          clearTimeout(this.changeTimer);
        }
        this.changeTimer = setTimeout(() => this.flushPendingChange(), YAML_CHANGE_DEBOUNCE_MS);
      });

      this.themeObserver = new MutationObserver(() => this.applyTheme());
      this.themeObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['class'],
      });

      this.resizeObserver = new ResizeObserver(() => this.editor?.resize());
      this.resizeObserver.observe(this.hostRef().nativeElement);
      this.editorReady.set(true);
      this.writeYaml(this.yaml());
      requestAnimationFrame(() => this.editor?.resize());
    } catch {
      this.editorReady.set(false);
      this.editor?.destroy();
      this.editor = null;
    }
  }

  private applyEditorOptions(charCount: number): void {
    if (!this.editor) {
      return;
    }
    const large = charCount >= LARGE_OPENAPI_IMPORT_CHARS;
    this.editor.setOptions({
      fontSize: 12,
      showPrintMargin: false,
      tabSize: 2,
      useSoftTabs: true,
      wrap: false,
      showLineNumbers: true,
      showGutter: true,
      highlightActiveLine: !large,
      highlightGutterLine: !large,
      animatedScroll: false,
      scrollPastEnd: large ? 0 : 0.35,
      useWorker: false,
    });
  }

  private writeYaml(text: string): void {
    if (!this.editor) {
      return;
    }
    this.applyEditorOptions(text.length);
    this.muteEvents = true;
    this.editor.setValue(text, -1);
    this.muteEvents = false;
    this.editor.resize();
  }

  private applyTheme(): void {
    if (!this.editor) {
      return;
    }
    const dark = document.documentElement.classList.contains('dark');
    this.editor.setTheme(dark ? 'ace/theme/tomorrow_night' : 'ace/theme/chrome');
  }
}
