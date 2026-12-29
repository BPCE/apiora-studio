import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  inject,
  signal,
  computed,
  ElementRef,
  input,
  OnDestroy,
  output,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';

import {
  isOpenApiStudioContentTooLarge,
  OPENAPI_STUDIO_CONTENT_TOO_LARGE_MESSAGE,
  type ProjectLintDiagnosticResponse,
} from '@apiora/contracts';
import { createYamlPositionResolver, type YamlPositionResolver } from '@apiora/oas-diagnostics';
import { checkOpenApiForEditor, stripApioraStudioExtensionsFromYaml } from '@apiora/studio-spec';
import { parseDocument } from 'yaml';

import { downloadTextFile } from '../../../oas-tools/utils/download-text-file.util';
import { ProjectSpecSessionService } from '../../services/project-spec-session.service';
import { ensureAceEditorLoaded } from '../../utils/editor/ace-editor.loader';
import {
  YAML_CODE_FONT_SIZE_DEFAULT,
  YAML_CODE_FONT_SIZE_STORAGE_KEY,
} from '../../utils/editor/yaml-code-editor-chrome.util';
import { YamlEditorWorkbench } from '../../utils/editor/yaml-editor-workbench';

const LOCAL_PROBLEMS_DELAY_MS = 120;

@Component({
  selector: 'app-openapi-yaml-editor',
  standalone: true,
  templateUrl: './openapi-yaml-editor.component.html',
  styleUrl: './openapi-yaml-editor.component.scss',
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OpenApiYamlEditorComponent implements AfterViewInit, OnDestroy {
  readonly projectId = input('');
  private readonly session = inject(ProjectSpecSessionService);
  protected readonly oversized = signal(false);
  protected readonly sizeMessage = OPENAPI_STUDIO_CONTENT_TOO_LARGE_MESSAGE;
  protected readonly oversizedSource = computed(() => {
    const source = this.session.savedSource(this.projectId());
    return source && isOpenApiStudioContentTooLarge(source) ? source : undefined;
  });
  protected readonly draft = signal<string | undefined>(undefined);

  protected readonly downloadableDraft = computed(() => {
    const text = this.yaml();
    if (this.session.hasOversizedDraft(this.projectId())) {
      return this.draft() ?? this.session.get(this.projectId())?.persistedYaml ?? text;
    }
    return this.draft() ?? (this.oversized() && text !== this.oversizedSource() ? text : undefined);
  });

  protected download(text: string, name: string): void {
    downloadTextFile(text, name, 'text/yaml;charset=utf-8');
  }

  readonly yaml = input('');
  readonly ariaLabel = input('OpenAPI YAML editor');
  readonly consoleStorageKey = input('Apiora-info-code-console-height-v1');

  readonly yamlChange = output<string>();

  private readonly containerRef = viewChild.required<ElementRef<HTMLElement>>('container');
  private readonly hostRef = viewChild.required<ElementRef<HTMLElement>>('host');
  private readonly aceMountRef = viewChild.required<ElementRef<HTMLElement>>('aceMount');
  private readonly splitterRef = viewChild.required<ElementRef<HTMLElement>>('splitter');
  private readonly consolePanelRef = viewChild.required<ElementRef<HTMLElement>>('consolePanel');
  private readonly consoleOutputRef = viewChild.required<ElementRef<HTMLElement>>('consoleOutput');
  private readonly consoleCountRef = viewChild.required<ElementRef<HTMLElement>>('consoleCount');

  private workbench: YamlEditorWorkbench | null = null;
  private resolveLine?: YamlPositionResolver;
  private pendingValidation?: ReturnType<typeof setTimeout>;
  private syncingExternalYaml = false;
  private readonly destroyRef = inject(DestroyRef);
  private initStarted = false;

  constructor() {
    effect(() => this.draft.set(this.session.recoveryDraft(this.projectId())));
    effect(() => {
      const text = this.yaml();
      if (!this.workbench || this.syncingExternalYaml) {
        return;
      }
      if (text === this.workbench.getText()) {
        return;
      }
      this.workbench.setText(text, true);
      this.validateAndShowProblems(text);
    });
  }

  ngAfterViewInit(): void {
    void this.initWorkbench();
  }

  ngOnDestroy(): void {
    clearTimeout(this.pendingValidation);
    this.workbench?.destroy();
    this.workbench = null;
  }

  adjustFontSize(delta: number): void {
    this.workbench?.adjustFontSize(delta);
  }

  resize(): void {
    this.workbench?.resize();
  }

  private async initWorkbench(): Promise<void> {
    if (this.initStarted) {
      return;
    }
    this.initStarted = true;

    try {
      await ensureAceEditorLoaded();
      if (this.destroyRef.destroyed) return;

      this.workbench = new YamlEditorWorkbench({
        elements: {
          container: this.containerRef().nativeElement,
          host: this.hostRef().nativeElement,
          aceMount: this.aceMountRef().nativeElement,
          splitter: this.splitterRef().nativeElement,
          consolePanel: this.consolePanelRef().nativeElement,
          consoleOutput: this.consoleOutputRef().nativeElement,
          consoleCount: this.consoleCountRef().nativeElement,
        },
        consoleStorageKey: this.consoleStorageKey(),
        initialConsoleHeight: 144,
        minConsoleHeight: 96,
        maxConsoleHeight: 360,
        fontSizeStorageKey: YAML_CODE_FONT_SIZE_STORAGE_KEY,
        initialFontSize: YAML_CODE_FONT_SIZE_DEFAULT,
        minFontSize: 9,
        maxFontSize: 22,
        onChange: (text) => this.handleEditorChange(text),
      });
      this.workbench.init();

      const initial = this.yaml();
      if (initial) {
        this.workbench.setText(initial, true);
        this.validateAndShowProblems(initial);
      }

      requestAnimationFrame(() => this.workbench?.resize());
    } catch {
      this.workbench?.destroy();
      this.workbench = null;
    }
  }

  private handleEditorChange(text: string): void {
    this.syncingExternalYaml = true;
    this.validateAndShowProblems(text, true);
    const draft = this.oversized() ? text : undefined;
    this.draft.set(draft);
    this.session.setRecoveryDraft(this.projectId(), draft);
    this.yamlChange.emit(text);
    this.syncingExternalYaml = false;
  }

  focusDiagnostic(
    diagnostic: ProjectLintDiagnosticResponse,
    publishedSource: string | undefined,
  ): void {
    const editor = this.workbench?.getEditor();
    if (!editor) return;

    const source = editor.getValue();
    const current =
      publishedSource === source ||
      (publishedSource?.startsWith(source) &&
        stripApioraStudioExtensionsFromYaml(publishedSource) === source);
    let line = current ? diagnostic.line : undefined;
    let column = Math.max(0, (diagnostic.column ?? 1) - 1);
    if (!line) {
      if (!current && diagnostic.path === '#') return;
      if (!this.resolveLine) {
        const document = parseDocument(source);
        if (document.errors.length) return;
        this.resolveLine = createYamlPositionResolver(source, document);
      }
      const row = this.resolveLine(diagnostic.path);
      if (row == null && diagnostic.path !== '#') return;
      line = (row ?? 0) + 1;
      column = 0;
    }

    editor.focus();
    editor.gotoLine(line, column, false);
    editor.scrollToLine(line - 1, true, false, () => undefined);
  }

  private validateAndShowProblems(text: string, defer = false): void {
    clearTimeout(this.pendingValidation);
    this.resolveLine = undefined;
    if (!this.workbench) {
      return;
    }

    this.oversized.set(isOpenApiStudioContentTooLarge(text));
    if (this.oversized() || !text.trim()) {
      this.workbench.setProblems([]);
      return;
    }

    // Only local annotations can wait. Draft recovery and yamlChange need every edit.
    if (defer) {
      this.workbench.setProblems([]);
      this.pendingValidation = setTimeout(() => this.showProblems(text), LOCAL_PROBLEMS_DELAY_MS);
      return;
    }
    this.showProblems(text);
  }

  private showProblems(text: string): void {
    const problems = checkOpenApiForEditor(text);
    // Parser locations are one-based; Ace rows and columns are zero-based.
    this.workbench?.setProblems(
      problems.map((problem) => ({
        ...problem,
        row: problem.line == null ? undefined : Math.max(0, problem.line - 1),
        column: problem.column == null ? undefined : Math.max(0, problem.column - 1),
      })),
    );
  }
}
