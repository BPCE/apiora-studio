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
import { FormArray, FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { SplitPanelComponent, ToastService } from '@apiora/angular-ui';
import {
  catchError,
  debounceTime,
  distinctUntilChanged,
  EMPTY,
  filter,
  map,
  of,
  switchMap,
  tap,
} from 'rxjs';

import type { Project, ProjectLintDiagnosticResponse } from '@apiora/contracts';
import { AuthService } from '../../../../core/auth/services/auth.service';
import { readWorkspaceLabel } from '../../../../core/auth/utils/jwt-workspace';
import { WorkspaceShellComponent } from '../../../workspace/layout/workspace-shell.component';
import { OpenApiYamlEditorComponent } from '../../components/openapi-yaml-editor/openapi-yaml-editor.component';
import { ProjectGuidelinesPanelComponent } from '../../components/project-guidelines-panel/project-guidelines-panel.component';
import { ProjectLinterPanelComponent } from '../../components/project-linter-panel/project-linter-panel.component';
import { ProjectRulesetPickerComponent } from '../../components/project-ruleset-picker/project-ruleset-picker.component';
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
  buildOpenApiDocument,
  buildProjectExportYaml,
  buildProjectPersistedYaml,
  completeProjectSpecSnapshots,
  createEmptyProjectSpecSnapshots,
  parseInfoFromOpenApiYaml,
  type OpenApiEndpointsDoc,
  type OpenApiInfoForm,
  type OpenApiNeedsForm,
  type OpenApiServerForm,
  type OpenApiSpecExtras,
} from '@apiora/studio-spec';
import {
  applyCodeEditorYaml,
  applyFormExport,
  bootstrapSessionAfterPageHydrate,
  createEmptyOpenApiPreviewDocument,
  isBlankOpenApiYaml,
  mergeInfoPreserveUnknown,
  persistProjectStepSpec,
  pickStudioExtensionSnapshots,
  resolveEditorYaml,
  resolveOpenApiInfoTitle,
  resolveSwaggerDoc,
  type ServerSpecState,
  type StudioExtensionSnapshots,
} from '../../utils/project-spec-persist.util';
import { type LinterSeverityFilter } from '../../utils/lint/core/project-lint-display.util';
import { focusLintField } from '../../utils/lint/core/project-lint-field-focus.util';
import { preferDiagnosticLintFieldId } from '../../utils/lint/core/project-lint-text.util';
import { resolveInfoFormFieldId } from '../../utils/lint/navigation/project-info-lint-navigation.util';
import { ProjectStepLintFocusBridge } from '../../utils/lint/bridge/project-step-lint-focus.bridge';
import { ProjectStepCodeEditorBridge } from '../../utils/editor/project-step-code-editor.bridge';
import { PROJECT_STEP_CODE_CONSOLE_HEIGHT_KEY } from '../../utils/editor/project-step-code-editor.constants';
import { scheduleSyncProjectCurrentStep } from '../../utils/project-current-step.util';

const AUTO_SAVE_DEBOUNCE_MS = 600;

