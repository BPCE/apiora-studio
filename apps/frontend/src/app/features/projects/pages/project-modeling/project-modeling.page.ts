import { NgClass } from '@angular/common';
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
  untracked,
  viewChild,
} from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import {
  ButtonComponent,
  ModalBodyComponent,
  ModalComponent,
  ModalFooterComponent,
  ModalHeaderComponent,
  SplitPanelComponent,
  ToastService,
} from '@apiora/angular-ui';
import type { Project } from '@apiora/contracts';
import {
  buildOpenApiDocument,
  buildProjectExportYaml,
  buildProjectPersistedYaml,
  completeProjectSpecSnapshots,
  createEmptyModelingEndpointSchemasDoc,
  createEmptyModelingParametersDoc,
  createEmptyOpenApiInfoForm,
  createEmptySecurityForm,
  httpBaseDisplayLabel,
  listModelingExplorerRoutes,
  methodBadgeClass,
  type ModelingField,
  type ModelingParameter,
  type OpenApiEndpointsDoc,
  type OpenApiInfoForm,
  type OpenApiNeedsForm,
  type OpenApiSecurityForm,
  type OpenApiSpecExtras,
  type EndpointOpenApiBuildContext,
  type ModelingEndpointSchemasDoc,
  type ModelingParametersDoc,
  type ModelingModel,
} from '@apiora/studio-spec';
import type { ModelingEditContext, OpenApiDocument } from '@apiora/studio-spec';

