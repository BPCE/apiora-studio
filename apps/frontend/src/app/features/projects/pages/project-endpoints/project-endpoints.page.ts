import { applyFormChanges } from '../../utils/project-spec-session.form';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { SplitPanelComponent, ToastService } from '@apiora/angular-ui';
import { catchError, EMPTY, of } from 'rxjs';

import type { Project, ProjectLintDiagnosticResponse } from '@apiora/contracts';
import { AuthService } from '../../../../core/auth/services/auth.service';
import { readWorkspaceLabel } from '../../../../core/auth/utils/jwt-workspace';
import { contractExportFilename } from '../../../../core/utils/contract-export-filename';
import { ConfirmDialogComponent } from '../../../../shared/confirm-dialog/confirm-dialog.component';
import { WorkspaceShellComponent } from '../../../workspace/layout/workspace-shell.component';
import {
  EndpointDetailComponent,
  type EndpointDetailTab,
} from '../../components/endpoint-detail/endpoint-detail.component';
import { EndpointsListComponent } from '../../components/endpoints-list/endpoints-list.component';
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
import {
  type ApiEndpointForm,
  buildPathsFromEndpoints,
  createEmptyEndpoint,
  createEmptyEndpointsDoc,
  documentTagsFromEndpoints,
  type EndpointOpenApiBuildContext,
  httpBaseDisplayLabel,
  mergeEndpointErrorSchemas,
  normalizeEndpointPath,
  type FormChange,
  serializeEndpointsForExtension,
  type OpenApiEndpointsDoc,
  parseEndpointsFromOpenApiYaml,
  reconcileEndpointsWithPathRows,
  syncEndpointPathParamsFromTemplate,
} from '@apiora/studio-spec';
import {
  buildOpenApiDocument,
  createEmptyOpenApiComponents,
  createEmptyOpenApiInfoForm,
  type OpenApiInfoForm,
  type OpenApiSpecExtras,
} from '@apiora/studio-spec';
import { type OpenApiNeedsForm } from '@apiora/studio-spec';
import { parsePathsFromOpenApiPathsObject, parsePathsFromOpenApiYaml } from '@apiora/studio-spec';
import {
  buildGlobalSecurityArray,
  buildSecuritySchemesComponent,
  createEmptySecurityForm,
  type OpenApiSecurityForm,
  parseSecurityFromOpenApiYaml,
} from '@apiora/studio-spec';
import { resolveEndpointsLintFocusTarget } from '../../utils/lint/navigation/project-endpoints-lint-navigation.util';
import type { LinterSeverityFilter } from '../../utils/lint/core/project-lint-display.util';
import { focusLintField } from '../../utils/lint/core/project-lint-field-focus.util';
import { parsePathsLintPointer } from '../../utils/lint/core/project-lint-pointer.util';
import { ProjectStepLintFocusBridge } from '../../utils/lint/bridge/project-step-lint-focus.bridge';
import { ProjectStepCodeEditorBridge } from '../../utils/editor/project-step-code-editor.bridge';
import { PROJECT_STEP_CODE_CONSOLE_HEIGHT_KEY } from '../../utils/editor/project-step-code-editor.constants';
import { scheduleSyncProjectCurrentStep } from '../../utils/project-current-step.util';
import { initHorizontalSplitResizer } from '../../utils/horizontal-split-resizer';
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

const LIST_SPLIT_STORAGE_KEY = 'Apiora-endpoints-list-width-v1';
const LIST_SPLIT_CSS_VAR = '--endpoints-list-width';