@Component({
  selector: 'app-project-info-page',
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
    ProjectRulesetPickerComponent,
    ProjectGuidelinesPanelComponent,
    ProjectStepCodeToolbarComponent,
    SplitPanelComponent,
  ],
  templateUrl: './project-info.page.html',
  styleUrl: './project-info.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectInfoPage implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly projectsService = inject(ProjectsService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly fb = inject(FormBuilder);
  private readonly lintNavigation = inject(ProjectLintNavigationService);
  private readonly specSession = inject(ProjectSpecSessionService);
  private readonly workspaceStore = inject(ProjectWorkspaceStore);
  protected readonly lintBadge = inject(ProjectLintBadgeService);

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
  protected readonly lintIssueCount = this.lintBadge.issueCount;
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
  protected readonly needsSnapshot = signal<OpenApiNeedsForm | null>(null);
  protected readonly endpointsSnapshot = signal<OpenApiEndpointsDoc | null>(null);
  protected readonly studioExtensions = signal<StudioExtensionSnapshots>(
    pickStudioExtensionSnapshots(createEmptyProjectSpecSnapshots()),
  );
  protected readonly codeConsoleStorageKey = PROJECT_STEP_CODE_CONSOLE_HEIGHT_KEY.info;

  private readonly formPanelRef = viewChild<ElementRef<HTMLElement>>('formPanel');
  private readonly yamlEditorRef = viewChild(OpenApiYamlEditorComponent);
  /** Bumped on form edits so `previewSpec` recomputes (forms are not signals). */
  private readonly formRevision = signal(0);
  protected codeEditor!: ProjectStepCodeEditorBridge;
  protected lintFocus!: ProjectStepLintFocusBridge;

  protected readonly previewSpec = computed(() => {
    this.formRevision();
    const onCodeTab = this.activeTab() === 'code';
    const codeYaml = onCodeTab ? (this.codeEditor?.codeEditorYaml() ?? '') : '';
    const formDoc = buildOpenApiDocument(
      this.readInfoForm(),
      this.specVersion(),
      this.specExtras(),
      this.needsSnapshot(),
      null,
      { preview: true },
    );
    const resolved = resolveSwaggerDoc(this.specSession, this.projectId, {
      preferCodeYaml: codeYaml,
      codeEditorOpen: onCodeTab,
      buildFromForm: () => formDoc,
    });
    if (onCodeTab) {
      return resolved;
    }
    const cached = this.specSession.get(this.projectId);
    if (cached?.exportLocked && isBlankOpenApiYaml(cached.exportYaml)) {
      return createEmptyOpenApiPreviewDocument();
    }
    const lockedInfo =
      resolved.info && typeof resolved.info === 'object' && !Array.isArray(resolved.info)
        ? (resolved.info as Record<string, unknown>)
        : {};
    const formInfo =
      formDoc.info && typeof formDoc.info === 'object' && !Array.isArray(formDoc.info)
        ? (formDoc.info as Record<string, unknown>)
        : {};
    return {
      ...resolved,
      info: mergeInfoPreserveUnknown(lockedInfo, formInfo),
      servers: formDoc.servers ?? resolved.servers,
    };
  });

  protected readonly workspaceLabel = computed(() => {
    const token = this.auth.token();
    if (!token) {
      return 'Workspace';
    }
    return readWorkspaceLabel(token);
  });

  protected readonly infoForm = this.fb.nonNullable.group({
    title: ['', Validators.required],
    version: ['1.0.0', Validators.required],
    description: [''],
    contact: this.fb.nonNullable.group({
      name: [''],
      email: [''],
    }),
    license: this.fb.nonNullable.group({
      name: [''],
      url: [''],
    }),
    servers: this.fb.nonNullable.array<FormGroup>([]),
    extensions: this.fb.nonNullable.array<FormGroup>([]),
  });

  protected projectId = '';

  private autoSaveEnabled = false;
  private lastPersistedYaml = '';
  private lintFocusTimer: ReturnType<typeof setTimeout> | null = null;

  ngOnInit(): void {
    const projectId = this.route.snapshot.paramMap.get('projectId');
    if (!projectId) {
      void this.router.navigate(['/workspace/projects']);
      return;
    }

    this.projectId = projectId;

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
      getProjectId: () => this.projectId,
      step: 'info',
      route: this.route,
      lintNavigation: this.lintNavigation,
      swaggerAsideTab: this.swaggerAsideTab,
      focusLint: (diagnostic, severity, preferredFieldId, onSuccess) =>
        this.applyInfoLintFocus(diagnostic, severity, preferredFieldId, onSuccess),
    });

    this.infoForm.valueChanges
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        tap(() => {
          this.formRevision.update((revision) => revision + 1);
          this.codeEditor.notifyFormRevision();
        }),
        debounceTime(AUTO_SAVE_DEBOUNCE_MS),
        filter(() => this.autoSaveEnabled && !this.loading()),
        tap(() => {
          applyFormExport(
            this.specSession,
            this.projectId,
            this.buildExportYaml(),
            this.buildCurrentYaml(),
          );
          this.codeEditor.notifyFormRevision();
        }),
        map(() => this.buildCurrentYaml()),
        distinctUntilChanged(),
        filter((yaml) => yaml !== this.lastPersistedYaml),
        switchMap((yaml) => this.persistSpec(yaml)),
      )
      .subscribe();

    this.loadProject(projectId);
  }

  protected get servers(): FormArray<FormGroup> {
    return this.infoForm.controls.servers;
  }

  protected get extensions(): FormArray<FormGroup> {
    return this.infoForm.controls.extensions;
  }

  protected serverGroups(): FormGroup[] {
    return this.servers.controls;
  }

  protected extensionGroups(): FormGroup[] {
    return this.extensions.controls;
  }

  protected addServer(url = '', description = ''): void {
    this.servers.push(
      this.fb.nonNullable.group({
        url: [url],
        description: [description],
      }),
    );
  }

  protected removeServer(index: number): void {
    this.servers.removeAt(index);
  }

  protected addExtensionRow(key = '', value = ''): void {
    this.extensions.push(
      this.fb.nonNullable.group({
        key: [key],
        value: [value],
      }),
    );
  }

  protected removeExtensionRow(index: number): void {
    this.extensions.removeAt(index);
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

    return `project-info__control--lint-${highlight.severity}`;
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
    anchor.download = 'openapi-spec.yaml';
    anchor.click();
    URL.revokeObjectURL(url);
  }

  private loadProject(projectId: string): void {
    const warm = tryReadWarmProjectWorkspace(projectId, this.specSession, this.workspaceStore);
    // Warm tab-switch: never block navigation with the full-page overlay.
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
        try {
          this.project.set(project);
          scheduleSyncProjectCurrentStep(
            this.destroyRef,
            this.projectsService,
            project,
            'info',
            (synced) => {
            this.project.set(synced);
            this.workspaceStore.patchProject(synced);
          },
          );

          this.loadIsLarge.set(isLargeOpenApiImport(content));
          this.specVersion.set(loaded.specVersion);
          this.specExtras.set(loaded.specExtras);
          this.needsSnapshot.set(loaded.needs);
          this.endpointsSnapshot.set(loaded.endpoints);
          this.studioExtensions.set(pickStudioExtensionSnapshots(loaded));

          const info = parseInfoFromOpenApiYaml(content);
          this.setServers(info.servers);
          this.setExtensions(info.extensions);
          this.infoForm.patchValue(
            {
              title: resolveOpenApiInfoTitle(project.title, info.title),
              version: info.version || project.documentVersion,
              description: info.description,
              contact: info.contact,
              license: info.license,
            },
            { emitEvent: false },
          );
          this.formRevision.update((revision) => revision + 1);
          this.lastPersistedYaml = content;
          bootstrapSessionAfterPageHydrate(
            this.specSession,
            this.projectId,
            content,
            this.buildExportYaml(),
            this.buildCurrentYaml(),
          );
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
          if (this.route.snapshot.queryParamMap.get('tab') === 'code') {
            this.activeTab.set('code');
            this.codeEditor?.notifyFormRevision();
          }
          this.lintFocus.applyPendingFocusOnLanding();
        } catch {
          this.loading.set(false);
          this.toast.show('Could not load project spec.', { variant: 'danger' });
          void this.router.navigate(['/workspace/projects']);
        }
      });
  }

  private applyInfoLintFocus(
    diagnostic: ProjectLintDiagnosticResponse | undefined,
    severity: LinterSeverityFilter,
    preferredFieldId = '',
    onSuccess?: () => void,
  ): void {
    if (this.activeTab() !== 'form') {
      this.activeTab.set('form');
    }

    const fieldId = preferDiagnosticLintFieldId(
      diagnostic,
      preferredFieldId,
      resolveInfoFormFieldId,
    );
    if (!fieldId) {
      return;
    }

    this.focusInfoFormField(fieldId, severity, onSuccess);
  }

  private setServers(servers: OpenApiServerForm[]): void {
    this.servers.clear({ emitEvent: false });
    for (const server of servers) {
      this.servers.push(
        this.fb.nonNullable.group({
          url: [server.url],
          description: [server.description],
        }),
        { emitEvent: false },
      );
    }
  }

  private setExtensions(extensions: OpenApiInfoForm['extensions']): void {
    this.extensions.clear({ emitEvent: false });
    for (const row of extensions) {
      this.extensions.push(
        this.fb.nonNullable.group({
          key: [row.key],
          value: [row.value],
        }),
        { emitEvent: false },
      );
    }
  }

  private readInfoForm(): OpenApiInfoForm {
    const raw = this.infoForm.getRawValue();
    return {
      title: raw.title,
      version: raw.version,
      description: raw.description,
      contact: raw.contact,
      license: raw.license,
      servers: raw.servers.map((server) => ({
        url: server['url'],
        description: server['description'],
      })),
      extensions: raw.extensions.map((row) => ({
        key: row['key'],
        value: row['value'],
      })),
    };
  }

  private readSpecSnapshots() {
    return completeProjectSpecSnapshots({
      specVersion: this.specVersion(),
      specExtras: this.specExtras(),
      ...this.studioExtensions(),
    });
  }

  private buildExportYaml(): string {
    return buildProjectExportYaml(this.readInfoForm(), this.readSpecSnapshots());
  }

  private buildCurrentYaml(): string {
    return buildProjectPersistedYaml(this.readInfoForm(), this.readSpecSnapshots());
  }

  private applyYamlEditorText(text: string): boolean {
    const applied = applyExportYamlToSpecState(text, this.studioExtensions());
    if (!applied.ok) {
      return false;
    }

    this.specVersion.set(applied.snapshots.specVersion);
    this.specExtras.set(applied.snapshots.specExtras);
    this.setServers(applied.info.servers);
    this.setExtensions(applied.info.extensions);
    this.infoForm.patchValue(
      {
        title: applied.info.title,
        version: applied.info.version,
        description: applied.info.description,
        contact: applied.info.contact,
        license: applied.info.license,
      },
      { emitEvent: false },
    );
    const nextTitle = applied.info.title.trim();
    if (nextTitle) {
      this.project.update((current) => (current ? { ...current, title: nextTitle } : current));
    }
    this.formRevision.update((revision) => revision + 1);

    const yaml = this.buildCurrentYaml();
    applyCodeEditorYaml(this.specSession, this.projectId, text, yaml);
    if (yaml !== this.lastPersistedYaml && this.autoSaveEnabled) {
      this.lastPersistedYaml = yaml;
      this.persistSpec(yaml).subscribe();
    }
    return true;
  }

  private focusInfoFormField(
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

  private persistSpec(_yaml: string) {
    const project = this.project();
    if (!project) {
      return EMPTY;
    }

    const trimmedTitle = this.readInfoForm().title.trim();

    return persistProjectStepSpec(
      this.projectsService,
      project,
      'info',
      (server: ServerSpecState) => ({
        info: this.readInfoForm(),
        snapshots: server.snapshots,
      }),
    ).pipe(
      switchMap(({ yaml, project: updated, snapshots }) => {
        if (!trimmedTitle || trimmedTitle === updated.title) {
          return of({ yaml, project: updated, snapshots });
        }
        return this.projectsService.update(project.id, { title: trimmedTitle }).pipe(
          map((patched) => ({ yaml, project: patched, snapshots })),
        );
      }),
      tap(({ yaml, project: updated, snapshots }) => {
        const current = this.project();
        if (!current) {
          return;
        }
        this.specExtras.set(snapshots.specExtras);
        this.needsSnapshot.set(snapshots.needs);
        this.endpointsSnapshot.set(snapshots.endpoints);
        this.studioExtensions.set(pickStudioExtensionSnapshots(snapshots));
        this.project.set({
          ...updated,
          title: trimmedTitle || updated.title,
        });
        this.lastPersistedYaml = yaml;
        this.lintRefreshToken.update((token) => token + 1);
        this.lintBadge.refresh(this.projectId, this.destroyRef, true);
      }),
      catchError(() => {
        this.toast.show('Could not save API info.', { variant: 'danger' });
        return EMPTY;
      }),
    );
  }
}
