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
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { SplitPanelComponent, ToastService } from '@apiora/angular-ui';
import { catchError, EMPTY, of } from 'rxjs';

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
import { SecuritySchemeSettingsComponent } from '../../components/security-scheme-settings/security-scheme-settings.component';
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
import { methodBadgeClass, type OpenApiEndpointsDoc } from '@apiora/studio-spec';
import {
  buildOpenApiDocument,
  createEmptyOpenApiComponents,
  createEmptyOpenApiInfoForm,
  type OpenApiInfoForm,
  type OpenApiSpecExtras,
} from '@apiora/studio-spec';
import { type OpenApiNeedsForm } from '@apiora/studio-spec';
import {
  parsePathsFromOpenApiPathsObject,
  parsePathsFromOpenApiYaml,
  type OpenApiPathRowForm,
} from '@apiora/studio-spec';
import {
  createEmptySecurityForm,
  oauthScopesByScheme,
  parseSecurityFromOpenApiYaml,
  SECURITY_SCHEME_TYPES,
  type EndpointSecurityLineForm,
  type GlobalSecurityRequirementForm,
  type OpenApiSecurityForm,
  type SecuritySchemeForm,
  type SecuritySchemeType,
} from '@apiora/studio-spec';
import type { LinterSeverityFilter } from '../../utils/lint/core/project-lint-display.util';
import { focusLintField } from '../../utils/lint/core/project-lint-field-focus.util';
import { preferDiagnosticLintFieldId } from '../../utils/lint/core/project-lint-text.util';
import { resolveSecurityFormFieldId } from '../../utils/lint/navigation/project-security-lint-navigation.util';
import { ProjectStepLintFocusBridge } from '../../utils/lint/bridge/project-step-lint-focus.bridge';
import { ProjectStepCodeEditorBridge } from '../../utils/editor/project-step-code-editor.bridge';
import { PROJECT_STEP_CODE_CONSOLE_HEIGHT_KEY } from '../../utils/editor/project-step-code-editor.constants';
import { scheduleSyncProjectCurrentStep } from '../../utils/project-current-step.util';
import {
  applyCodeEditorYaml,
  applySecurityFormEdit,
  bootstrapSessionAfterPageHydrate,
  createProjectSpecPersistHost,
  mergeInfoWithLatestProjectState,
  pickStudioExtensionSnapshots,
  resolveEditorYaml,
  resolveSwaggerDoc,
  type ProjectSpecPersistSaved,
  type StudioExtensionSnapshots,
} from '../../utils/project-spec-persist.util';
import {
  addEndpointSecurityLineAt,
  addGlobalSecurityRequirement,
  appendEmptySecurityScheme,
  buildEndpointSecurityBlocks,
  buildSecurityRouteRows,
  namedSecuritySchemes,
  removeEndpointSecurityLineAt,
  removeGlobalSecurityRequirementAt,
  removeSecuritySchemeAt,
  schemeHasOAuthScopes,
  scopesForSchemeName,
  selectedOptionValues,
  type EndpointSecurityBlock,
  updateEndpointSecurityLineAt,
  updateGlobalSecurityRequirementAt,
  updateSecuritySchemeAt,
} from './project-security-form.util';
import {
  buildSecuritySpecExtras,
  withSecuritySchemeComponents,
} from './project-security-spec.util';

