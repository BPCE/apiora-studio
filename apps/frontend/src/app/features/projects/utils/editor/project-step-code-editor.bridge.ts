import { DestroyRef, ElementRef, signal, type Signal, type WritableSignal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationStart, Router } from '@angular/router';
import { isOpenApiStudioContentTooLarge } from '@apiora/contracts';
import { filter } from 'rxjs';

import type { OpenApiYamlEditorComponent } from '../../components/openapi-yaml-editor/openapi-yaml-editor.component';
import {
  PROJECT_STEP_CODE_FORM_SYNC_DEBOUNCE_MS,
  PROJECT_STEP_CODE_PARSE_DEBOUNCE_MS,
} from './project-step-code-editor.constants';
import {
  exitDocumentFullscreen,
  getActiveFullscreenElement,
  requestElementFullscreen,
} from './yaml-code-editor-chrome.util';

export type ProjectStepWorkspaceTab = 'form' | 'code' | 'assistant';

export interface ProjectStepCodeEditorBridgeOptions {
  destroyRef: DestroyRef;
  router?: Router;
  activeTab: WritableSignal<ProjectStepWorkspaceTab>;
  formPanelRef: Signal<ElementRef<HTMLElement> | undefined>;
  yamlEditorRef: Signal<OpenApiYamlEditorComponent | undefined>;
  getExportYaml: () => string;
  /** Return true when autosave should run after a valid YAML edit. */
  onValidYaml: (text: string) => boolean;
  /** Called after form-driven state changes while Code tab is open. */
  scheduleFormYamlSync?: () => void;
}

/**
 * Shared Code Editor tab behaviour (toolbar, fullscreen, YAML sync) for journey steps.
 */
export class ProjectStepCodeEditorBridge {
  readonly codeEditorYaml = signal('');
  readonly codeFullscreen = signal(false);

  private syncFromFormInProgress = false;
  private syncFromCodeInProgress = false;
  private hasUnappliedCodeDraft = false;
  private pendingCodeDraftText: string | null = null;
  private codeParseDebounceTimer: ReturnType<typeof setTimeout> | null = null;
  private yamlFromFormDebounceTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly options: ProjectStepCodeEditorBridgeOptions) {
    this.bindFullscreenListeners();
    this.bindNavigationFlush();
  }

  switchTab(tab: ProjectStepWorkspaceTab, onAssistant: () => void): void {
    if (this.codeFullscreen() && tab !== 'code') {
      return;
    }

    if (tab === 'assistant') {
      onAssistant();
      return;
    }

    if (tab !== 'code') {
      this.flushPendingCodeDraft();
    }

    if (tab === 'form' && this.codeFullscreen()) {
      void this.exitCodeFullscreen();
    }

    this.options.activeTab.set(tab);
    if (tab === 'code') {
      this.syncYamlFromForm();
      this.resizeEditor();
    }
  }

  onCodeEditorYamlChange(text: string): void {
    if (this.syncFromFormInProgress) {
      return;
    }

    this.hasUnappliedCodeDraft = true;
    this.pendingCodeDraftText = text;
    this.codeEditorYaml.set(text);
    if (this.codeParseDebounceTimer) {
      clearTimeout(this.codeParseDebounceTimer);
    }
    this.codeParseDebounceTimer = setTimeout(() => {
      this.flushPendingCodeDraft();
    }, PROJECT_STEP_CODE_PARSE_DEBOUNCE_MS);
  }

  adjustCodeFontSize(delta: number): void {
    this.options.yamlEditorRef()?.adjustFontSize(delta);
  }

  toggleCodeFullscreen(): void {
    const panel = this.options.formPanelRef()?.nativeElement;
    if (!panel) {
      return;
    }

    if (getActiveFullscreenElement() === panel) {
      void this.exitCodeFullscreen();
      return;
    }

    this.options.activeTab.set('code');
    this.syncYamlFromForm();
    void requestElementFullscreen(panel).then(() => {
      this.syncCodeFullscreenState();
      this.resizeEditor();
    });
  }

  notifyFormRevision(): void {
    this.options.scheduleFormYamlSync?.();
  }

  syncYamlFromForm(): void {
    if (this.syncFromCodeInProgress) {
      return;
    }
    if (this.hasUnappliedCodeDraft) {
      return;
    }
    this.syncFromFormInProgress = true;
    this.codeEditorYaml.set(this.options.getExportYaml());
    this.syncFromFormInProgress = false;
    this.hasUnappliedCodeDraft = false;
  }

  scheduleYamlSyncFromForm(): void {
    if (this.options.activeTab() !== 'code' || this.syncFromCodeInProgress) {
      return;
    }
    if (this.yamlFromFormDebounceTimer) {
      clearTimeout(this.yamlFromFormDebounceTimer);
    }
    this.yamlFromFormDebounceTimer = setTimeout(() => {
      this.syncYamlFromForm();
    }, PROJECT_STEP_CODE_FORM_SYNC_DEBOUNCE_MS);
  }

  flushPendingCodeDraft(): void {
    if (!this.hasUnappliedCodeDraft) {
      return;
    }
    if (this.syncFromCodeInProgress || this.syncFromFormInProgress) {
      return;
    }
    if (this.codeParseDebounceTimer) {
      clearTimeout(this.codeParseDebounceTimer);
      this.codeParseDebounceTimer = null;
    }

    const text = this.pendingCodeDraftText ?? this.codeEditorYaml();
    if (isOpenApiStudioContentTooLarge(text)) return;
    this.syncFromCodeInProgress = true;
    const applied = this.options.onValidYaml(text);
    this.syncFromCodeInProgress = false;
    if (applied) {
      this.hasUnappliedCodeDraft = false;
      this.pendingCodeDraftText = null;
    }
  }

  private bindNavigationFlush(): void {
    const router = this.options.router;
    if (!router) {
      return;
    }
    router.events
      .pipe(
        filter((event): event is NavigationStart => event instanceof NavigationStart),
        takeUntilDestroyed(this.options.destroyRef),
      )
      .subscribe(() => {
        this.flushPendingCodeDraft();
      });
  }

  private bindFullscreenListeners(): void {
    const sync = () => this.syncCodeFullscreenState();
    document.addEventListener('fullscreenchange', sync);
    document.addEventListener('webkitfullscreenchange', sync);
    this.options.destroyRef.onDestroy(() => {
      this.flushPendingCodeDraft();
      if (this.codeParseDebounceTimer) {
        clearTimeout(this.codeParseDebounceTimer);
      }
      if (this.yamlFromFormDebounceTimer) {
        clearTimeout(this.yamlFromFormDebounceTimer);
      }
      document.removeEventListener('fullscreenchange', sync);
      document.removeEventListener('webkitfullscreenchange', sync);
    });
  }

  private syncCodeFullscreenState(): void {
    const panel = this.options.formPanelRef()?.nativeElement;
    const on = !!panel && getActiveFullscreenElement() === panel;
    this.codeFullscreen.set(on);
    if (on) {
      this.options.activeTab.set('code');
      this.syncYamlFromForm();
      this.resizeEditor();
    }
  }

  private async exitCodeFullscreen(): Promise<void> {
    await exitDocumentFullscreen();
    this.syncCodeFullscreenState();
    this.resizeEditor();
  }

  private resizeEditor(): void {
    requestAnimationFrame(() => this.options.yamlEditorRef()?.resize());
  }
}
