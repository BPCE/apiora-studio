import { CdkDrag } from '@angular/cdk/drag-drop';
import { NgClass } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormArray, FormBuilder, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { SplitPanelComponent, ToastService } from '@apiora/angular-ui';
import { catchError, EMPTY, of, tap } from 'rxjs';

import type { Project, ProjectLintDiagnosticResponse } from '@apiora/contracts';
import { AuthService } from '../../../../core/auth/services/auth.service';
import { readWorkspaceLabel } from '../../../../core/auth/utils/jwt-workspace';
import { contractExportFilename } from '../../../../core/utils/contract-export-filename';
import { WorkspaceShellComponent } from '../../../workspace/layout/workspace-shell.component';
import { OpenApiYamlEditorComponent } from '../../components/openapi-yaml-editor/openapi-yaml-editor.component';
import { ProjectPreviewTabsComponent } from '../../components/project-preview-tabs/project-preview-tabs.component';
import { ProjectGuidelinesPanelComponent } from '../../components/project-guidelines-panel/project-guidelines-panel.component';
import { ProjectLinterPanelComponent } from '../../components/project-linter-panel/project-linter-panel.component';
import { ProjectStepCodeToolbarComponent } from '../../components/project-step-code-toolbar/project-step-code-toolbar.component';
import { ProjectStepNavComponent } from '../../components/project-step-nav/project-step-nav.component';
import {
  ModelingReorderDirective,
  ModelingReorderHandleDirective,
  type ModelingReorder,
} from '../../components/modeling-reorder/modeling-reorder.directive';
import {
  ModelingYamlDocument,
  mergeModelingStudioYaml,
  renameApiPath,
  reorderApiPaths,
  updateApiPathSummaries,
} from '@apiora/studio-spec';
import { BusyProgressOverlayComponent } from '../../components/busy-progress-overlay/busy-progress-overlay.component';
import {
  PROJECT_LOAD_LARGE_PROGRESS_MESSAGES,
  PROJECT_LOAD_PROGRESS_MESSAGES,
} from '../../config/busy-progress.messages';
import { isLargeOpenApiImport } from '../../utils/openapi-import-size.util';
import { SwaggerPreviewComponent } from '../../components/swagger-preview/swagger-preview.component';
import { ProjectLintNavigationService } from '../../services/project-lint-navigation.service';
import { ProjectSpecSessionService } from '../../services/project-spec-session.service';
import { ProjectLintBadgeService } from '../../services/project-lint-badge.service';
import { ProjectWorkspaceStore } from '../../services/project-workspace.store';
import {
  fetchProjectWorkspaceBundle$,
  rememberProjectWorkspaceBundle,
  tryReadWarmProjectWorkspace,
} from '../../utils/load-project-workspace.util';
import { ProjectsService } from '../../services/projects.service';
import {
  applyExportYamlToSpecState,
  buildProjectExportYaml,
  buildProjectPersistedYaml,
  createEmptyProjectSpecSnapshots,
  completeProjectSpecSnapshots,
} from '@apiora/studio-spec';
import { type OpenApiEndpointsDoc } from '@apiora/studio-spec';
import {
  buildOpenApiDocument,
  createEmptyOpenApiInfoForm,
  type OpenApiInfoForm,
  type OpenApiSpecExtras,
} from '@apiora/studio-spec';
import { type OpenApiNeedsForm } from '@apiora/studio-spec';
import {
  buildOpenApiPathsFromRows,
  createEmptyPathRow,
  normalizeOpenApiPath,
  OPENAPI_HTTP_METHODS,
  type OpenApiHttpMethod,
  type OpenApiPathRowForm,
  resolvePathRowsFromOpenApiPaths,
  resolvePathRowsFromOpenApiYaml,
} from '@apiora/studio-spec';
import { buildLintControlClass } from '../../utils/lint/core/project-lint-control.util';
import type { LinterSeverityFilter } from '../../utils/lint/core/project-lint-display.util';
import { focusLintField } from '../../utils/lint/core/project-lint-field-focus.util';
import { preferDiagnosticLintFieldId } from '../../utils/lint/core/project-lint-text.util';
import { parsePathsLintPointer } from '../../utils/lint/core/project-lint-pointer.util';
import {
  createEmptyPathRowForLint,
  ensurePathsRowForLintFocus,
  resolvePathsFormFieldId,
} from '../../utils/lint/navigation/project-paths-lint-navigation.util';
import { ProjectStepLintFocusBridge } from '../../utils/lint/bridge/project-step-lint-focus.bridge';
import { ProjectStepCodeEditorBridge } from '../../utils/editor/project-step-code-editor.bridge';
import { PROJECT_STEP_CODE_CONSOLE_HEIGHT_KEY } from '../../utils/editor/project-step-code-editor.constants';
import { scheduleSyncProjectCurrentStep } from '../../utils/project-current-step.util';
import {
  applyCodeEditorYaml,
  applyFormExport,
  bootstrapSessionAfterPageHydrate,
  createProjectSpecPersistHost,
  mergeInfoWithLatestProjectState,
  pickStudioExtensionSnapshots,
  resolveSessionPersistYaml,
  resolveEditorYaml,
  resolveSwaggerDoc,
  type ProjectSpecPersistSaved,
  type StudioExtensionSnapshots,
} from '../../utils/project-spec-persist.util';