@Component({
  selector: 'app-project-security-page',
  standalone: true,
  imports: [
    NgClass,
    FormsModule,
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
    SecuritySchemeSettingsComponent,
  ],
  templateUrl: './project-security.page.html',
  styleUrl: './project-security.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectSecurityPage implements OnInit {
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

  protected readonly schemeTypes = SECURITY_SCHEME_TYPES;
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
    step: 'security',
    errorMessage: 'Could not save API security.',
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

  protected readonly securityForm = signal<OpenApiSecurityForm>(createEmptySecurityForm());
  protected readonly pathRows = signal<OpenApiPathRowForm[]>([]);

  protected readonly project = signal<Project | null>(null);
  protected readonly specVersion = signal('3.0.3');
  protected readonly specExtras = signal<OpenApiSpecExtras>({
    paths: {},
    components: createEmptyOpenApiComponents(),
  });
  protected readonly infoSnapshot = signal<OpenApiInfoForm>(createEmptyOpenApiInfoForm());
  protected readonly needsSnapshot = signal<OpenApiNeedsForm | null>(null);
  protected readonly endpointsSnapshot = signal<OpenApiEndpointsDoc | null>(null);
  protected readonly studioExtensions = signal<StudioExtensionSnapshots>(
    pickStudioExtensionSnapshots(createEmptyProjectSpecSnapshots()),
  );
  protected readonly codeConsoleStorageKey = PROJECT_STEP_CODE_CONSOLE_HEIGHT_KEY.security;

  private readonly formPanelRef = viewChild<ElementRef<HTMLElement>>('formPanel');
  private readonly yamlEditorRef = viewChild(OpenApiYamlEditorComponent);
  private readonly formRevision = signal(0);
  protected codeEditor!: ProjectStepCodeEditorBridge;
  protected lintFocus!: ProjectStepLintFocusBridge;

  protected readonly schemeNameOptions = computed(() =>
    namedSecuritySchemes(this.securityForm().schemes),
  );

  protected readonly oauthScopesMap = computed(() =>
    oauthScopesByScheme(this.securityForm().schemes),
  );

  protected readonly securityRouteRows = computed(() =>
    buildSecurityRouteRows(this.pathRows(), this.endpointsSnapshot()),
  );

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

  protected projectId = '';

  private autoSaveEnabled = false;
  /** After hydrate, ignore form->session until the user edits Security (avoids dump on open). */
  private allowFormSessionExport = false;
  private lintFocusTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    this.specPersist.bindAutosave(toObservable(this.formRevision), {
      canAutosave: () => this.autoSaveEnabled && !this.loading() && this.allowFormSessionExport,
    });
  }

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
      step: 'security',
      route: this.route,
      lintNavigation: this.lintNavigation,
      swaggerAsideTab: this.swaggerAsideTab,
      focusLint: (diagnostic, severity, preferredFieldId, onSuccess) =>
        this.applySecurityLintFocus(diagnostic, severity, preferredFieldId, onSuccess),
    });

    this.loadProject(projectId);
  }

  protected schemes(): SecuritySchemeForm[] {
    return this.securityForm().schemes;
  }

  protected globalRequirements(): GlobalSecurityRequirementForm[] {
    return this.securityForm().globalRequirements;
  }

  protected endpointBlocks(): EndpointSecurityBlock[] {
    return buildEndpointSecurityBlocks(
      this.securityRouteRows(),
      this.securityForm().endpointOverrides,
    );
  }

  protected methodClass(method: string): string {
    return methodBadgeClass(method);
  }

  protected endpointBlockClass(method: string): string {
    const key = method.trim().toLowerCase();
    switch (key) {
      case 'get':
      case 'post':
      case 'put':
      case 'patch':
      case 'delete':
      case 'head':
      case 'options':
      case 'trace':
        return `project-security__endpoint-block--${key}`;
      default:
        return 'project-security__endpoint-block--default';
    }
  }

  protected scopesForScheme(schemeName: string): string[] {
    return scopesForSchemeName(this.oauthScopesMap(), schemeName);
  }

  protected hasOAuthScopes(schemeName: string): boolean {
    return schemeHasOAuthScopes(this.oauthScopesMap(), schemeName);
  }

  protected addSchemeRow(): void {
    this.patchSecurityForm(appendEmptySecurityScheme);
  }

  protected removeSchemeRow(index: number): void {
    this.patchSecurityForm((form) => removeSecuritySchemeAt(form, index));
    this.schedulePersistFromForm();
  }

  protected updateScheme(index: number, patch: Partial<SecuritySchemeForm>): void {
    this.patchSecurityForm((form) => updateSecuritySchemeAt(form, index, patch));
  }

  protected onSchemeTypeChange(index: number, type: string): void {
    this.updateScheme(index, { type: type as SecuritySchemeType });
  }

  protected addGlobalRequirementRow(): void {
    const scheme = this.schemeNameOptions()[0] ?? '';
    this.patchSecurityForm((form) => addGlobalSecurityRequirement(form, scheme));
  }

  protected removeGlobalRequirementRow(index: number): void {
    this.patchSecurityForm((form) => removeGlobalSecurityRequirementAt(form, index));
    this.schedulePersistFromForm();
  }

  protected updateGlobalRequirement(
    index: number,
    patch: Partial<GlobalSecurityRequirementForm>,
  ): void {
    this.patchSecurityForm((form) => updateGlobalSecurityRequirementAt(form, index, patch));
  }

  protected onGlobalScopesChange(index: number, event: Event): void {
    this.updateGlobalRequirement(index, { scopes: selectedOptionValues(event) });
  }

  protected addEndpointSecurityLine(blockKey: string): void {
    const scheme = this.schemeNameOptions()[0] ?? '';
    this.patchSecurityForm((form) => addEndpointSecurityLineAt(form, blockKey, scheme));
  }

  protected removeEndpointSecurityLine(blockKey: string, lineIndex: number): void {
    this.patchSecurityForm((form) => removeEndpointSecurityLineAt(form, blockKey, lineIndex));
    this.schedulePersistFromForm();
  }

  protected setEndpointAuthentication(key: string, inherit: boolean): void {
    this.patchSecurityForm((form) => {
      const endpointOverrides = { ...form.endpointOverrides };
      if (inherit) delete endpointOverrides[key];
      else endpointOverrides[key] = [];
      return { ...form, endpointOverrides };
    });
  }

  protected updateEndpointLine(
    blockKey: string,
    lineIndex: number,
    patch: Partial<EndpointSecurityLineForm>,
  ): void {
    this.patchSecurityForm((form) =>
      updateEndpointSecurityLineAt(form, blockKey, lineIndex, patch),
    );
  }

  protected onEndpointScopesChange(blockKey: string, lineIndex: number, event: Event): void {
    this.updateEndpointLine(blockKey, lineIndex, { scopes: selectedOptionValues(event) });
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

    return `project-security__control--lint-${highlight.severity}`;
  }

  protected readonly resolveLintControlClass = (fieldId: string): string =>
    this.lintControlClass(fieldId);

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
          'security',
          (synced) => {
            this.project.set(synced);
            this.workspaceStore.patchProject(synced);
          },
        );
        this.loadIsLarge.set(isLargeOpenApiImport(content));
        this.specVersion.set(loaded.specVersion);
        this.specExtras.set({
          paths: loaded.specExtras.paths,
          components: loaded.specExtras.components,
          tags: loaded.specExtras.tags,
          documentTag: loaded.specExtras.documentTag,
        });
        this.infoSnapshot.set(mergeInfoWithLatestProjectState(project, content));
        this.needsSnapshot.set(loaded.needs);
        this.endpointsSnapshot.set(loaded.endpoints);
        this.studioExtensions.set(pickStudioExtensionSnapshots(loaded));
        this.pathRows.set(parsePathsFromOpenApiPathsObject(loaded.specExtras.paths).filter((row) => row.path.trim()));
        this.securityForm.set(parseSecurityFromOpenApiYaml(content));
        this.allowFormSessionExport = false;
        this.formRevision.update((revision) => revision + 1);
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

        this.specPersist.markHydrated();
        this.autoSaveEnabled = true;
        this.loading.set(false);
        this.lintBadge.refresh(this.projectId, this.destroyRef);
        this.lintFocus.applyPendingFocusOnLanding();
      });
  }

  private applySecurityLintFocus(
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
      (value) => resolveSecurityFormFieldId(value, this.schemes()),
    );
    if (!fieldId) {
      return;
    }

    this.focusSecurityField(fieldId, severity, onSuccess);
  }

  private focusSecurityField(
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

  private patchSecurityForm(updater: (form: OpenApiSecurityForm) => OpenApiSecurityForm): void {
    if (!this.autoSaveEnabled || this.loading()) return;
    const previous = this.securityForm();
    const next = updater(previous);
    try {
      applySecurityFormEdit(this.specSession, this.projectId, previous, next);
    } catch {
      this.toast.show(
        'Cannot safely update security. Check for duplicate schemes or shared YAML nodes.',
        { variant: 'danger' },
      );
      return;
    }
    this.securityForm.set(next);
    this.allowFormSessionExport = true;
    this.syncSpecExtrasSecurityComponents();
    this.formRevision.update((revision) => revision + 1);
    this.codeEditor?.notifyFormRevision();
  }

  private syncSpecExtrasSecurityComponents(): void {
    this.specExtras.update((extras) => ({
      ...extras,
      components: withSecuritySchemeComponents(extras.components, this.securityForm().schemes),
    }));
  }

  private schedulePersistFromForm(): void {
    if (!this.autoSaveEnabled || this.loading()) {
      return;
    }

    this.specPersist.enqueue();
  }

  private buildSpecExtras(): OpenApiSpecExtras {
    return buildSecuritySpecExtras(
      this.specExtras(),
      this.securityForm(),
      this.securityRouteRows(),
    );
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
      paths: applied.snapshots.specExtras.paths,
      components: applied.snapshots.specExtras.components,
      tags: applied.snapshots.specExtras.tags,
      documentTag: applied.snapshots.specExtras.documentTag,
    });
    this.infoSnapshot.set(applied.info);
    this.securityForm.set(parseSecurityFromOpenApiYaml(text));
    this.pathRows.set(parsePathsFromOpenApiYaml(text).filter((row) => row.path.trim()));
    this.allowFormSessionExport = true;
    this.formRevision.update((revision) => revision + 1);

    const yaml = this.buildCurrentYaml();
    applyCodeEditorYaml(this.specSession, this.projectId, text, yaml);
    if (this.autoSaveEnabled) {
      this.specPersist.enqueue();
    }
    return true;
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
      currentStep: 'security',
    });
  }
}