@Component({
  selector: 'app-project-endpoints-page',
  standalone: true,
  imports: [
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
    EndpointsListComponent,
    EndpointDetailComponent,
    ConfirmDialogComponent,
  ],
  templateUrl: './project-endpoints.page.html',
  styleUrl: './project-endpoints.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectEndpointsPage implements OnInit {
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
    step: 'endpoints',
    errorMessage: 'Could not save API endpoints.',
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
  protected readonly endpointDetailTab = signal<EndpointDetailTab>('infos');
  protected readonly listSearchQuery = signal('');

  protected readonly endpointsDoc = signal<OpenApiEndpointsDoc>(createEmptyEndpointsDoc());
  protected readonly studioExtensions = signal<StudioExtensionSnapshots>(
    pickStudioExtensionSnapshots(createEmptyProjectSpecSnapshots()),
  );
  protected readonly selectedEndpointId = signal<string | null>(null);
  protected readonly deleteEndpointModalOpen = signal(false);
  protected readonly endpointPendingDelete = signal<{
    id: string;
    label: string;
  } | null>(null);

  protected readonly project = signal<Project | null>(null);
  protected readonly specVersion = signal('3.0.3');
  protected readonly specExtras = signal<OpenApiSpecExtras>({
    paths: {},
    components: createEmptyOpenApiComponents(),
  });
  protected readonly infoSnapshot = signal<OpenApiInfoForm>(createEmptyOpenApiInfoForm());
  protected readonly needsSnapshot = signal<OpenApiNeedsForm | null>(null);
  protected readonly securitySnapshot = signal<OpenApiSecurityForm>(createEmptySecurityForm());
  protected readonly codeConsoleStorageKey = PROJECT_STEP_CODE_CONSOLE_HEIGHT_KEY.endpoints;

  private readonly formPanelRef = viewChild<ElementRef<HTMLElement>>('formPanel');
  private readonly studioLayoutRef = viewChild<ElementRef<HTMLElement>>('studioLayout');
  private readonly listSplitterRef = viewChild<ElementRef<HTMLElement>>('listSplitter');
  private readonly yamlEditorRef = viewChild(OpenApiYamlEditorComponent);
  private readonly formRevision = signal(0);
  protected codeEditor!: ProjectStepCodeEditorBridge;
  protected lintFocus!: ProjectStepLintFocusBridge;
  private listResizerTeardown: (() => void) | null = null;

  protected readonly selectedEndpoint = computed(() => {
    const id = this.selectedEndpointId();
    return this.endpointsDoc().endpoints.find((ep) => ep.id === id) ?? null;
  });

  protected readonly filteredEndpoints = computed(() => {
    const q = this.listSearchQuery().trim().toLowerCase();
    const list = this.endpointsDoc().endpoints;
    if (!q) {
      return list;
    }
    const base = httpBaseDisplayLabel(this.infoSnapshot());
    return list.filter((ep) => {
      const hay =
        `${ep.method} ${ep.path} ${base} ${ep.action} ${ep.description} ${ep.tag}`.toLowerCase();
      return hay.includes(q);
    });
  });

  protected readonly httpBaseLabel = computed(() => httpBaseDisplayLabel(this.infoSnapshot()));

  protected readonly modelingBuildContext = computed(
    (): EndpointOpenApiBuildContext => ({
      requestBodySchemas: this.studioExtensions().modelingRequestBodies,
      responseSchemas: this.studioExtensions().modelingResponses,
    }),
  );

  protected readonly modelingParametersList = computed(
    () => this.studioExtensions().modelingParameters?.parameters ?? [],
  );

  protected readonly availableErrorModels = computed(() => {
    const schemas = this.specExtras().components?.['schemas'];
    if (!schemas || typeof schemas !== 'object' || Array.isArray(schemas)) {
      return [] as Array<{ name: string; ref: string }>;
    }
    return Object.keys(schemas)
      .map((name) => name.trim())
      .filter(Boolean)
      .sort((left, right) => left.localeCompare(right, undefined, { sensitivity: 'base' }))
      .map((name) => ({ name, ref: `#/components/schemas/${name}` }));
  });

  protected readonly availableEndpointTags = computed(() => {
    const names = new Set<string>();
    for (const endpoint of this.endpointsDoc().endpoints) {
      const tag = endpoint.tag.trim();
      if (tag) {
        names.add(tag);
      }
    }
    for (const tag of this.specExtras().tags ?? []) {
      const name = tag.name.trim();
      if (name) {
        names.add(name);
      }
    }
    const documentTag = this.specExtras().documentTag?.trim();
    if (documentTag) {
      names.add(documentTag);
    }
    return [...names].sort((a, b) => a.localeCompare(b));
  });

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
          this.endpointsDoc(),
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
  /** After hydrate, ignore form->session until the user edits (avoids dump on open). */
  private allowFormSessionExport = false;
  private lintFocusTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    effect(() => {
      if (this.loading() || this.activeTab() !== 'form' || !this.hasEndpoints()) {
        this.teardownListResizer();
        return;
      }
      queueMicrotask(() => this.mountListResizer());
    });

    this.destroyRef.onDestroy(() => {
      this.teardownListResizer();
    });

    this.specPersist.bindAutosave(toObservable(this.formRevision), {
      canAutosave: () => this.autoSaveEnabled && !this.loading() && this.allowFormSessionExport,
    });
  }

  private mountListResizer(): void {
    if (this.listResizerTeardown) {
      return;
    }

    const layout = this.studioLayoutRef()?.nativeElement;
    const splitter = this.listSplitterRef()?.nativeElement;
    if (!layout || !splitter) {
      return;
    }

    this.listResizerTeardown = initHorizontalSplitResizer({
      layout,
      splitter,
      cssVariableName: LIST_SPLIT_CSS_VAR,
      storageKey: LIST_SPLIT_STORAGE_KEY,
      minLeftWidth: 200,
      minRightWidth: 280,
      desktopBreakpoint: 640,
    });
  }

  private teardownListResizer(): void {
    this.listResizerTeardown?.();
    this.listResizerTeardown = null;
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
      step: 'endpoints',
      route: this.route,
      lintNavigation: this.lintNavigation,
      swaggerAsideTab: this.swaggerAsideTab,
      focusLint: (diagnostic, severity, _preferredFieldId, onSuccess) =>
        this.applyEndpointsLintFocus(diagnostic, severity, onSuccess),
    });

    this.loadProject(projectId);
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

  protected onSearchChange(query: string): void {
    this.listSearchQuery.set(query);
  }

  protected addEndpoint(): void {
    const endpoint = createEmptyEndpoint('');
    this.patchEndpointsDoc((doc) => ({
      ...doc,
      endpoints: [...doc.endpoints, endpoint],
    }));
    this.selectedEndpointId.set(endpoint.id);
    this.endpointDetailTab.set('infos');
  }

  protected selectEndpoint(id: string): void {
    this.selectedEndpointId.set(id);
    this.endpointDetailTab.set('infos');
  }

  protected removeEndpoint(id: string): void {
    const ep = this.endpointsDoc().endpoints.find((e) => e.id === id);
    const label = ep ? `${ep.method} ${this.httpBaseLabel()}${ep.path}` : 'this endpoint';
    this.endpointPendingDelete.set({ id, label });
    this.deleteEndpointModalOpen.set(true);
  }

  protected closeDeleteEndpointModal(): void {
    this.deleteEndpointModalOpen.set(false);
    this.endpointPendingDelete.set(null);
  }

  protected confirmRemoveEndpoint(): void {
    const pending = this.endpointPendingDelete();
    if (!pending) {
      return;
    }
    const { id } = pending;
    this.closeDeleteEndpointModal();

    this.patchEndpointsDoc((doc) => ({
      ...doc,
      endpoints: doc.endpoints.filter((e) => e.id !== id),
    }));

    if (this.selectedEndpointId() === id) {
      const remaining = this.endpointsDoc().endpoints;
      this.selectedEndpointId.set(remaining[0]?.id ?? null);
    }
  }

  protected hasEndpoints(): boolean {
    return this.endpointsDoc().endpoints.length > 0;
  }

  protected onEndpointChange(endpoint: ApiEndpointForm): void {
    const next = {
      ...endpoint,
      path: normalizeEndpointPath(endpoint.path),
      params: { ...endpoint.params },
    };
    syncEndpointPathParamsFromTemplate(next);
    this.patchEndpointsDoc((doc) => ({
      ...doc,
      endpoints: doc.endpoints.map((ep) => (ep.id === next.id ? next : ep)),
    }));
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

  private resolveEndpointsDoc(content: string, pathsObject?: unknown): OpenApiEndpointsDoc {
    const parsed = parseEndpointsFromOpenApiYaml(content);
    const rows =
      pathsObject !== undefined
        ? parsePathsFromOpenApiPathsObject(pathsObject)
        : parsePathsFromOpenApiYaml(content);
    return {
      apioraEndpointsVersion: parsed.apioraEndpointsVersion,
      endpoints: reconcileEndpointsWithPathRows(parsed.endpoints, rows),
    };
  }

  private patchEndpointsDoc(updater: (doc: OpenApiEndpointsDoc) => OpenApiEndpointsDoc): void {
    if (!this.loading()) {
      this.allowFormSessionExport = true;
    }
    const previous = this.endpointsDoc();
    this.endpointsDoc.update(updater);
    this.formRevision.update((n) => n + 1);
    this.syncSessionFromForm(previous);
    this.codeEditor?.notifyFormRevision();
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
        'endpoints',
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
      this.securitySnapshot.set(parseSecurityFromOpenApiYaml(content));

      const endpointsDoc = this.resolveEndpointsDoc(content, loaded.specExtras.paths);
      this.endpointsDoc.set(endpointsDoc);
      this.studioExtensions.set(pickStudioExtensionSnapshots(loaded));
      this.selectedEndpointId.set(endpointsDoc.endpoints[0]?.id ?? null);

      this.formRevision.update((revision) => revision + 1);
      this.allowFormSessionExport = false;
      bootstrapSessionAfterPageHydrate(this.specSession, this.projectId, content);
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
      this.applyEndpointsDeepLinkFromQuery();
      this.lintFocus.applyPendingFocusOnLanding();
    });
  }

  private applyEndpointsDeepLinkFromQuery(): void {
    const endpointId = this.route.snapshot.queryParamMap.get('endpointId');
    const tab = this.route.snapshot.queryParamMap.get('tab');
    if (endpointId) {
      const exists = this.endpointsDoc().endpoints.some((entry) => entry.id === endpointId);
      if (exists) {
        this.selectedEndpointId.set(endpointId);
      }
    }
    if (tab === 'infos' || tab === 'params' || tab === 'io' || tab === 'errors') {
      this.endpointDetailTab.set(tab);
    }
  }

  private applyEndpointsLintFocus(
    diagnostic: ProjectLintDiagnosticResponse | undefined,
    severity: LinterSeverityFilter,
    onSuccess?: () => void,
  ): void {
    if (!diagnostic) {
      return;
    }

    if (this.activeTab() !== 'form') {
      this.activeTab.set('form');
    }

    const target = this.resolveEndpointsLintFocusTarget(diagnostic);
    if (!target) {
      return;
    }

    this.prepareEndpointsLintFocus(target);
    this.focusEndpointField(target.fieldId, severity, onSuccess);
  }

  private resolveEndpointsLintFocusTarget(diagnostic?: ProjectLintDiagnosticResponse) {
    if (!diagnostic) {
      return null;
    }

    this.ensureEndpointForDiagnostic(diagnostic);
    return resolveEndpointsLintFocusTarget(diagnostic, this.endpointsDoc().endpoints);
  }

  private ensureEndpointForDiagnostic(diagnostic: ProjectLintDiagnosticResponse): void {
    const pointer = parsePathsLintPointer(diagnostic.path);
    if (!pointer || pointer.kind !== 'operation') {
      if (!this.hasEndpoints()) {
        this.addEndpoint();
      }
      return;
    }

    const existing = this.endpointsDoc().endpoints.find(
      (endpoint) =>
        normalizeEndpointPath(endpoint.path) === normalizeEndpointPath(pointer.openApiPath) &&
        endpoint.method === pointer.method,
    );
    if (existing) {
      return;
    }

    const endpoint = createEmptyEndpoint('');
    endpoint.path = pointer.openApiPath;
    endpoint.method = pointer.method as ApiEndpointForm['method'];
    this.patchEndpointsDoc((doc) => ({
      ...doc,
      endpoints: [...doc.endpoints, endpoint],
    }));
    this.selectedEndpointId.set(endpoint.id);
    this.endpointDetailTab.set('infos');
  }

  private prepareEndpointsLintFocus(
    target: NonNullable<ReturnType<typeof resolveEndpointsLintFocusTarget>>,
  ): void {
    this.selectedEndpointId.set(target.endpointId);
    this.endpointDetailTab.set(target.detailTab);
  }

  private focusEndpointField(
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

  private buildSpecExtrasFromServer(
    base: OpenApiSpecExtras,
    doc = this.endpointsDoc(),
  ): OpenApiSpecExtras {
    const security = this.securitySnapshot();
    const schemes = buildSecuritySchemesComponent(security.schemes);
    let components = { ...base.components };

    if (Object.keys(schemes).length > 0) {
      components['securitySchemes'] = schemes;
    } else {
      delete components['securitySchemes'];
    }

    components = mergeEndpointErrorSchemas(components, doc.endpoints);

    const globalSecurity = buildGlobalSecurityArray(security.globalRequirements);

    return {
      paths: buildPathsFromEndpoints(doc.endpoints, security, this.modelingBuildContext()),
      components,
      tags: documentTagsFromEndpoints(doc.endpoints, base.tags, base.documentTag ?? ''),
      documentTag: base.documentTag,
      security: globalSecurity.length > 0 ? globalSecurity : undefined,
    };
  }

  private buildSpecExtras(): OpenApiSpecExtras {
    return this.buildSpecExtrasFromServer(this.specExtras());
  }

  private readSpecSnapshots() {
    return completeProjectSpecSnapshots({
      specVersion: this.specVersion(),
      specExtras: this.buildSpecExtras(),
      ...this.studioExtensions(),
      endpoints: this.endpointsDoc(),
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
      endpoints: this.endpointsDoc(),
    });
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
    // Paste locks the contract; keep form->session gated until a real endpoints edit.
    this.allowFormSessionExport = false;
    this.formRevision.update((revision) => revision + 1);

    applyCodeEditorYaml(this.specSession, this.projectId, text);
    if (this.autoSaveEnabled) {
      this.specPersist.enqueue();
    }
    return true;
  }

  private syncSessionFromForm(previous: OpenApiEndpointsDoc): void {
    if (!this.autoSaveEnabled || this.loading() || !this.allowFormSessionExport) {
      return;
    }
    const next = this.endpointsDoc();
    const changes: FormChange[] = [];
    const modified = next.endpoints.filter((ep, i) => ep !== previous.endpoints[i]);
    const endpoint = modified[0];
    const prior = previous.endpoints.find((ep) => ep.id === endpoint?.id);
    const descriptionOnly =
      endpoint &&
      prior &&
      modified.length === 1 &&
      previous.endpoints.length === next.endpoints.length &&
      JSON.stringify({ ...prior, description: endpoint.description }) === JSON.stringify(endpoint);
    if (descriptionOnly) {
      changes.push({
        path: ['paths', endpoint.path, endpoint.method.toLowerCase(), 'description'],
        before: prior.description,
        after: endpoint.description,
      });
    } else {
      const project = (doc: OpenApiEndpointsDoc) =>
        buildOpenApiDocument(
          this.infoSnapshot(),
          this.specVersion(),
          this.buildSpecExtrasFromServer(this.specExtras(), doc),
        );
      const before = project(previous),
        after = project(next);
      for (const key of ['paths', 'components', 'definitions'])
        changes.push({ path: [key], before: before[key], after: after[key] });
    }
    // Keep reader-derived operations out of the private payload, including on add/delete.
    const byId = new Map(next.endpoints.map((row) => [row.id, row]));
    const changedBefore = previous.endpoints.filter((row) => byId.get(row.id) !== row);
    const previousById = new Map(previous.endpoints.map((row) => [row.id, row]));
    const changedAfter = next.endpoints.filter((row) => previousById.get(row.id) !== row);
    changes.push({
      path: ['x-apiora-endpoints'],
      before: serializeEndpointsForExtension({ ...previous, endpoints: changedBefore }),
      after: serializeEndpointsForExtension({ ...next, endpoints: changedAfter }),
      existingOnly: !!descriptionOnly || !changedAfter.length,
    });
    if (!applyFormChanges(this.specSession, this.projectId, changes)) {
      this.endpointsDoc.set(previous);
      this.toast.show('Cannot safely change this YAML field. Use Code Editor to edit the source.', {
        variant: 'warning',
      });
    }
  }

  private applyPersistedSpec(saved: ProjectSpecPersistSaved): void {
    this.infoSnapshot.set(saved.info);
    this.needsSnapshot.set(saved.snapshots.needs);
    if (saved.snapshots.endpoints) {
      this.endpointsDoc.set(saved.snapshots.endpoints);
    }
    this.studioExtensions.set(pickStudioExtensionSnapshots(saved.snapshots));
    this.specExtras.set({
      paths: saved.snapshots.specExtras.paths,
      components: saved.snapshots.specExtras.components,
      tags: saved.snapshots.specExtras.tags,
      documentTag: saved.snapshots.specExtras.documentTag,
    });
    this.project.set({
      ...saved.project,
      currentStep: 'endpoints',
    });
  }
}
