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
import {
  catchError,
  debounceTime,
  distinctUntilChanged,
  EMPTY,
  filter,
  map,
  of,
  tap,
} from 'rxjs';

import type { Project, ProjectLintDiagnosticResponse } from '@apiora/contracts';
import { AuthService } from '../../../../core/auth/services/auth.service';
import { readWorkspaceLabel } from '../../../../core/auth/utils/jwt-workspace';
import { WorkspaceShellComponent } from '../../../workspace/layout/workspace-shell.component';
import { OpenApiYamlEditorComponent } from '../../components/openapi-yaml-editor/openapi-yaml-editor.component';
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
import { type OpenApiEndpointsDoc, listJourneyRoutes } from '@apiora/studio-spec';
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
  applySecurityToPaths,
  buildGlobalSecurityArray,
  buildSecuritySchemesComponent,
  createEmptySecurityForm,
  createEmptySecurityScheme,
  endpointSecurityKey,
  mergePathsWithSecurity,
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
  applyFormExport,
  bindProjectSpecUnloadGuard,
  bootstrapSessionAfterPageHydrate,
  createSerialPersist,
  mergeInfoWithLatestProjectState,
  persistProjectStepSpec,
  pickStudioExtensionSnapshots,
  resolveEditorYaml,
  resolveSessionPersistYaml,
  resolveSwaggerDoc,
  type StudioExtensionSnapshots,
} from '../../utils/project-spec-persist.util';