@Component({
  selector: 'app-project-paths-page',
  standalone: true,
  imports: [
    NgClass,
    CdkDrag,
    ModelingReorderDirective,
    ModelingReorderHandleDirective,
    ReactiveFormsModule,
    WorkspaceShellComponent,
    ProjectStepNavComponent,
    BusyProgressOverlayComponent,
    SwaggerPreviewComponent,
    OpenApiYamlEditorComponent,
    ProjectLinterPanelComponent,
    ProjectGuidelinesPanelComponent,
    ProjectPreviewTabsComponent,
    ProjectStepCodeToolbarComponent,
    SplitPanelComponent,
  ],
  templateUrl: './project-paths.page.html',
  styleUrl: './project-paths.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectPathsPage implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly projectsService = inject(ProjectsService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly lintNavigation = inject(ProjectLintNavigationService);
  private readonly specSession = inject(ProjectSpecSessionService);
  private readonly workspaceStore = inject(ProjectWorkspaceStore);
  protected readonly lintBadge = inject(ProjectLintBadgeService);
  private readonly fb = inject(FormBuilder);

  protected readonly httpMethods = OPENAPI_HTTP_METHODS;
  protected readonly loading = signal(true);
  protected readonly loadIsLarge = signal(false);
  protected readonly loadProgressTitle = computed(() =>
    this.loadIsLarge() ? 'Loading a large OpenAPI contract' : 'Loading project',
  );
  protected readonly loadProgressMessages = computed(() =>
    this.loadIsLarge() ? PROJECT_LOAD_LARGE_PROGRESS_MESSAGES : PROJECT_LOAD_PROGRESS_MESSAGES,
  );
  protected readonly activeTab = signal<'form' | 'code' | 'assistant'>('form');
  protected readonly swaggerAsideTab = signal<'swagger' | 'guidelines' | 'linter'>('swagger');
  protected readonly lintRefreshToken = signal(0);
  private readonly specPersist = createProjectSpecPersistHost({
    destroyRef: this.destroyRef,
    specSession: this.specSession,
    projectsService: this.projectsService,
    lintBadge: this.lintBadge,
    toast: this.toast,
    step: 'paths',
    coalesce: { quietMs: 600, maxWaitMs: 2500 },
    errorMessage: 'Could not save API paths.',
    getProjectId: () => this.projectId,
    getProject: () => this.project(),
    isAutoSaveEnabled: () => this.autoSaveEnabled,
    isLoading: () => this.loading(),
    buildFallbackYaml: () => this.buildCurrentYaml(),
    applySaved: (saved) => this.applyPersistedSpec(saved),
    lintRefreshToken: this.lintRefreshToken,
  });
  readonly canDeactivate = (): Promise<boolean> => this.specPersist.canLeave();

  protected readonly lintHighlight = signal<{
    fieldId: string;
    severity: LinterSeverityFilter;
  } | null>(null);

  protected readonly project = signal<Project | null>(null);
  protected readonly specVersion = signal('3.0.3');
  protected readonly specExtras = signal<OpenApiSpecExtras>({
    paths: {},
    components: { schemas: {} },
  });
  protected readonly infoSnapshot = signal<OpenApiInfoForm>(createEmptyOpenApiInfoForm());
  protected readonly needsSnapshot = signal<OpenApiNeedsForm | null>(null);
  protected readonly endpointsSnapshot = signal<OpenApiEndpointsDoc | null>(null);
  protected readonly studioExtensions = signal<StudioExtensionSnapshots>(
    pickStudioExtensionSnapshots(createEmptyProjectSpecSnapshots()),
  );
  protected readonly codeConsoleStorageKey = PROJECT_STEP_CODE_CONSOLE_HEIGHT_KEY.paths;

  private readonly formPanelRef = viewChild<ElementRef<HTMLElement>>('formPanel');
  private readonly pathsTableScrollRef = viewChild<ElementRef<HTMLElement>>('pathsTableScroll');
  private readonly yamlEditorRef = viewChild(OpenApiYamlEditorComponent);
  private readonly formRevision = signal(0);
  protected codeEditor!: ProjectStepCodeEditorBridge;
  protected lintFocus!: ProjectStepLintFocusBridge;

  protected readonly previewSpec = computed(() => {
    this.formRevision();
    const onCodeTab = this.activeTab() === 'code';
    return resolveSwaggerDoc(this.specSession, this.projectId, {
      preferCodeYaml: onCodeTab ? (this.codeEditor?.codeEditorYaml() ?? '') : '',
      codeEditorOpen: onCodeTab,
      buildFromForm: () =>
        buildOpenApiDocument(
          this.infoSnapshot(),
          this.specVersion(),
          this.buildSpecExtras(),
          this.needsSnapshot(),
          null,
          { preview: true },
        ),
    });
  });

  protected readonly workspaceLabel = computed(() => {
    const token = this.auth.token();
    if (!token) {
      return 'Workspace';
    }
    return readWorkspaceLabel(token);
  });

  private readonly pathNames = new WeakMap<FormGroup, string>();
  protected readonly pathsForm = this.fb.nonNullable.group({
    endpoints: this.fb.nonNullable.array<FormGroup>([]),
  });

  protected projectId = '';

  private autoSaveEnabled = false;
  private lintFocusTimer: ReturnType<typeof setTimeout> | null = null;

  ngOnInit(): void {
    const projectId = this.route.snapshot.paramMap.get('projectId');
    if (!projectId) {
      void this.router.navigate(['/workspace/projects']);
      return;
    }

    this.projectId = projectId;
    this.specPersist.bindUnloadGuard();
    this.destroyRef.onDestroy(() => this.specSession.releaseModelingDocument(this.projectId));

    this.codeEditor = new ProjectStepCodeEditorBridge({
      destroyRef: this.destroyRef,
      router: this.router,
      activeTab: this.activeTab,
      formPanelRef: this.formPanelRef,
      yamlEditorRef: this.yamlEditorRef,
      getExportYaml: () =>
        resolveEditorYaml(this.specSession, this.projectId, this.buildExportYaml()),
      onValidYaml: (text) => this.applyYamlEditorText(text),
      scheduleFormYamlSync: () => this.codeEditor.scheduleYamlSyncFromForm(),
    });

    this.lintFocus = new ProjectStepLintFocusBridge({
      yamlEditorRef: this.yamlEditorRef,
      getProjectId: () => this.projectId,
      step: 'paths',
      route: this.route,
      lintNavigation: this.lintNavigation,
      swaggerAsideTab: this.swaggerAsideTab,
      focusLint: (diagnostic, severity, preferredFieldId, onSuccess) =>
        this.applyPathsLintFocus(diagnostic, severity, preferredFieldId, onSuccess),
    });

    this.specPersist.bindAutosave(
      this.pathsForm.valueChanges.pipe(
        tap(() => {
          this.formRevision.update((revision) => revision + 1);
          this.syncSessionFromForm();
          this.codeEditor.notifyFormRevision();
        }),
      ),
    );

    this.loadProject(projectId);
  }

  protected get endpoints(): FormArray<FormGroup> {
    return this.pathsForm.controls.endpoints;
  }

  protected endpointGroups(): FormGroup[] {
    return this.endpoints.controls;
  }

  protected pathRowKey(row: FormGroup): string {
    const path = normalizeOpenApiPath(String(row.get('path')?.value ?? ''));
    return path ? `${row.get('method')?.value}:${path}` : '';
  }

  protected pathRowKeys(): string[] {
    return this.endpointGroups().map((row) => this.pathRowKey(row));
  }

  protected reorderPaths(move: ModelingReorder): void {
    const groups = this.endpointGroups();
    const keys = this.pathRowKeys();
    if (new Set(keys.filter(Boolean)).size !== keys.filter(Boolean).length) return;
    const from = groups[keys.indexOf(move.from)];
    const to = groups[keys.indexOf(move.to)];
    const entry = this.specSession.get(this.projectId);
    if (!entry || !from || !to || from === to) return;
    const document = this.specSession.getModelingDocument(this.projectId, (current) =>
      ModelingYamlDocument.parse(
        mergeModelingStudioYaml(current.exportYaml, current.persistedYaml),
      ),
    );
    const result = reorderApiPaths(
      entry,
      { method: from.get('method')?.value, path: from.get('path')?.value },
      { method: to.get('method')?.value, path: to.get('path')?.value },
      document ?? undefined,
    );
    if (!result) {
      this.toast.show('Cannot reorder these paths. Check the document and YAML anchor order.', {
        variant: 'warning',
      });
      return;
    }
    const { yamlDocument, ...updated } = result;
    if (
      !this.specSession.commitModelingDocument(
        this.projectId,
        entry,
        { ...entry, ...updated, exportLocked: true, origin: 'form' },
        yamlDocument,
      )
    )
      return;
    // Reuse form controls so a moved row retains its identity and input state.
    const nativeRows = resolvePathRowsFromOpenApiPaths(result.doc.paths, null);
    const ordered = nativeRows.flatMap((row) => {
      const existing = groups[keys.indexOf(`${row.method}:${row.path}`)];
      return existing ? [existing] : [];
    });
    const remaining = groups.filter((row) => !ordered.includes(row));
    this.endpoints.clear({ emitEvent: false });
    for (const row of [...ordered, ...remaining]) this.endpoints.push(row, { emitEvent: false });
    this.specExtras.update((extras) => ({ ...extras, paths: result.doc.paths }));
    this.formRevision.update((revision) => revision + 1);
    this.codeEditor.notifyFormRevision();
    this.specPersist.enqueue();
  }

  protected addPathRow(row?: OpenApiPathRowForm): void {
    this.pushPathRow(row);
    this.scrollLastPathRowIntoView();
  }

  private pushPathRow(row?: OpenApiPathRowForm, emitEvent = true): void {
    const source = row ?? createEmptyPathRow();
    const path = normalizeOpenApiPath(source.path);
    const group = this.fb.nonNullable.group({
      action: [source.action],
      method: [source.method],
      path: this.fb.nonNullable.control(path, { updateOn: 'blur' }),
      tag: [source.tag ?? ''],
    });
    this.pathNames.set(group, path);
    this.endpoints.push(group, { emitEvent });
  }

  private scrollLastPathRowIntoView(): void {
    const index = this.endpoints.length - 1;
    if (index < 0) {
      return;
    }

    queueMicrotask(() => {
      requestAnimationFrame(() => {
        const scroller = this.pathsTableScrollRef()?.nativeElement;
        scroller?.scrollTo({ top: scroller.scrollHeight, behavior: 'smooth' });
        const input = document.getElementById(`paths-row-${index}-action`);
        if (input instanceof HTMLInputElement) {
          input.focus();
        }
      });
    });
  }

  protected removePathRow(index: number): void {
    this.endpoints.removeAt(index);
  }

  protected normalizePathRow(index: number): void {
    const control = this.endpoints.at(index)?.get('path');
    if (!control) {
      return;
    }
    const next = normalizeOpenApiPath(String(control.value ?? ''));
    if (next !== control.value) {
      control.setValue(next);
    }
  }

  protected switchTab(tab: 'form' | 'code' | 'assistant'): void {
    this.codeEditor.switchTab(tab, () => {
      this.toast.show('"AI Assistant" is coming soon.', { variant: 'info' });
    });
  }

  protected adjustCodeFontSize(delta: number): void {
    this.codeEditor.adjustCodeFontSize(delta);
  }

  protected onYamlImported(yaml: string): void {
    this.activeTab.set('code');
    this.applyYamlEditorText(yaml);
  }

  protected toggleCodeFullscreen(): void {
    this.codeEditor.toggleCodeFullscreen();
  }

  protected onCodeEditorYamlChange(text: string): void {
    this.codeEditor.onCodeEditorYamlChange(text);
  }

  protected switchSwaggerAsideTab(tab: 'swagger' | 'guidelines' | 'linter'): void {
    this.swaggerAsideTab.set(tab);
  }

  protected lintControlClass(fieldId: string): string {
    return buildLintControlClass(fieldId, this.lintHighlight(), 'project-paths');
  }

  protected onActiveRulesetChange(activeRulesetId: string | null): void {
    this.project.update((current) => (current ? { ...current, activeRulesetId } : current));
    this.lintRefreshToken.update((token) => token + 1);
    this.lintBadge.refresh(this.projectId, this.destroyRef, true);
  }

  protected exportSpec(): void {
    this.specPersist.flush();
    const yaml = resolveEditorYaml(this.specSession, this.projectId, this.buildExportYaml());
    const blob = new Blob([yaml], { type: 'text/yaml' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = contractExportFilename(yaml, 'yaml');
    anchor.click();
    URL.revokeObjectURL(url);
  }

  private loadProject(projectId: string): void {
    const warm = tryReadWarmProjectWorkspace(projectId, this.specSession, this.workspaceStore);
    this.loading.set(!warm);
    this.loadIsLarge.set(false);
    this.autoSaveEnabled = false;

    const source$ = warm
      ? of(warm)
      : fetchProjectWorkspaceBundle$(
          projectId,
          this.projectsService,
          this.specSession,
          this.workspaceStore,
        ).pipe(
          catchError(() => {
            this.loading.set(false);
            this.toast.show('Could not load project.', { variant: 'danger' });
            void this.router.navigate(['/workspace/projects']);
            return EMPTY;
          }),
        );

    source$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((bundle) => {
      const project = bundle.project;
      const content = bundle.hydrateContent;
      const loaded = bundle.snapshots;
      this.project.set(project);
      scheduleSyncProjectCurrentStep(
        this.destroyRef,
        this.projectsService,
        project,
        'paths',
        (synced) => {
          this.project.set(synced);
          this.workspaceStore.patchProject(synced);
        },
      );
      this.loadIsLarge.set(isLargeOpenApiImport(content));
      this.specVersion.set(loaded.specVersion);
      this.specExtras.set({
        paths: {},
        components: loaded.specExtras.components,
        tags: loaded.specExtras.tags,
        documentTag: loaded.specExtras.documentTag,
      });
      this.infoSnapshot.set(mergeInfoWithLatestProjectState(project, content));
      this.needsSnapshot.set(loaded.needs);
      this.endpointsSnapshot.set(loaded.endpoints);
      this.studioExtensions.set(pickStudioExtensionSnapshots(loaded));
      this.setPathsForm(resolvePathRowsFromOpenApiPaths(loaded.specExtras.paths, loaded.needs));
      this.formRevision.update((revision) => revision + 1);
      bootstrapSessionAfterPageHydrate(
        this.specSession,
        this.projectId,
        content,
        this.buildExportYaml(),
        this.buildCurrentYaml(),
      );
      this.specPersist.markHydrated();
      rememberProjectWorkspaceBundle(
        this.projectId,
        project,
        content,
        loaded,
        this.specSession,
        this.workspaceStore,
      );
      this.autoSaveEnabled = true;
      this.loading.set(false);
      this.lintBadge.refresh(this.projectId, this.destroyRef);
      this.lintFocus.applyPendingFocusOnLanding();
    });
  }

  private applyPathsLintFocus(
    diagnostic: ProjectLintDiagnosticResponse | undefined,
    severity: LinterSeverityFilter,
    preferredFieldId = '',
    onSuccess?: () => void,
  ): void {
    if (this.activeTab() !== 'form') {
      this.activeTab.set('form');
    }

    const fieldId = preferDiagnosticLintFieldId(diagnostic, preferredFieldId, (value) =>
      this.resolvePathsLintFieldId(value),
    );
    if (!fieldId) {
      return;
    }

    this.focusPathsField(fieldId, severity, onSuccess);
  }

  private resolvePathsLintFieldId(diagnostic?: ProjectLintDiagnosticResponse): string | null {
    if (!diagnostic) {
      return null;
    }

    this.ensurePathsRowForDiagnostic(diagnostic);
    return resolvePathsFormFieldId(diagnostic, this.readPathRows());
  }

  private ensurePathsRowForDiagnostic(diagnostic: ProjectLintDiagnosticResponse): void {
    const pointer = parsePathsLintPointer(diagnostic.path);
    if (!pointer || pointer.kind !== 'path') {
      return;
    }

    const existingIndex = ensurePathsRowForLintFocus(this.readPathRows(), diagnostic);
    if (existingIndex !== null) {
      return;
    }

    this.addPathRow(createEmptyPathRowForLint(pointer.openApiPath));
  }

  private focusPathsField(
    fieldId: string,
    severity: LinterSeverityFilter,
    onSuccess?: () => void,
  ): void {
    focusLintField(
      fieldId,
      severity,
      (highlight) => this.lintHighlight.set(highlight),
      () => this.lintFocusTimer,
      (timer) => {
        this.lintFocusTimer = timer;
      },
      onSuccess,
    );
  }

  private setPathsForm(rows: OpenApiPathRowForm[]): void {
    this.endpoints.clear({ emitEvent: false });
    for (const row of rows) {
      this.pushPathRow(row, false);
    }
    if (this.endpoints.length === 0) {
      this.pushPathRow(undefined, false);
    }
  }

  private readPathRows(): OpenApiPathRowForm[] {
    const raw = this.pathsForm.getRawValue() as {
      endpoints: { action: string; method: string; path: string; tag: string }[];
    };

    return raw.endpoints.map((row) => ({
      action: row.action,
      method: (row.method || 'GET') as OpenApiHttpMethod,
      path: normalizeOpenApiPath(row.path),
      tag: row.tag ?? '',
    }));
  }

  private buildSpecExtras(): OpenApiSpecExtras {
    const base = this.specExtras();
    return {
      paths: buildOpenApiPathsFromRows(this.readPathRows(), base.paths),
      components: base.components,
      tags: base.tags,
      documentTag: base.documentTag,
    };
  }

  private readSpecSnapshots() {
    return completeProjectSpecSnapshots({
      specVersion: this.specVersion(),
      specExtras: this.buildSpecExtras(),
      ...this.studioExtensions(),
    });
  }

  private buildExportYaml(): string {
    return buildProjectExportYaml(this.infoSnapshot(), this.readSpecSnapshots());
  }

  private buildCurrentYaml(): string {
    return buildProjectPersistedYaml(this.infoSnapshot(), this.readSpecSnapshots());
  }

  private applyYamlEditorText(text: string): boolean {
    const applied = applyExportYamlToSpecState(text, this.studioExtensions());
    if (!applied.ok) {
      return false;
    }

    this.specVersion.set(applied.snapshots.specVersion);
    this.specExtras.set({
      paths: {},
      components: applied.snapshots.specExtras.components,
      tags: applied.snapshots.specExtras.tags,
      documentTag: applied.snapshots.specExtras.documentTag,
    });
    this.infoSnapshot.set(applied.info);
    this.needsSnapshot.set(applied.snapshots.needs);
    this.setPathsForm(resolvePathRowsFromOpenApiYaml(text, applied.snapshots.needs));
    this.formRevision.update((revision) => revision + 1);

    const yaml = this.buildCurrentYaml();
    applyCodeEditorYaml(this.specSession, this.projectId, text, yaml);
    if (this.autoSaveEnabled) {
      this.specPersist.enqueue();
    }
    return true;
  }

  private syncSessionFromForm(): void {
    if (!this.autoSaveEnabled || this.loading()) {
      return;
    }
    const entry = this.specSession.get(this.projectId);
    const rows = this.readPathRows();
    for (const [index, group] of this.endpointGroups().entries()) {
      const from = this.pathNames.get(group);
      const to = rows[index].path;
      if (from === to) continue;
      if (!from || !entry || !Object.hasOwn(entry.doc.paths, from)) {
        this.pathNames.set(group, to);
        continue;
      }

      // Each method has a row, but they share one Path Item and its parameters.
      const source = resolveSessionPersistYaml(this.specSession, this.projectId, entry.exportYaml);
      const result = renameApiPath(entry.doc, source, from, to);
      if (!result) {
        group.get('path')?.setValue(from, { emitEvent: false });
        this.toast.show('Cannot rename this path. Check for conflicts or shared YAML anchors.', {
          variant: 'warning',
        });
        return;
      }
      const { yamlDocument, ...updated } = result;
      if (
        !this.specSession.commitModelingDocument(
          this.projectId,
          entry,
          { ...entry, ...updated, origin: 'form', exportLocked: true },
          yamlDocument,
        )
      )
        return;
      for (const peer of this.endpointGroups()) {
        if (this.pathNames.get(peer) !== from) continue;
        this.pathNames.set(peer, to);
        peer.get('path')?.setValue(to, { emitEvent: false });
      }
      this.specExtras.update((extras) => ({ ...extras, paths: result.doc.paths }));
      return;
    }
    const nativeRows = entry ? resolvePathRowsFromOpenApiPaths(entry.doc.paths, null) : [];
    if (
      entry &&
      rows.length === nativeRows.length &&
      rows.every(
        (row, index) =>
          row.path === nativeRows[index]?.path && row.method === nativeRows[index]?.method,
      )
    ) {
      if (rows.every((row, index) => row.action === nativeRows[index]?.action)) return;
      const document = this.specSession.getModelingDocument(this.projectId, (current) =>
        ModelingYamlDocument.parse(
          mergeModelingStudioYaml(current.exportYaml, current.persistedYaml),
        ),
      );
      const result = updateApiPathSummaries(entry, rows, document ?? undefined);
      if (result) {
        const { yamlDocument, ...updated } = result;
        this.specSession.commitModelingDocument(
          this.projectId,
          entry,
          { ...entry, ...updated, origin: 'form', exportLocked: true },
          yamlDocument,
        );
      } else {
        this.toast.show('Cannot edit this shared YAML operation. Use Code Editor.', {
          variant: 'warning',
        });
      }
      return;
    }
    applyFormExport(
      this.specSession,
      this.projectId,
      this.buildExportYaml(),
      this.buildCurrentYaml(),
      { pathsAuthority: true },
    );
  }

  private applyPersistedSpec(saved: ProjectSpecPersistSaved): void {
    this.infoSnapshot.set(saved.info);
    this.needsSnapshot.set(saved.snapshots.needs);
    this.endpointsSnapshot.set(saved.snapshots.endpoints);
    this.studioExtensions.set(pickStudioExtensionSnapshots(saved.snapshots));
    this.specExtras.set({
      paths: saved.snapshots.specExtras.paths,
      components: saved.snapshots.specExtras.components,
      tags: saved.snapshots.specExtras.tags,
      documentTag: saved.snapshots.specExtras.documentTag,
    });
    this.project.set({
      ...saved.project,
      currentStep: 'paths',
    });
  }
}
