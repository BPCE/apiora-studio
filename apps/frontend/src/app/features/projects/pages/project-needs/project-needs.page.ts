import { applyFormChanges } from '../../utils/project-spec-session.form';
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
  completeProjectSpecSnapshots,
  createEmptyProjectSpecSnapshots,
} from '@apiora/studio-spec';
import { type OpenApiEndpointsDoc } from '@apiora/studio-spec';
import {
  buildOpenApiDocument,
  createEmptyOpenApiInfoForm,
  type OpenApiInfoForm,
  type OpenApiSpecExtras,
} from '@apiora/studio-spec';
import {
  createEmptyNeedRow,
  createEmptyWhatBlock,
  type OpenApiNeedRowForm,
  serializeNeedsForExtension,
  type OpenApiNeedsForm,
  type OpenApiWhatBlockForm,
  parseNeedsFromOpenApiYaml,
} from '@apiora/studio-spec';
import type { LinterSeverityFilter } from '../../utils/lint/core/project-lint-display.util';
import { focusLintField } from '../../utils/lint/core/project-lint-field-focus.util';
import { preferDiagnosticLintFieldId } from '../../utils/lint/core/project-lint-text.util';
import { resolveNeedsFormFieldId } from '../../utils/lint/navigation/project-needs-lint-navigation.util';
import { ProjectStepLintFocusBridge } from '../../utils/lint/bridge/project-step-lint-focus.bridge';
import { ProjectStepCodeEditorBridge } from '../../utils/editor/project-step-code-editor.bridge';
import { PROJECT_STEP_CODE_CONSOLE_HEIGHT_KEY } from '../../utils/editor/project-step-code-editor.constants';
import { scheduleSyncProjectCurrentStep } from '../../utils/project-current-step.util';
import {
  applyCodeEditorYaml,
  bootstrapSessionAfterPageHydrate,
  createProjectSpecPersistHost,
  mergeInfoWithLatestProjectState,
  pickStudioExtensionSnapshots,
  resolveEditorYaml,
  resolveSwaggerDoc,
  type ProjectSpecPersistSaved,
  type StudioExtensionSnapshots,
} from '../../utils/project-spec-persist.util';