const AUTO_SAVE_DEBOUNCE_MS = 600;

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
  private readonly persistQueue = createSerialPersist(this.destroyRef, (yaml) =>
    this.persistSpec(yaml),
  );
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
  protected readonly lintIssueCount = this.lintBadge.issueCount;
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
    this.securityForm()
      .schemes.map((scheme) => scheme.name.trim())
      .filter(Boolean),
  );

  protected readonly oauthScopesMap = computed(() =>
    oauthScopesByScheme(this.securityForm().schemes),
  );

  protected readonly securityRouteRows = computed(() => {
    const seen = new Set<string>();
    const rows: Array<{ method: string; path: string }> = [];

    for (const row of this.pathRows()) {
      const path = row.path.trim();
      if (!path) {
        continue;
      }
      const key = endpointSecurityKey(row.method, path);
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      rows.push({ method: row.method, path });
    }

    for (const route of listJourneyRoutes(this.endpointsSnapshot())) {
      const path = route.path.trim();
      if (!path) {
        continue;
      }
      const key = endpointSecurityKey(route.method, path);
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      rows.push({ method: route.method, path });
    }

    return rows;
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
  /** After hydrate, ignore form→session until the user edits Security (avoids dump on open). */
  private allowFormSessionExport = false;
  private lastPersistedYaml = '';
  private lintFocusTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    toObservable(this.formRevision)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        debounceTime(AUTO_SAVE_DEBOUNCE_MS),
        filter(() => this.autoSaveEnabled && !this.loading() && this.allowFormSessionExport),
        map(() => this.sessionPersistYaml()),
        distinctUntilChanged(),
        filter((yaml) => yaml !== this.lastPersistedYaml),
        tap((yaml) => this.persistQueue.enqueue(yaml)),
      )
      .subscribe();
  }

  ngOnInit(): void {
    const projectId = this.route.snapshot.paramMap.get('projectId');
    if (!projectId) {
      void this.router.navigate(['/workspace/projects']);
      return;
    }

    this.projectId = projectId;
    this.bindPersistUnloadGuard();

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

  protected endpointBlocks(): {
    key: string;
    method: string;
    path: string;
    lines: EndpointSecurityLineForm[];
  }[] {
    const overrides = this.securityForm().endpointOverrides;
    return this.securityRouteRows().map((row) => {
      const key = endpointSecurityKey(row.method, row.path);
      return {
        key,
        method: row.method,
        path: row.path,
        lines: overrides[key] ?? [],
      };
    });
  }

  protected scopesForScheme(schemeName: string): string[] {
    return this.oauthScopesMap()[schemeName] ?? [];
  }

  protected hasOAuthScopes(schemeName: string): boolean {
    return this.scopesForScheme(schemeName).length > 0;
  }

  protected addSchemeRow(): void {
    const scheme = createEmptySecurityScheme();
    scheme.name = this.nextSchemeName();
    this.patchSecurityForm((form) => ({
      ...form,
      schemes: [...form.schemes, scheme],
    }));
  }

  protected removeSchemeRow(index: number): void {
    const removed = this.securityForm().schemes[index]?.name.trim();
    this.patchSecurityForm((form) => {
      const schemes = form.schemes.filter((_, i) => i !== index);
      const globalRequirements = form.globalRequirements.filter((req) => req.scheme !== removed);
      const endpointOverrides = { ...form.endpointOverrides };
      for (const [key, lines] of Object.entries(endpointOverrides)) {
        endpointOverrides[key] = lines.filter((line) => line.scheme !== removed);
      }
      return { ...form, schemes, globalRequirements, endpointOverrides };
    });
    this.schedulePersistFromForm();
  }

  protected updateScheme(index: number, patch: Partial<SecuritySchemeForm>): void {
    const previous = this.securityForm().schemes[index];
    const previousName = previous?.name.trim() ?? '';

    this.patchSecurityForm((form) => {
      const schemes = form.schemes.map((scheme, i) =>
        i === index ? { ...scheme, ...patch } : scheme,
      );
      const nextName = (patch.name ?? previous?.name ?? '').trim();
      let globalRequirements = form.globalRequirements;
      let endpointOverrides = form.endpointOverrides;

      if (previousName && nextName && previousName !== nextName) {
        globalRequirements = form.globalRequirements.map((req) =>
          req.scheme === previousName ? { ...req, scheme: nextName } : req,
        );
        endpointOverrides = Object.fromEntries(
          Object.entries(form.endpointOverrides).map(([key, lines]) => [
            key,
            lines.map((line) =>
              line.scheme === previousName ? { ...line, scheme: nextName } : line,
            ),
          ]),
        );
      }

      if (patch.oauthScopes !== undefined && nextName) {
        const allowed = new Set(oauthScopesByScheme(schemes)[nextName] ?? []);
        globalRequirements = globalRequirements.map((req) =>
          req.scheme === nextName
            ? { ...req, scopes: req.scopes.filter((scope) => allowed.has(scope)) }
            : req,
        );
        endpointOverrides = Object.fromEntries(
          Object.entries(endpointOverrides).map(([key, lines]) => [
            key,
            lines.map((line) =>
              line.scheme === nextName
                ? { ...line, scopes: line.scopes.filter((scope) => allowed.has(scope)) }
                : line,
            ),
          ]),
        );
      }

      return { ...form, schemes, globalRequirements, endpointOverrides };
    });
  }

  protected onSchemeTypeChange(index: number, type: string): void {
    this.updateScheme(index, { type: type as SecuritySchemeType });
  }

  protected addGlobalRequirementRow(): void {
    const scheme = this.schemeNameOptions()[0] ?? '';
    this.patchSecurityForm((form) => ({
      ...form,
      globalRequirements: [...form.globalRequirements, { scheme, scopes: [] }],
    }));
  }

  protected removeGlobalRequirementRow(index: number): void {
    this.patchSecurityForm((form) => ({
      ...form,
      globalRequirements: form.globalRequirements.filter((_, i) => i !== index),
    }));
    this.schedulePersistFromForm();
  }

  protected updateGlobalRequirement(
    index: number,
    patch: Partial<GlobalSecurityRequirementForm>,
  ): void {
    this.patchSecurityForm((form) => ({
      ...form,
      globalRequirements: form.globalRequirements.map((req, i) => {
        if (i !== index) {
          return req;
        }
        const merged = { ...req, ...patch };
        if (patch.scheme !== undefined && patch.scheme !== req.scheme) {
          merged.scopes = [];
        }
        return merged;
      }),
    }));
  }

  protected onGlobalScopesChange(index: number, event: Event): void {
    const select = event.target as HTMLSelectElement;
    const scopes = Array.from(select.selectedOptions).map((opt) => opt.value);
    this.updateGlobalRequirement(index, { scopes });
  }

  protected addEndpointSecurityLine(blockKey: string): void {
    const scheme = this.schemeNameOptions()[0] ?? '';
    this.patchSecurityForm((form) => {
      const lines = [...(form.endpointOverrides[blockKey] ?? []), { scheme, scopes: [] }];
      return {
        ...form,
        endpointOverrides: { ...form.endpointOverrides, [blockKey]: lines },
      };
    });
  }

  protected removeEndpointSecurityLine(blockKey: string, lineIndex: number): void {
    this.patchSecurityForm((form) => {
      const lines = (form.endpointOverrides[blockKey] ?? []).filter((_, i) => i !== lineIndex);
      const endpointOverrides = { ...form.endpointOverrides, [blockKey]: lines };
      return { ...form, endpointOverrides };
    });
    this.schedulePersistFromForm();
  }

  protected updateEndpointLine(
    blockKey: string,
    lineIndex: number,
    patch: Partial<EndpointSecurityLineForm>,
  ): void {
    this.patchSecurityForm((form) => {
      const lines = (form.endpointOverrides[blockKey] ?? []).map((line, i) => {
        if (i !== lineIndex) {
          return line;
        }
        const merged = { ...line, ...patch };
        if (patch.scheme !== undefined && patch.scheme !== line.scheme) {
          merged.scopes = [];
        }
        return merged;
      });
      return {
        ...form,
        endpointOverrides: { ...form.endpointOverrides, [blockKey]: lines },
      };
    });
  }

  protected onEndpointScopesChange(blockKey: string, lineIndex: number, event: Event): void {
    const select = event.target as HTMLSelectElement;
    const scopes = Array.from(select.selectedOptions).map((opt) => opt.value);
    this.updateEndpointLine(blockKey, lineIndex, { scopes });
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

        this.lastPersistedYaml = this.sessionPersistYaml();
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
    this.allowFormSessionExport = true;
    this.securityForm.update(updater);
    this.syncSpecExtrasSecurityComponents();
    this.formRevision.update((revision) => revision + 1);
    this.syncSessionFromForm();
    this.codeEditor?.notifyFormRevision();
  }

  private syncSpecExtrasSecurityComponents(): void {
    const schemes = buildSecuritySchemesComponent(this.securityForm().schemes);
    this.specExtras.update((extras) => {
      const components = { ...extras.components };
      if (Object.keys(schemes).length > 0) {
        components['securitySchemes'] = schemes;
      } else {
        delete components['securitySchemes'];
      }
      return { ...extras, components };
    });
  }

  private schedulePersistFromForm(): void {
    if (!this.autoSaveEnabled || this.loading()) {
      return;
    }

    this.persistQueue.enqueue(this.sessionPersistYaml());
  }

  private buildSpecExtrasFromServer(base: OpenApiSpecExtras): OpenApiSpecExtras {
    const securityState = this.securityForm();
    const schemes = buildSecuritySchemesComponent(securityState.schemes);
    const components = { ...base.components };

    if (Object.keys(schemes).length > 0) {
      components['securitySchemes'] = schemes;
    } else {
      delete components['securitySchemes'];
    }

    const globalSecurity = buildGlobalSecurityArray(securityState.globalRequirements);

    // Never rebuild paths from empty-action route rows (that replaces summaries with
    // "POST /pet" and wipes locked richness). Overlay security onto existing paths.
    const paths =
      Object.keys(base.paths).length > 0
        ? applySecurityToPaths(base.paths, securityState.endpointOverrides)
        : this.securityRouteRows().length > 0
          ? mergePathsWithSecurity(
              this.securityRouteRows().map((row) => ({
                path: row.path,
                method: row.method as OpenApiPathRowForm['method'],
                action: '',
                tag: '',
              })),
              securityState.endpointOverrides,
            )
          : {};

    return {
      paths,
      components,
      tags: base.tags,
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
    });
    this.infoSnapshot.set(applied.info);
    this.securityForm.set(parseSecurityFromOpenApiYaml(text));
    this.pathRows.set(parsePathsFromOpenApiYaml(text).filter((row) => row.path.trim()));
    this.allowFormSessionExport = true;
    this.formRevision.update((revision) => revision + 1);

    const yaml = this.buildCurrentYaml();
    applyCodeEditorYaml(this.specSession, this.projectId, text, yaml);
    if (this.autoSaveEnabled) {
      this.persistQueue.enqueue(this.sessionPersistYaml());
    }
    return true;
  }

  private syncSessionFromForm(): void {
    if (!this.autoSaveEnabled || this.loading() || !this.allowFormSessionExport) {
      return;
    }
    applyFormExport(
      this.specSession,
      this.projectId,
      this.buildExportYaml(),
      this.buildCurrentYaml(),
    );
  }

  private sessionPersistYaml(): string {
    return resolveSessionPersistYaml(this.specSession, this.projectId, this.buildCurrentYaml());
  }

  private bindPersistUnloadGuard(): void {
    bindProjectSpecUnloadGuard(this.destroyRef, () => {
      if (this.persistQueue.isBusy()) {
        return true;
      }
      if (!this.autoSaveEnabled || this.loading()) {
        return false;
      }
      return this.sessionPersistYaml() !== this.lastPersistedYaml;
    });
  }

  private persistSpec(yaml: string) {
    const project = this.project();
    if (!project) {
      return EMPTY;
    }

    const content = resolveSessionPersistYaml(this.specSession, this.projectId, yaml);
    if (!content || content === this.lastPersistedYaml) {
      return EMPTY;
    }

    return persistProjectStepSpec(
      this.projectsService,
      project,
      'security',
      content,
    ).pipe(
      tap(({ yaml, project: updated, info, snapshots }) => {
        const current = this.project();
        if (!current) {
          return;
        }
        this.infoSnapshot.set(info);
        this.needsSnapshot.set(snapshots.needs);
        this.endpointsSnapshot.set(snapshots.endpoints);
        this.studioExtensions.set(pickStudioExtensionSnapshots(snapshots));
        this.specExtras.set({
          paths: snapshots.specExtras.paths,
          components: snapshots.specExtras.components,
          tags: snapshots.specExtras.tags,
        });
        this.project.set({
          ...updated,
          currentStep: 'security',
        });
        this.lastPersistedYaml = yaml;
        this.lintRefreshToken.update((token) => token + 1);
        this.lintBadge.refresh(this.projectId, this.destroyRef, true);
      }),
      catchError(() => {
        this.toast.show('Could not save API security.', { variant: 'danger' });
        return EMPTY;
      }),
    );
  }

  private nextSchemeName(): string {
    const names = new Set(this.securityForm().schemes.map((scheme) => scheme.name.trim()));
    let index = 1;
    while (names.has(`Scheme${index}`)) {
      index += 1;
    }
    return `Scheme${index}`;
  }
}
