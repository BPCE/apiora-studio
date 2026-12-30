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
import { FormArray, FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { SplitPanelComponent, ToastService } from '@apiora/angular-ui';
import { catchError, EMPTY, of, tap } from 'rxjs';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService } from '../../../../core/auth/services/auth.service';
import { InfoExtensionsCatalogService } from '../../../../core/info-extensions/info-extensions-catalog.service';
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
  buildOpenApiDocument,
  buildProjectExportYaml,
  buildProjectPersistedYaml,
  completeProjectSpecSnapshots,
  createEmptyProjectSpecSnapshots,
  buildDocumentTags,
  readDocumentTagName,
  parseInfoFromOpenApiYaml,
  type OpenApiEndpointsDoc,
  type FormChange,
  type OpenApiInfoForm,
  type OpenApiNeedsForm,
  type OpenApiServerForm,
  type OpenApiSpecExtras,
} from '@apiora/studio-spec';
import {
  applyCodeEditorYaml,
  bootstrapSessionAfterPageHydrate,
  createProjectSpecPersistHost,
  pickStudioExtensionSnapshots,
  resolveEditorYaml,
  resolveSwaggerDoc,
  type ProjectSpecPersistSaved,
  type StudioExtensionSnapshots,
} from '../../utils/project-spec-persist.util';
import { type LinterSeverityFilter } from '../../utils/lint/core/project-lint-display.util';
import { focusLintField } from '../../utils/lint/core/project-lint-field-focus.util';
import { preferDiagnosticLintFieldId } from '../../utils/lint/core/project-lint-text.util';
import { resolveInfoFormFieldId } from '../../utils/lint/navigation/project-info-lint-navigation.util';
import { ProjectStepLintFocusBridge } from '../../utils/lint/bridge/project-step-lint-focus.bridge';
import { ProjectStepCodeEditorBridge } from '../../utils/editor/project-step-code-editor.bridge';
import { PROJECT_STEP_CODE_CONSOLE_HEIGHT_KEY } from '../../utils/editor/project-step-code-editor.constants';
import type { Project, ProjectLintDiagnosticResponse } from '@apiora/contracts';
import {
  optionalAbsoluteHttpUrlValidator,
  optionalExtensionKeyValidator,
  optionalExtensionValueValidator,
  optionalOpenApiServerUrlValidator,
  projectInfoFieldError,
  requiredTrimmedValidator,
} from '../../utils/project-info-form.validators';
import { scheduleSyncProjectCurrentStep } from '../../utils/project-current-step.util';
import {
  isProjectIdentityConflictError,
  PROJECT_VERSION_ALREADY_EXISTS_MESSAGE,
} from '../../utils/resolve-project-create-error.util';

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
    ProjectGuidelinesPanelComponent,
    ProjectPreviewTabsComponent,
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
  private readonly infoExtensions = inject(InfoExtensionsCatalogService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly fb = inject(FormBuilder);
  private readonly lintNavigation = inject(ProjectLintNavigationService);
  private readonly specSession = inject(ProjectSpecSessionService);
  private readonly workspaceStore = inject(ProjectWorkspaceStore);
  protected readonly lintBadge = inject(ProjectLintBadgeService);

  protected readonly internalExtensionsLoading = this.infoExtensions.isLoading;
  protected readonly internalExtensionsError = this.infoExtensions.error;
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
  protected readonly versionConflict = signal('');
  private readonly specPersist = createProjectSpecPersistHost({
    destroyRef: this.destroyRef,
    specSession: this.specSession,
    projectsService: this.projectsService,
    lintBadge: this.lintBadge,
    toast: this.toast,
    step: 'info',
    errorMessage: 'Could not save API info.',
    getProjectId: () => this.projectId,
    getProject: () => this.project(),
    isAutoSaveEnabled: () => this.autoSaveEnabled,
    isLoading: () => this.loading(),
    buildFallbackYaml: () => this.buildCurrentYaml(),
    applySaved: (saved) => this.applyPersistedSpec(saved),
    lintRefreshToken: this.lintRefreshToken,
    onError: (error) => {
      this.versionConflict.set(
        isProjectIdentityConflictError(error) ? PROJECT_VERSION_ALREADY_EXISTS_MESSAGE : '',
      );
    },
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
  protected readonly needsSnapshot = signal<OpenApiNeedsForm | null>(null);
  protected readonly endpointsSnapshot = signal<OpenApiEndpointsDoc | null>(null);
  protected readonly studioExtensions = signal<StudioExtensionSnapshots>(
    pickStudioExtensionSnapshots(createEmptyProjectSpecSnapshots()),
  );
  protected readonly codeConsoleStorageKey = PROJECT_STEP_CODE_CONSOLE_HEIGHT_KEY.info;

  private readonly formPanelRef = viewChild<ElementRef<HTMLElement>>('formPanel');
  private readonly extensionsTableScrollRef =
    viewChild<ElementRef<HTMLElement>>('extensionsTableScroll');
  private readonly yamlEditorRef = viewChild(OpenApiYamlEditorComponent);
  /** Bumped on form edits so `previewSpec` recomputes (forms are not signals). */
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
          this.readInfoForm(),
          this.specVersion(),
          this.specExtrasWithDocumentTag(),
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

  protected readonly infoForm = this.fb.nonNullable.group({
    title: ['', requiredTrimmedValidator],
    version: ['1.0.0', requiredTrimmedValidator],
    tag: [''],
    description: [''],
    contact: this.fb.nonNullable.group({
      name: [''],
      email: ['', Validators.email],
    }),
    license: this.fb.nonNullable.group({
      name: [''],
      url: ['', optionalAbsoluteHttpUrlValidator],
    }),
    servers: this.fb.nonNullable.array<FormGroup>([]),
    extensions: this.fb.nonNullable.array<FormGroup>([]),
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
    this.infoExtensions.ensureLoaded();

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
      step: 'info',
      route: this.route,
      lintNavigation: this.lintNavigation,
      swaggerAsideTab: this.swaggerAsideTab,
      focusLint: (diagnostic, severity, preferredFieldId, onSuccess) =>
        this.applyInfoLintFocus(diagnostic, severity, preferredFieldId, onSuccess),
    });

    this.specPersist.bindAutosave(
      this.infoForm.valueChanges.pipe(
        tap(() => {
          if (this.versionConflict()) {
            this.versionConflict.set('');
          }

          this.formRevision.update((revision) => revision + 1);
          this.syncSessionFromForm();
          this.codeEditor.notifyFormRevision();
        }),
      ),
    );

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
    this.servers.push(this.createServerGroup(url, description));
  }

  protected removeServer(index: number): void {
    this.servers.removeAt(index);
  }

  protected addExtensionRow(key = '', value = '', kind: 'internal' | 'custom' = 'custom'): void {
    this.extensions.push(this.createExtensionGroup(key, value, kind));
    this.scrollLastExtensionRowIntoView();
  }

  private scrollLastExtensionRowIntoView(): void {
    const index = this.extensions.length - 1;

    if (index < 0) {
      return;
    }

    queueMicrotask(() => {
      requestAnimationFrame(() => {
        const scroller = this.extensionsTableScrollRef()?.nativeElement;
        scroller?.scrollTo({ top: scroller.scrollHeight, behavior: 'smooth' });
        const field = document.getElementById(`info-extension-row-${index}-key`);

        if (field instanceof HTMLElement) {
          field.focus();
        }
      });
    });
  }

  protected isInternalExtensionRow(extension: FormGroup): boolean {
    return extension.get('kind')?.value === 'internal';
  }

  protected internalExtensionOptions() {
    return this.infoExtensions.extensions();
  }

  protected onInternalExtensionKeyChange(index: number): void {
    const group = this.extensions.at(index);
    const key = String(group?.get('key')?.value ?? '').trim();
    const item = this.infoExtensions.extensions().find((entry) => entry.key === key);

    if (!group || !item) {
      return;
    }

    group.patchValue({ value: item.value });
    this.markControlTouched(group.get('value'));
  }

  protected toggleInternalExtensionInput(): void {
    this.addExtensionRow('', '', 'internal');
  }

  protected toggleCustomExtensionInput(): void {
    this.addExtensionRow('', '', 'custom');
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

  protected titleError(): string {
    this.formRevision();
    return projectInfoFieldError(this.infoForm.controls.title, {
      required: 'Missing required "info.title".',
    });
  }

  protected titleInvalid(): boolean {
    return Boolean(this.titleError());
  }

  protected onTitleBlur(): void {
    this.markControlTouched(this.infoForm.controls.title);
  }

  protected versionRequiredError(): string {
    this.formRevision();
    return projectInfoFieldError(this.infoForm.controls.version, {
      required: 'Missing required "info.version".',
    });
  }

  protected versionFieldError(): string {
    return this.versionConflict() || this.versionRequiredError();
  }

  protected versionInvalid(): boolean {
    return Boolean(this.versionFieldError());
  }

  protected onVersionBlur(): void {
    this.markControlTouched(this.infoForm.controls.version);
  }

  protected contactEmailError(): string {
    this.formRevision();
    return projectInfoFieldError(this.infoForm.controls.contact.controls.email, {
      email: 'Enter a valid email address.',
    });
  }

  protected contactEmailInvalid(): boolean {
    return Boolean(this.contactEmailError());
  }

  protected onContactEmailBlur(): void {
    this.markControlTouched(this.infoForm.controls.contact.controls.email);
  }

  protected serverUrlError(index: number): string {
    this.formRevision();
    return projectInfoFieldError(this.servers.at(index)?.get('url'), {
      url: 'Enter a valid URL (https://… or /relative-path).',
    });
  }

  protected serverUrlInvalid(index: number): boolean {
    return Boolean(this.serverUrlError(index));
  }

  protected onServerUrlBlur(index: number): void {
    this.markControlTouched(this.servers.at(index)?.get('url'));
  }

  protected licenseUrlError(): string {
    this.formRevision();
    return projectInfoFieldError(this.infoForm.controls.license.controls.url, {
      url: 'Enter a valid license URL (https://…).',
    });
  }

  protected licenseUrlInvalid(): boolean {
    return Boolean(this.licenseUrlError());
  }

  protected onLicenseUrlBlur(): void {
    this.markControlTouched(this.infoForm.controls.license.controls.url);
  }

  protected extensionKeyError(index: number): string {
    this.formRevision();
    return projectInfoFieldError(this.extensions.at(index)?.get('key'), {
      extensionKey: 'Key must start with x- (e.g. x-vendor-tag).',
      extensionKeyRequired: 'Enter an extension key.',
    });
  }

  protected extensionKeyInvalid(index: number): boolean {
    return Boolean(this.extensionKeyError(index));
  }

  protected extensionValueError(index: number): string {
    this.formRevision();
    return projectInfoFieldError(this.extensions.at(index)?.get('value'), {
      extensionValueRequired: 'Enter a value for this extension.',
      extensionJson: 'Enter valid JSON or plain text.',
    });
  }

  protected extensionValueInvalid(index: number): boolean {
    return Boolean(this.extensionValueError(index));
  }

  protected onExtensionKeyBlur(index: number): void {
    const group = this.extensions.at(index);
    this.markControlTouched(group?.get('key'));

    if (String(group?.get('key')?.value ?? '').trim()) {
      this.markControlTouched(group?.get('value'));
    }
  }

  protected onExtensionValueBlur(index: number): void {
    const group = this.extensions.at(index);
    this.markControlTouched(group?.get('value'));

    if (String(group?.get('value')?.value ?? '').trim()) {
      this.markControlTouched(group?.get('key'));
    }
  }

  private markControlTouched(control: { markAsTouched(): void } | null | undefined): void {
    control?.markAsTouched();
    this.formRevision.update((revision) => revision + 1);
  }

  private revealRequiredInfoErrors(): void {
    for (const control of [this.infoForm.controls.title, this.infoForm.controls.version]) {
      if (String(control.value ?? '').trim()) {
        continue;
      }

      control.markAsDirty();
      control.markAsTouched();
    }
  }

  private createServerGroup(url = '', description = ''): FormGroup {
    return this.fb.nonNullable.group({
      url: [url, optionalOpenApiServerUrlValidator],
      description: [description],
    });
  }

  private createExtensionGroup(
    key = '',
    value = '',
    kind: 'internal' | 'custom' = 'custom',
  ): FormGroup {
    const group = this.fb.nonNullable.group({
      kind: [kind],
      key: [key, optionalExtensionKeyValidator],
      value: [value, optionalExtensionValueValidator],
    });

    group.get('key')?.valueChanges.subscribe(() => {
      group.get('value')?.updateValueAndValidity({ emitEvent: false });
    });
    group.get('value')?.valueChanges.subscribe(() => {
      group.get('key')?.updateValueAndValidity({ emitEvent: false });
    });

    return group;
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
            title: info.title,
            version: info.version,
            tag: readDocumentTagName(
              loaded.specExtras.tags,
              (loaded.endpoints?.endpoints ?? []).map((endpoint) => endpoint.tag),
              loaded.specExtras.documentTag,
            ),
            description: info.description,
            contact: info.contact,
            license: info.license,
          },
          { emitEvent: false },
        );
        this.previousInfo = this.readInfoForm();
        this.previousTag = this.infoForm.controls.tag.value.trim();
        this.revealRequiredInfoErrors();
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
      this.servers.push(this.createServerGroup(server.url, server.description), {
        emitEvent: false,
      });
    }
  }

  private setExtensions(extensions: OpenApiInfoForm['extensions']): void {
    this.extensions.clear({ emitEvent: false });

    for (const row of extensions) {
      this.extensions.push(this.createExtensionGroup(row.key, row.value), {
        emitEvent: false,
      });
    }
  }

  private previousInfo?: OpenApiInfoForm;
  private previousTag = '';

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

  private specExtrasWithDocumentTag(): OpenApiSpecExtras {
    const extras = this.specExtras();
    const documentTag = this.infoForm.controls.tag.value.trim();
    return {
      ...extras,
      documentTag: documentTag || undefined,
      tags: buildDocumentTags(documentTag, this.endpointsSnapshot()?.endpoints ?? [], extras.tags),
    };
  }

  private readSpecSnapshots() {
    return completeProjectSpecSnapshots({
      specVersion: this.specVersion(),
      specExtras: this.specExtrasWithDocumentTag(),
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
        tag: readDocumentTagName(
          applied.snapshots.specExtras.tags,
          (this.endpointsSnapshot()?.endpoints ?? []).map((endpoint) => endpoint.tag),
          applied.snapshots.specExtras.documentTag,
        ),
        description: applied.info.description,
        contact: applied.info.contact,
        license: applied.info.license,
      },
      { emitEvent: false },
    );
    this.previousInfo = this.readInfoForm();
    this.previousTag = this.infoForm.controls.tag.value.trim();
    this.revealRequiredInfoErrors();
    this.project.update((current) =>
      current
        ? {
            ...current,
            title: applied.info.title.trim(),
            documentVersion: applied.info.version.trim(),
          }
        : current,
    );
    this.formRevision.update((revision) => revision + 1);

    applyCodeEditorYaml(this.specSession, this.projectId, text);

    if (this.autoSaveEnabled) {
      this.specPersist.enqueue();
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

  private syncSessionFromForm(): void {
    if (!this.autoSaveEnabled || this.loading()) {
      return;
    }

    const next = this.readInfoForm();
    const tag = this.infoForm.controls.tag.value.trim();
    const previous = this.previousInfo;
    if (!previous) return;
    const project = (info: OpenApiInfoForm) => buildOpenApiDocument(info, this.specVersion());
    const changes: FormChange[] = [{ path: [], before: project(previous), after: project(next) }];
    if (tag !== this.previousTag) {
      const current = this.specSession.get(this.projectId)?.doc?.['tags'];
      const tags = Array.isArray(current) ? current : (this.specExtras().tags ?? []);
      const previousTag = tags.find((item) => item?.name === this.previousTag);
      const updated = tags.filter((item) => item !== previousTag);
      if (tag && !updated.some((item) => item?.name === tag))
        updated.unshift({ ...previousTag, name: tag });
      changes.push({ path: ['tags'], before: tags, after: updated.length ? updated : undefined });
    }
    if (applyFormChanges(this.specSession, this.projectId, changes)) {
      this.previousInfo = next;
      this.previousTag = tag;
    } else {
      this.infoForm.patchValue({ ...previous, tag: this.previousTag }, { emitEvent: false });
      this.setServers(previous.servers);
      this.setExtensions(previous.extensions);
      this.toast.show('Cannot safely change this YAML field. Use Code Editor to edit the source.', {
        variant: 'warning',
      });
    }
  }

  private applyPersistedSpec(saved: ProjectSpecPersistSaved): void {
    this.versionConflict.set('');
    this.specExtras.set(saved.snapshots.specExtras);
    this.needsSnapshot.set(saved.snapshots.needs);
    this.endpointsSnapshot.set(saved.snapshots.endpoints);
    this.studioExtensions.set(pickStudioExtensionSnapshots(saved.snapshots));
    this.project.set({
      ...saved.project,
      title: this.readInfoForm().title.trim(),
      documentVersion: this.readInfoForm().version.trim(),
    });
  }
}