import { AuthService } from '../../../../core/auth/services/auth.service';
import { readWorkspaceLabel } from '../../../../core/auth/utils/jwt-workspace';
import { downloadModelingContract } from './project-modeling-export.util';
import { WorkspaceShellComponent } from '../../../workspace/layout/workspace-shell.component';
import { BusyProgressOverlayComponent } from '../../components/busy-progress-overlay/busy-progress-overlay.component';
import { HorizontalUriScrollComponent } from '../../components/horizontal-uri-scroll/horizontal-uri-scroll.component';
import {
  ModelingExplorerComponent,
  type ModelingExplorerFolderKey,
} from '../../components/modeling-explorer/modeling-explorer.component';
import { ModelingFieldDetailModalComponent } from '../../components/modeling-field-detail-modal/modeling-field-detail-modal.component';
import { ModelingFieldDetailModalService } from '../../components/modeling-field-detail-modal/modeling-field-detail-modal.service';
import { ModelingFieldsTreeComponent } from '../../components/modeling-fields-tree/modeling-fields-tree.component';
import type { ModelingFieldsReorder } from '../../components/modeling-fields-tree/modeling-fields-tree.reorder';
import { ModelingParameterEditorComponent } from '../../components/modeling-parameter-editor/modeling-parameter-editor.component';
import type { ModelingReorder } from '../../components/modeling-reorder/modeling-reorder.directive';
import { ModelingSchemaRefPickerComponent } from '../../components/modeling-schema-ref-picker/modeling-schema-ref-picker.component';
import { ModelingSchemaRefPickerService } from '../../components/modeling-schema-ref-picker/modeling-schema-ref-picker.service';
import { ModelingTypeMenuComponent } from '../../components/modeling-type-menu/modeling-type-menu.component';
import { ModelingTypeMenuService } from '../../components/modeling-type-menu/modeling-type-menu.service';
import { OpenApiYamlEditorComponent } from '../../components/openapi-yaml-editor/openapi-yaml-editor.component';
import { ProjectPreviewTabsComponent } from '../../components/project-preview-tabs/project-preview-tabs.component';
import { ProjectGuidelinesPanelComponent } from '../../components/project-guidelines-panel/project-guidelines-panel.component';
import { ProjectLinterPanelComponent } from '../../components/project-linter-panel/project-linter-panel.component';
import { ProjectStepCodeToolbarComponent } from '../../components/project-step-code-toolbar/project-step-code-toolbar.component';
import { ProjectStepNavComponent } from '../../components/project-step-nav/project-step-nav.component';
import { SwaggerPreviewComponent } from '../../components/swagger-preview/swagger-preview.component';
import {
  PROJECT_LOAD_LARGE_PROGRESS_MESSAGES,
  PROJECT_LOAD_PROGRESS_MESSAGES,
} from '../../config/busy-progress.messages';
import { ProjectLintBadgeService } from '../../services/project-lint-badge.service';
import { ProjectLintNavigationService } from '../../services/project-lint-navigation.service';
import { ProjectSpecSessionService } from '../../services/project-spec-session.service';
import { ProjectWorkspaceStore } from '../../services/project-workspace.store';
import { ProjectsService } from '../../services/projects.service';
import { ProjectStepCodeEditorBridge } from '../../utils/editor/project-step-code-editor.bridge';
import { PROJECT_STEP_CODE_CONSOLE_HEIGHT_KEY } from '../../utils/editor/project-step-code-editor.constants';
import { initHorizontalSplitResizer } from '../../utils/horizontal-split-resizer';
import { ProjectStepLintFocusBridge } from '../../utils/lint/bridge/project-step-lint-focus.bridge';
import type { LinterSeverityFilter } from '../../utils/lint/core/project-lint-display.util';
import type { ModelingYamlPath } from '../../utils/modeling-yaml-order';
import {
  createProjectSpecPersistHost,
  resolveEditorYaml,
  resolveSwaggerDoc,
  type ProjectSpecPersistSaved,
  type StudioExtensionSnapshots,
  pickStudioExtensionSnapshots,
} from '../../utils/project-spec-persist.util';
import {
  addModelingModel,
  addModelingParameter,
  closeDeleteModelingModelModal,
  confirmDeleteModelingModel,
  openEndpointReferencedModel,
  openEndpointSchemaRefPicker,
  openEndpointSchemaTypeMenu,
  openModelingModelTypeMenu,
  openModelingRootDetails,
  removeModelingParameter,
  requestDeleteModelingModel,
  setEndpointSchemaSourceMode,
  setModelingModelShared,
  type ModelingActionsHost,
  updateEndpointSchemaExemple,
  updateEndpointSchemaFields,
  updateEndpointSchemaRef,
  updateModelingModelDescription,
  updateModelingModelExemple,
  updateModelingModelName,
  updateModelingParameter,
  updateSelectedModelingModelFields,
} from './project-modeling-actions.util';
import {
  DEFAULT_SCHEMA_TREE_EXPANDED,
  isSchemaTreeExpandedForEditorKind,
  resolveDetailModalSync,
  schemaTreeContextForEditorKind,
  type ModelingEditorKind,
} from './project-modeling-detail-modal.util';
import {
  endpointSchemaTypeClass,
  endpointSchemaTypeLabel,
  modelTypeClass,
  normalizedEndpointPath,
} from './project-modeling-display.util';
import {
  closePlaceholderFolder,
  openPlaceholderFolder,
  selectModelingModel,
  selectModelingParameter,
  selectModelingRequestBodyRoute,
  selectModelingResponseRoute,
  setSchemaTreeExpandedForContext,
  toggleExplorerFolder,
  type ModelingExplorerHost,
} from './project-modeling-explorer.util';
import {
  reorderModelingEndpointFields,
  modelingOrderProjection,
  reorderModelingRoute,
  reorderModelingComponent,
  reorderModelingModels,
  reorderModelingFields,
  reorderModelingParameters,
  type ModelingOrderHost,
} from './project-modeling-order.util';
import { buildModelingSpecExtras } from './project-modeling-persist.util';
import {
  applyModelingLintFocus,
  applyModelingYamlEditorText,
  applyPersistedModelingSpec,
  loadModelingProject,
  bindModelingProjectChanges,
  syncModelingSessionFromForm,
  type ModelingSessionHost,
} from './project-modeling-session.util';
import { createModelingWorkspaceView } from './project-modeling-view.util';
import {
  DEFAULT_FOLDER_OPEN,
  EXPLORER_SPLIT_CSS_VAR,
  EXPLORER_SPLIT_STORAGE_KEY,
  REQUEST_BODY_METHODS,
} from './project-modeling.constants';