@Component({
  selector: 'app-project-needs-page',
  standalone: true,
  imports: [
    NgClass,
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
  templateUrl: './project-needs.page.html',
  styleUrl: './project-needs.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectNeedsPage implements OnInit {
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
    step: 'needs',
    errorMessage: 'Could not save API needs.',
    getProjectId: () => this.projectId,
    getProject: () => this.project(),
    isAutoSaveEnabled: () => this.autoSaveEnabled,
    isLoading: () => this.loading(),
    buildFallbackYaml: () => this.buildCurrentYaml(),
    applySaved: (saved) => this.applyPersistedSpec(saved),
    lintRefreshToken: this.lintRefreshToken,
  });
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
  protected readonly endpointsSnapshot = signal<OpenApiEndpointsDoc | null>(null);
  protected readonly studioExtensions = signal<StudioExtensionSnapshots>(
    pickStudioExtensionSnapshots(createEmptyProjectSpecSnapshots()),
  );
  protected readonly codeConsoleStorageKey = PROJECT_STEP_CODE_CONSOLE_HEIGHT_KEY.needs;

  private readonly formPanelRef = viewChild<ElementRef<HTMLElement>>('formPanel');
  private readonly yamlEditorRef = viewChild(OpenApiYamlEditorComponent);
  private readonly formRevision = signal(0);
  protected codeEditor!: ProjectStepCodeEditorBridge;
  protected lintFocus!: ProjectStepLintFocusBridge;

  protected readonly previewSpec = computed(() => {
    this.formRevision();
    const onCodeTab = this.activeTab() === 'code';
    const codeYaml = onCodeTab ? (this.codeEditor?.codeEditorYaml() ?? '') : '';
    return resolveSwaggerDoc(this.specSession, this.projectId, {
      preferCodeYaml: codeYaml,
      codeEditorOpen: onCodeTab,
      buildFromForm: () =>
        buildOpenApiDocument(
          this.infoSnapshot(),
          this.specVersion(),
          this.specExtras(),
          this.readNeedsForm(),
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

  protected readonly needsForm = this.fb.nonNullable.group({
    whos: [''],
    whosUsers: [false],
    whosApplications: [false],
    whats: this.fb.nonNullable.array<FormGroup>([]),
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
      step: 'needs',
      route: this.route,
      lintNavigation: this.lintNavigation,
      swaggerAsideTab: this.swaggerAsideTab,
      focusLint: (diagnostic, severity, preferredFieldId, onSuccess) =>
        this.applyNeedsLintFocus(diagnostic, severity, preferredFieldId, onSuccess),
    });

    this.specPersist.bindAutosave(
      this.needsForm.valueChanges.pipe(
        tap(() => {
          this.formRevision.update((revision) => revision + 1);
          this.syncSessionFromForm();
          this.codeEditor.notifyFormRevision();
        }),
      ),
    );

    this.loadProject(projectId);
  }

  protected get whats(): FormArray<FormGroup> {
    return this.needsForm.controls.whats;
  }

  protected whatGroups(): FormGroup[] {
    return this.whats.controls;
  }

  protected rowGroups(whatIndex: number): FormGroup[] {
    return this.rows(whatIndex).controls;
  }

  protected addWhatBlock(block?: OpenApiWhatBlockForm): void {
    const source = block ?? createEmptyWhatBlock();
    const rows = this.fb.nonNullable.array<FormGroup>([]);
    for (const row of source.rows) {
      rows.push(this.createRowGroup(row));
    }
    if (rows.length === 0) {
      rows.push(this.createRowGroup());
    }

    this.whats.push(
      this.fb.nonNullable.group({
        what: [source.what],
        rows,
      }),
    );
  }

  protected removeWhatBlock(index: number): void {
    this.whats.removeAt(index);
  }

  protected addNeedRow(whatIndex: number, row?: OpenApiNeedRowForm): void {
    this.rows(whatIndex).push(this.createRowGroup(row));
  }

  protected removeNeedRow(whatIndex: number, rowIndex: number): void {
    this.rows(whatIndex).removeAt(rowIndex);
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
    const highlight = this.lintHighlight();
    if (!highlight || highlight.fieldId !== fieldId) {
      return '';
    }

    return `project-needs__control--lint-${highlight.severity}`;
  }

  protected onActiveRulesetChange(activeRulesetId: string | null): void {
    this.project.update((current) => (current ? { ...current, activeRulesetId } : current));
    this.lintRefreshToken.update((token) => token + 1);
    this.lintBadge.refresh(this.projectId, this.destroyRef, true);
  }

  protected exportSpec(): void {
    const yaml = resolveEditorYaml(this.specSession, this.projectId, this.buildExportYaml());
    const blob = new Blob([yaml], { type: 'text/yaml' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = contractExportFilename(yaml, 'yaml');
    anchor.click();
    URL.revokeObjectURL(url);
  }

  private rows(whatIndex: number): FormArray<FormGroup> {
    return this.whats.at(whatIndex).controls['rows'] as FormArray<FormGroup>;
  }

  private createRowGroup(row?: OpenApiNeedRowForm): FormGroup {
    const source = row ?? createEmptyNeedRow();
    return this.fb.nonNullable.group({
      how: [source.how],
      inputs: [source.inputs],
      outputs: [source.outputs],
      goal: [source.goal],
    });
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
        'needs',
        (synced) => {
          this.project.set(synced);
          this.workspaceStore.patchProject(synced);
        },
      );
      this.loadIsLarge.set(isLargeOpenApiImport(content));
      this.specVersion.set(loaded.specVersion);
      this.specExtras.set(loaded.specExtras);
      this.infoSnapshot.set(mergeInfoWithLatestProjectState(project, content));
      this.endpointsSnapshot.set(loaded.endpoints);
      this.studioExtensions.set(pickStudioExtensionSnapshots(loaded));

      const needs = parseNeedsFromOpenApiYaml(content);
      this.setNeedsForm(needs);
      this.previousNeeds = this.readNeedsForm();
      this.formRevision.update((revision) => revision + 1);
      bootstrapSessionAfterPageHydrate(this.specSession, this.projectId, content);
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

  private applyNeedsLintFocus(
    diagnostic: ProjectLintDiagnosticResponse | undefined,
    severity: LinterSeverityFilter,
    preferredFieldId = '',
    onSuccess?: () => void,
  ): void {
    if (this.activeTab() !== 'form') {
      this.activeTab.set('form');
    }

    const fieldId = preferDiagnosticLintFieldId(diagnostic, preferredFieldId, (value) =>
      resolveNeedsFormFieldId(value, this.readNeedsForm().whats),
    );
    if (!fieldId) {
      return;
    }

    this.focusNeedsField(fieldId, severity, onSuccess);
  }

  private focusNeedsField(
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

  private previousNeeds?: OpenApiNeedsForm;

  private setNeedsForm(needs: OpenApiNeedsForm): void {
    this.needsForm.patchValue(
      {
        whos: needs.whos,
        whosUsers: needs.whosUsers,
        whosApplications: needs.whosApplications,
      },
      { emitEvent: false },
    );
    this.whats.clear({ emitEvent: false });
    for (const block of needs.whats) {
      this.addWhatBlock(block);
    }
  }

  private readNeedsForm(): OpenApiNeedsForm {
    const raw = this.needsForm.getRawValue() as {
      whos: string;
      whosUsers: boolean;
      whosApplications: boolean;
      whats: OpenApiWhatBlockForm[];
    };
    return {
      apioraNeedsVersion: 1,
      whos: raw.whos,
      whosUsers: raw.whosUsers,
      whosApplications: raw.whosApplications,
      whats: raw.whats.map((block) => ({
        what: block.what,
        rows: block.rows.map((row) => ({
          how: row.how,
          inputs: row.inputs,
          outputs: row.outputs,
          goal: row.goal,
        })),
      })),
    };
  }

  private readSpecSnapshots() {
    return completeProjectSpecSnapshots({
      specVersion: this.specVersion(),
      specExtras: this.specExtras(),
      ...this.studioExtensions(),
      needs: this.readNeedsForm(),
    });
  }

  private buildExportYaml(): string {
    return buildProjectExportYaml(this.infoSnapshot(), this.readSpecSnapshots());
  }

  private buildCurrentYaml(): string {
    return buildProjectPersistedYaml(this.infoSnapshot(), this.readSpecSnapshots());
  }

  private applyYamlEditorText(text: string): boolean {
    const applied = applyExportYamlToSpecState(text, {
      ...this.studioExtensions(),
      needs: this.readNeedsForm(),
    });
    if (!applied.ok) {
      return false;
    }

    this.specVersion.set(applied.snapshots.specVersion);
    this.specExtras.set(applied.snapshots.specExtras);
    this.infoSnapshot.set(applied.info);
    this.formRevision.update((revision) => revision + 1);

    applyCodeEditorYaml(this.specSession, this.projectId, text);
    if (this.autoSaveEnabled) {
      this.specPersist.enqueue();
    }
    return true;
  }

  private syncSessionFromForm(): void {
    if (!this.autoSaveEnabled || this.loading()) {
      return;
    }
    const next = this.readNeedsForm();
    const previous = this.previousNeeds;
    if (!previous) return;
    const before = serializeNeedsForExtension(previous);
    const after = serializeNeedsForExtension(next);
    if (
      applyFormChanges(this.specSession, this.projectId, [
        { path: ['x-apiora-needs'], before, after },
      ])
    ) {
      this.previousNeeds = next;
    } else {
      this.autoSaveEnabled = false;
      this.setNeedsForm(previous);
      this.autoSaveEnabled = true;
      this.toast.show('Cannot safely change this YAML field. Use Code Editor to edit the source.', {
        variant: 'warning',
      });
    }
  }

  private applyPersistedSpec(saved: ProjectSpecPersistSaved): void {
    this.infoSnapshot.set(saved.info);
    this.endpointsSnapshot.set(saved.snapshots.endpoints);
    this.studioExtensions.set(pickStudioExtensionSnapshots(saved.snapshots));
    this.specExtras.set(saved.snapshots.specExtras);
    this.project.set({
      ...saved.project,
      currentStep: 'needs',
    });
  }
}