@Component({
  selector: 'app-project-modeling-page',
  standalone: true,
  imports: [
    NgClass,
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
    ModelingExplorerComponent,
    ModelingFieldsTreeComponent,
    HorizontalUriScrollComponent,
    ModelingTypeMenuComponent,
    ModelingSchemaRefPickerComponent,
    ModelingFieldDetailModalComponent,
    ModelingParameterEditorComponent,
    ModalComponent,
    ModalHeaderComponent,
    ModalBodyComponent,
    ModalFooterComponent,
    ButtonComponent,
    FormsModule,
    RouterLink,
  ],
  templateUrl: './project-modeling.page.html',
  styleUrl: './project-modeling.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectModelingPage implements OnInit {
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
  private readonly typeMenu = inject(ModelingTypeMenuService);
  private readonly schemaRefPicker = inject(ModelingSchemaRefPickerService);
  private readonly detailModal = inject(ModelingFieldDetailModalService);

  protected readonly loading = signal(true);
  protected readonly loadIsLarge = signal(false);
  protected readonly modelingSafetyMessage = signal<string | null>(null);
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
    step: 'modeling',
    coalesce: { quietMs: 600, maxWaitMs: 2500 },
    errorMessage: 'Could not save API modeling.',
    getProjectId: () => this.projectId,
    getProject: () => this.project(),
    isAutoSaveEnabled: () => this.autoSaveEnabled,
    isLoading: () => this.loading(),
    buildFallbackYaml: () =>
      this.specSession.get(this.projectId)?.persistedYaml ?? this.buildCurrentYaml(),
    applySaved: (saved) => this.applyPersistedSpec(saved),
    lintRefreshToken: this.lintRefreshToken,
  });
  readonly canDeactivate = (): Promise<boolean> => this.specPersist.canLeave();
  protected readonly lintHighlight = signal<{
    fieldId: string;
    severity: LinterSeverityFilter;
  } | null>(null);
  protected readonly middleTab = signal<'schema' | 'example'>('schema');
  protected readonly schemaTreeExpandedByContext = signal({ ...DEFAULT_SCHEMA_TREE_EXPANDED });
  protected readonly schemaTreeExpanded = computed(() =>
    isSchemaTreeExpandedForEditorKind(this.editorKind(), this.schemaTreeExpandedByContext()),
  );

  protected readonly explorerFolderOpen = signal({ ...DEFAULT_FOLDER_OPEN });
  protected readonly activeExplorerSection = signal<string | null>(null);
  protected readonly modelExplorerSearchQuery = signal('');
  protected readonly requestBodyExplorerSearchQuery = signal('');
  protected readonly responseExplorerSearchQuery = signal('');
  protected readonly parameterExplorerSearchQuery = signal('');
  protected readonly models = signal<ModelingModel[]>([]);
  protected readonly selectedModelId = signal<string | null>(null);
  protected readonly selectedFieldId = signal<string | null>(null);
  protected readonly deleteModelModalOpen = signal(false);
  protected readonly deleteModelTargetId = signal<string | null>(null);
  protected readonly passthroughSchemas = signal<Record<string, unknown>>({});
  protected readonly modelingRequestBodies = signal<ModelingEndpointSchemasDoc>(
    createEmptyModelingEndpointSchemasDoc(),
  );
  protected readonly modelingResponses = signal<ModelingEndpointSchemasDoc>(
    createEmptyModelingEndpointSchemasDoc(),
  );
  protected readonly modelingParameters = signal<ModelingParametersDoc>(
    createEmptyModelingParametersDoc(),
  );
  protected readonly selectedRequestBodyKey = signal<string | null>(null);
  protected readonly selectedResponseKey = signal<string | null>(null);
  protected readonly selectedParameterId = signal<string | null>(null);
  protected readonly editorKind = signal<ModelingEditorKind>('model');
  protected readonly studioExtensions = signal<StudioExtensionSnapshots>(
    pickStudioExtensionSnapshots({
      specVersion: '3.0.3',
      specExtras: { paths: {}, components: { schemas: {} } },
      needs: null,
      endpoints: null,
      modelingRequestBodies: createEmptyModelingEndpointSchemasDoc(),
      modelingResponses: createEmptyModelingEndpointSchemasDoc(),
      modelingParameters: createEmptyModelingParametersDoc(),
    }),
  );

  protected readonly journeyRoutes = computed(() =>
    listModelingExplorerRoutes(null, this.pathsSnapshot()),
  );
  protected readonly reusableComponentNames = computed(() => {
    this.formRevision();
    const doc = this.specSession.get(this.projectId)?.doc;
    if (!doc) return {};
    const components = doc['swagger'] ? doc : (doc['components'] ?? {});
    return Object.fromEntries(
      ['requestBodies', 'responses', 'parameters', 'examples'].map((key) => {
        const value = components[key];
        return [key, value && typeof value === 'object' ? Object.keys(value) : []];
      }),
    );
  });

  protected readonly anyExplorerFolderOpen = computed(() =>
    Object.values(this.explorerFolderOpen()).some(Boolean),
  );
  protected readonly hasWriteRoutes = computed(() =>
    this.journeyRoutes().some((route) => REQUEST_BODY_METHODS.has(route.method.toUpperCase())),
  );

  protected readonly project = signal<Project | null>(null);
  protected readonly specVersion = signal('3.0.3');
  protected readonly pathsSnapshot = signal<Record<string, unknown>>({});
  protected readonly tagsSnapshot = signal<{ name: string; description?: string }[] | undefined>(
    undefined,
  );
  protected readonly documentTagSnapshot = signal<string | undefined>(undefined);
  protected readonly componentsSnapshot = signal<Record<string, unknown>>({ schemas: {} });
  protected readonly infoSnapshot = signal<OpenApiInfoForm>(createEmptyOpenApiInfoForm());
  protected readonly needsSnapshot = signal<OpenApiNeedsForm | null>(null);
  protected readonly endpointsSnapshot = signal<OpenApiEndpointsDoc | null>(null);
  protected readonly securitySnapshot = signal<OpenApiSecurityForm>(createEmptySecurityForm());
  protected readonly codeConsoleStorageKey = PROJECT_STEP_CODE_CONSOLE_HEIGHT_KEY.modeling;

  private readonly formPanelRef = viewChild<ElementRef<HTMLElement>>('formPanel');
  private readonly studioLayoutRef = viewChild<ElementRef<HTMLElement>>('studioLayout');
  private readonly explorerSplitterRef = viewChild<ElementRef<HTMLElement>>('explorerSplitter');
  private readonly modelExplorer = viewChild(ModelingExplorerComponent);
  private readonly yamlEditorRef = viewChild(OpenApiYamlEditorComponent);
  private readonly saveRevision = signal(0);
  private readonly formRevision = signal(0);
  protected codeEditor!: ProjectStepCodeEditorBridge;
  protected lintFocus!: ProjectStepLintFocusBridge;

  protected readonly workspaceView = createModelingWorkspaceView({
    models: this.models,
    selectedModelId: this.selectedModelId,
    deleteModelTargetId: this.deleteModelTargetId,
    explorerFolderOpen: this.explorerFolderOpen,
    anyExplorerFolderOpen: this.anyExplorerFolderOpen,
    editorKind: this.editorKind,
    activeExplorerSection: this.activeExplorerSection,
    selectedRequestBodyKey: this.selectedRequestBodyKey,
    selectedResponseKey: this.selectedResponseKey,
    selectedParameterId: this.selectedParameterId,
    hasWriteRoutes: this.hasWriteRoutes,
    journeyRoutes: this.journeyRoutes,
    modelingRequestBodies: this.modelingRequestBodies,
    modelingResponses: this.modelingResponses,
    modelingParameters: this.modelingParameters,
  });
  protected readonly selectedModel = this.workspaceView.selectedModel;
  protected readonly modelToDelete = this.workspaceView.modelToDelete;
  protected readonly showModelWorkspace = this.workspaceView.showModelWorkspace;
  protected readonly showEndpointSchemaWorkspace = this.workspaceView.showEndpointSchemaWorkspace;
  protected readonly showParameterWorkspace = this.workspaceView.showParameterWorkspace;
  protected readonly selectedEndpointSchema = this.workspaceView.selectedEndpointSchema;
  protected readonly selectedRouteLabel = this.workspaceView.selectedRouteLabel;
  protected readonly selectedParameter = this.workspaceView.selectedParameter;
  protected readonly parameterDisplayName = this.workspaceView.parameterDisplayName;
  protected readonly endpointSchemaResolvedModel = this.workspaceView.endpointSchemaResolvedModel;
  protected readonly endpointSchemaDisplayFields = this.workspaceView.endpointSchemaDisplayFields;
  protected readonly endpointSchemaDisplayModelType =
    this.workspaceView.endpointSchemaDisplayModelType;
  protected readonly endpointFieldCountLabel = this.workspaceView.endpointFieldCountLabel;
  protected readonly placeholderCopy = this.workspaceView.placeholderCopy;
  protected readonly placeholderIcon = this.workspaceView.placeholderIcon;
  protected readonly showPlaceholderGoToPaths = this.workspaceView.showPlaceholderGoToPaths;
  protected readonly placeholderFolderAction = this.workspaceView.placeholderFolderAction;

  protected readonly modelingBuildContext = computed(
    (): EndpointOpenApiBuildContext => ({
      requestBodySchemas: this.modelingRequestBodies(),
      responseSchemas: this.modelingResponses(),
    }),
  );
  protected readonly httpBaseLabel = computed(() => httpBaseDisplayLabel(this.infoSnapshot()));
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
          this.endpointsSnapshot(),
          { preview: true },
        ),
    });
  });
  protected readonly workspaceLabel = computed(() => {
    const token = this.auth.token();
    return token ? readWorkspaceLabel(token) : 'Workspace';
  });
  protected projectId = '';
  private autoSaveEnabled = false;
  /** After hydrate, ignore form->session until the user edits (avoids dump on open). */
  private allowFormSessionExport = false;
  private lintFocusTimer: ReturnType<typeof setTimeout> | null = null;
  private explorerResizerTeardown: (() => void) | null = null;
  private actionsHost!: ModelingActionsHost;
  private sessionHost!: ModelingSessionHost;

  private get modelingHost(): ModelingExplorerHost {
    return this as unknown as ModelingExplorerHost;
  }

  private getProjectId = (): string => this.projectId;
  private getDeepLinkQuery = () => ({
    focus: this.route.snapshot.queryParamMap.get('focus'),
    endpoint: this.route.snapshot.queryParamMap.get('endpoint'),
    ref: this.route.snapshot.queryParamMap.get('ref'),
  });
  private getAutoSaveEnabled = (): boolean => this.autoSaveEnabled;
  private setAutoSaveEnabled = (value: boolean): void => {
    this.autoSaveEnabled = value;
  };
  private setAllowFormSessionExport = (value: boolean): void => {
    this.allowFormSessionExport = value;
  };
  private getAllowFormSessionExport = (): boolean => this.allowFormSessionExport;
  private markHydrated = (): void => this.specPersist.markHydrated();
  private enqueuePersist = (): void => this.specPersist.enqueue();
  private getLintFocus = (): ProjectStepLintFocusBridge => this.lintFocus;
  private getLintFocusTimer = (): ReturnType<typeof setTimeout> | null => this.lintFocusTimer;
  private setLintFocusTimer = (timer: ReturnType<typeof setTimeout> | null): void => {
    this.lintFocusTimer = timer;
  };

  constructor() {
    this.actionsHost = this as unknown as ModelingActionsHost;
    this.sessionHost = this as unknown as ModelingSessionHost;

    effect(() => {
      this.schemaRefPicker.setProjectSchemas(this.models(), this.passthroughSchemas());
    });
    effect(() => {
      this.models();
      this.modelingParameters();
      this.modelingRequestBodies();
      this.modelingResponses();
      this.editorKind();
      this.selectedRequestBodyKey();
      this.selectedResponseKey();
      untracked(() => this.syncDetailModalFromState());
    });
    effect(() => {
      if (this.loading()) {
        this.teardownExplorerResizer();
        return;
      }
      queueMicrotask(() => this.mountExplorerResizer());
    });
    this.destroyRef.onDestroy(() => this.teardownExplorerResizer());
    this.destroyRef.onDestroy(() => this.specSession.releaseModelingDocument(this.projectId));
    this.specPersist.bindAutosave(toObservable(this.saveRevision), {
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
      step: 'modeling',
      route: this.route,
      lintNavigation: this.lintNavigation,
      swaggerAsideTab: this.swaggerAsideTab,
      focusLint: (diagnostic, severity, _preferredFieldId, onSuccess) =>
        applyModelingLintFocus(this.sessionHost, diagnostic, severity, onSuccess),
    });
    loadModelingProject(this.sessionHost, projectId);
    bindModelingProjectChanges(this.sessionHost, this.route, (id) => {
      this.projectId = id;
    });
  }

  protected reorderModels(move: ModelingReorder): void {
    reorderModelingModels(this as unknown as ModelingOrderHost, move);
  }
  protected reorderFields(move: ModelingFieldsReorder): void {
    reorderModelingFields(this as unknown as ModelingOrderHost, move);
  }
  protected reorderEndpointFields(event: ModelingFieldsReorder): void {
    const kind = this.editorKind();
    const key = kind === 'requestBody' ? this.selectedRequestBodyKey() : this.selectedResponseKey();
    const schema = this.selectedEndpointSchema();
    const fields = reorderModelingEndpointFields(
      this as unknown as ModelingOrderHost,
      schema,
      kind,
      key,
      event,
    );
    if (!fields || !schema || !key) return;
    const state = kind === 'requestBody' ? this.modelingRequestBodies : this.modelingResponses;
    state.update((doc) => ({ ...doc, schemas: { ...doc.schemas, [key]: { ...schema, fields } } }));
    this.selectedFieldId.set(null);
  }
  protected reorderParameters(move: ModelingReorder): void {
    reorderModelingParameters(this as unknown as ModelingOrderHost, move);
  }
  protected reorderComponent(event: { category: string; move: ModelingReorder }): void {
    reorderModelingComponent(this as unknown as ModelingOrderHost, event);
  }
  protected reorderRoute(move: ModelingReorder): void {
    reorderModelingRoute(this as unknown as ModelingOrderHost, move);
  }
  private orderCommitted(doc: OpenApiDocument, path: ModelingYamlPath): void {
    this.allowFormSessionExport = false;
    const projection = modelingOrderProjection(
      doc,
      path,
      this.pathsSnapshot(),
      this.componentsSnapshot(),
    );
    this.pathsSnapshot.set(projection.paths);
    this.componentsSnapshot.set(projection.components);
    this.formRevision.update((revision) => revision + 1);
    this.codeEditor?.notifyFormRevision();
    this.specPersist.enqueue();
  }
  private orderRejected(): void {
    this.toast.show('Cannot reorder this collection. Check the document and YAML anchor order.', {
      variant: 'danger',
    });
  }

  protected pathsStepLink(): string {
    return `/workspace/projects/${this.projectId}/paths`;
  }
  protected openPlaceholderFolder(key: ModelingExplorerFolderKey): void {
    openPlaceholderFolder(this.actionsHost, key);
  }
  protected closePlaceholderFolder(key: ModelingExplorerFolderKey): void {
    closePlaceholderFolder(this.actionsHost, key);
  }
  protected toggleExplorerFolder(key: ModelingExplorerFolderKey): void {
    toggleExplorerFolder(this.actionsHost, key);
  }
  protected selectModel(id: string): void {
    selectModelingModel(this.actionsHost, id);
  }
  protected selectRequestBodyRoute(key: string): void {
    selectModelingRequestBodyRoute(this.actionsHost, key);
  }
  protected selectResponseRoute(key: string): void {
    selectModelingResponseRoute(this.actionsHost, key);
  }
  protected selectParameter(id: string): void {
    selectModelingParameter(this.actionsHost, id);
  }
  protected addParameter(): void {
    addModelingParameter(this.actionsHost);
  }
  protected removeParameter(id: string): void {
    removeModelingParameter(this.actionsHost, id);
  }
  protected updateParameter(id: string, patch: Partial<ModelingParameter>): void {
    updateModelingParameter(this.actionsHost, id, patch);
  }
  protected setEndpointSchemaSourceMode(mode: 'inline' | 'ref'): void {
    setEndpointSchemaSourceMode(this.actionsHost, mode);
  }
  protected updateEndpointSchemaFields(fields: ModelingField[], persist = true): void {
    updateEndpointSchemaFields(this.actionsHost, fields, persist);
  }
  protected updateEndpointSchemaExemple(exemple: string): void {
    updateEndpointSchemaExemple(this.actionsHost, exemple);
  }
  protected openEndpointSchemaRefPicker(): void {
    openEndpointSchemaRefPicker(this.actionsHost);
  }
  protected endpointSchemaTypeLabel(): string {
    return endpointSchemaTypeLabel(
      this.selectedEndpointSchema(),
      this.endpointSchemaResolvedModel()?.name,
    );
  }
  protected endpointSchemaTypeClass(): string {
    return endpointSchemaTypeClass(this.selectedEndpointSchema());
  }
  protected endpointMethodClass(method: string): string {
    return methodBadgeClass(method);
  }
  protected normalizedEndpointPath(path: string): string {
    return normalizedEndpointPath(path);
  }
  protected toggleSchemaTreeExpanded(): void {
    const context = schemaTreeContextForEditorKind(this.editorKind());
    if (!context) {
      return;
    }
    setSchemaTreeExpandedForContext(
      this.schemaTreeExpandedByContext,
      context,
      !this.schemaTreeExpandedByContext()[context],
    );
  }
  protected openEndpointReferencedModel(): void {
    openEndpointReferencedModel(this.actionsHost);
  }
  protected openEndpointSchemaTypeMenu(event: MouseEvent): void {
    openEndpointSchemaTypeMenu(this.actionsHost, event);
  }
  protected updateEndpointSchemaRef(schemaRef: string): void {
    updateEndpointSchemaRef(this.actionsHost, schemaRef);
  }
  protected addModel(): void {
    const model = addModelingModel(this.actionsHost, this as unknown as ModelingOrderHost);
    if (model) this.modelExplorer()?.renameModel(model);
  }
  protected removeModel(id: string): void {
    requestDeleteModelingModel(this.actionsHost, id);
  }
  protected closeDeleteModelModal(): void {
    closeDeleteModelingModelModal(this.actionsHost);
  }
  protected confirmDeleteModel(): void {
    confirmDeleteModelingModel(this.actionsHost);
  }
  protected updateModelName(id: string, name: string): void {
    updateModelingModelName(this.actionsHost, id, name);
  }
  protected setModelShared(shared: boolean): void {
    setModelingModelShared(this.actionsHost, shared);
  }
  protected openRootSchemaDetails(): void {
    openModelingRootDetails(this.actionsHost, this.detailModal);
  }
  protected openModelTypeMenu(event: MouseEvent): void {
    openModelingModelTypeMenu(this.actionsHost, event);
  }
  protected modelTypeClass(): string {
    return modelTypeClass(this.selectedModel()?.type ?? 'object');
  }
  protected updateModelExemple(exemple: string): void {
    updateModelingModelExemple(this.actionsHost, exemple);
  }
  protected modelDescription(): string {
    const value = this.selectedModel()?.schemaExtras?.['description'];
    return typeof value === 'string' ? value : '';
  }
  protected updateModelDescription(description: string): void {
    updateModelingModelDescription(this.actionsHost, description);
  }
  protected updateSelectedModelFields(fields: ModelingField[], persist = true): void {
    updateSelectedModelingModelFields(this.actionsHost, fields, persist);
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
  protected openSharedAssets(): void {
    this.toast.show('Shared assets library is coming soon.', { variant: 'info' });
  }
  protected onActiveRulesetChange(activeRulesetId: string | null): void {
    this.project.update((current) => (current ? { ...current, activeRulesetId } : current));
    this.lintRefreshToken.update((token) => token + 1);
    this.lintBadge.refresh(this.projectId, this.destroyRef, true);
  }
  protected exportSpec(): void {
    const yaml = resolveEditorYaml(this.specSession, this.projectId, this.buildExportYaml());
    downloadModelingContract(yaml, this.specPersist.flush);
  }

  private mountExplorerResizer(): void {
    if (this.explorerResizerTeardown) return;
    const layout = this.studioLayoutRef()?.nativeElement;
    const splitter = this.explorerSplitterRef()?.nativeElement;
    if (!layout || !splitter) {
      return;
    }
    this.explorerResizerTeardown = initHorizontalSplitResizer({
      layout,
      splitter,
      cssVariableName: EXPLORER_SPLIT_CSS_VAR,
      storageKey: EXPLORER_SPLIT_STORAGE_KEY,
      minLeftWidth: 200,
      minRightWidth: 280,
      desktopBreakpoint: 640,
    });
  }

  private teardownExplorerResizer(): void {
    this.explorerResizerTeardown?.();
    this.explorerResizerTeardown = null;
  }

  private closeDetailModal(): void {
    if (this.detailModal.state().open) {
      this.detailModal.close();
    }
  }

  private syncDetailModalFromState(): void {
    const result = resolveDetailModalSync(
      this.detailModal.state(),
      this.models(),
      this.editorKind(),
      this.selectedEndpointSchema(),
      this.modelingParameters().parameters,
      this.selectedParameterId(),
    );
    if (result.action === 'close') {
      this.detailModal.close();
      return;
    }
    if (result.action === 'syncField') {
      this.detailModal.syncField(result.field);
      return;
    }
    if (result.action === 'syncParameter') {
      this.detailModal.syncParameter(result.parameter);
    }
  }

  private bumpSave(context?: ModelingEditContext): void {
    if (this.loading()) return;
    this.allowFormSessionExport = true;
    if (!syncModelingSessionFromForm(this.sessionHost, context)) return;
    this.formRevision.update((revision) => revision + 1);
    this.saveRevision.update((revision) => revision + 1);
    this.codeEditor?.notifyFormRevision();
  }

  private buildSpecExtras(): OpenApiSpecExtras {
    return buildModelingSpecExtras({
      base: {
        paths: this.pathsSnapshot(),
        components: this.componentsSnapshot(),
        tags: this.tagsSnapshot(),
        documentTag: this.documentTagSnapshot(),
      },
      models: this.models(),
      passthroughSchemas: this.passthroughSchemas(),
      security: this.securitySnapshot(),
      endpoints: this.endpointsSnapshot(),
      modelingBuildContext: this.modelingBuildContext(),
    });
  }

  private readSpecSnapshots() {
    return completeProjectSpecSnapshots({
      specVersion: this.specVersion(),
      specExtras: this.buildSpecExtras(),
      needs: this.needsSnapshot(),
      endpoints: this.endpointsSnapshot(),
      modelingRequestBodies: this.modelingRequestBodies(),
      modelingResponses: this.modelingResponses(),
      modelingParameters: this.modelingParameters(),
    });
  }

  private buildExportYaml(): string {
    return buildProjectExportYaml(this.infoSnapshot(), this.readSpecSnapshots());
  }

  private buildCurrentYaml(): string {
    return buildProjectPersistedYaml(this.infoSnapshot(), this.readSpecSnapshots());
  }

  private applyYamlEditorText(text: string): boolean {
    return applyModelingYamlEditorText(this.sessionHost, text);
  }
  private applyPersistedSpec(saved: ProjectSpecPersistSaved): void {
    applyPersistedModelingSpec(this.sessionHost, saved);
  }
}
