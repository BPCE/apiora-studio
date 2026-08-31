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
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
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
import {
  ModelingExplorerComponent,
  type ModelingExplorerFolderKey,
} from '../../components/modeling-explorer/modeling-explorer.component';
import { ModelingFieldDetailModalComponent } from '../../components/modeling-field-detail-modal/modeling-field-detail-modal.component';
import { ModelingFieldDetailModalService } from '../../components/modeling-field-detail-modal/modeling-field-detail-modal.service';
import { ModelingParameterEditorComponent } from '../../components/modeling-parameter-editor/modeling-parameter-editor.component';
import { ModelingFieldsTreeComponent } from '../../components/modeling-fields-tree/modeling-fields-tree.component';
import { ModelingSchemaRefPickerComponent } from '../../components/modeling-schema-ref-picker/modeling-schema-ref-picker.component';
import { ModelingSchemaRefPickerService } from '../../components/modeling-schema-ref-picker/modeling-schema-ref-picker.service';
import { ModelingTypeMenuComponent } from '../../components/modeling-type-menu/modeling-type-menu.component';
import {
  MODELING_ENDPOINT_SCHEMA_TYPE_MENU_ITEMS,
  MODELING_MODEL_TYPE_MENU_ITEMS,
} from '../../components/modeling-type-menu/modeling-type-menu.data';
import { ModelingTypeMenuService } from '../../components/modeling-type-menu/modeling-type-menu.service';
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
  buildProjectExportYaml,
  buildProjectPersistedYaml,
  completeProjectSpecSnapshots,
  createEmptyModelingEndpointSchemaDoc,
  createEmptyModelingEndpointSchemasDoc,
  createEmptyModelingParameter,
  createEmptyModelingParametersDoc,
  endpointKeyFromParts,
  ensureModelingRequestBodySchema,
  ensureModelingResponseSchema,
  hydrateModelingEndpointSchemasFromOpenApiPaths,
  httpBaseDisplayLabel,
  listModelingExplorerRoutes,
  methodBadgeClass,
  normalizeModelingParameter,
  type ModelingEndpointSchemaDoc,
  type ModelingParameter,
} from '@apiora/studio-spec';
import {
  buildPathsFromEndpoints,
  type EndpointOpenApiBuildContext,
  mergeEndpointErrorSchemas,
  type OpenApiEndpointsDoc,
} from '@apiora/studio-spec';
import type { ModelingEndpointSchemasDoc } from '@apiora/studio-spec';
import type { ModelingParametersDoc } from '@apiora/studio-spec';
import {
  buildOpenApiDocument,
  createEmptyOpenApiInfoForm,
  type OpenApiInfoForm,
  type OpenApiSpecExtras,
} from '@apiora/studio-spec';
import {
  buildSchemasFromModels,
  convertRootFieldsForModelCombination,
  createModelingModelId,
  createNewModelingModel,
  isCombinationFieldType,
  type ModelingField,
  normalizeModelingField,
  type ModelingModel,
  type ModelingModelType,
  normalizeModelingModel,
  partitionSchemasForModeling,
  renameModelingSchemaRefsInEndpointSchemasDoc,
  renameModelingSchemaRefsInFields,
  clearModelingSchemaRefsInEndpointSchemasDoc,
  clearModelingSchemaRefsInFields,
  reconcileUnresolvedModelingSchemaRefs,
  reconcileOrphanModelingSchemaRefsInFields,
  schemaRefMatchesModelName,
} from '@apiora/studio-spec';
import { type OpenApiNeedsForm } from '@apiora/studio-spec';
import {
  buildGlobalSecurityArray,
  buildSecuritySchemesComponent,
  createEmptySecurityForm,
  type OpenApiSecurityForm,
  parseSecurityFromOpenApiYaml,
} from '@apiora/studio-spec';
import type { LinterSeverityFilter } from '../../utils/lint/core/project-lint-display.util';
import { focusLintField } from '../../utils/lint/core/project-lint-field-focus.util';
import {
  type ModelingLintFocusTarget,
  resolveModelingLintFocusTarget,
} from '../../utils/lint/navigation/project-modeling-lint-navigation.util';
import { ProjectStepLintFocusBridge } from '../../utils/lint/bridge/project-step-lint-focus.bridge';
import { ProjectStepCodeEditorBridge } from '../../utils/editor/project-step-code-editor.bridge';
import { PROJECT_STEP_CODE_CONSOLE_HEIGHT_KEY } from '../../utils/editor/project-step-code-editor.constants';
import { scheduleSyncProjectCurrentStep } from '../../utils/project-current-step.util';
import { initHorizontalSplitResizer } from '../../utils/horizontal-split-resizer';
import {
  applyCodeEditorYaml,
  applyFormExport,
  bootstrapSessionAfterPageHydrate,
  mergeComponentsRich,
  mergeInfoWithLatestProjectState,
  persistProjectStepSpec,
  pickStudioExtensionSnapshots,
  resolveEditorYaml,
  resolveSwaggerDoc,
  type ServerSpecState,
  type StudioExtensionSnapshots,
} from '../../utils/project-spec-persist.util';
import {
  DEFAULT_SCHEMA_TREE_EXPANDED,
  findModelingFieldForDetailModal,
  isSchemaTreeExpandedForEditorKind,
  reconcileEndpointDocInlineFields,
  schemaTreeContextForEditorKind,
  type ModelingEditorKind,
  type ModelingSchemaTreeContext,
} from './project-modeling-detail-modal.util';

const AUTO_SAVE_DEBOUNCE_MS = 600;

const REQUEST_BODY_METHODS = new Set(['POST', 'PUT', 'PATCH']);

const EXPLORER_SPLIT_STORAGE_KEY = 'Apiora-modeling-explorer-width-v1';
const EXPLORER_SPLIT_CSS_VAR = '--modeling-explorer-width';

const EXPLORER_IDLE_COPY = {
  title: 'Explorer',
  desc: 'Open a folder on the left to work on models, parameters, request bodies, responses, examples, or errors.',
};

const EXPLORER_FOLDER_LABELS: Record<ModelingExplorerFolderKey, string> = {
  models: 'Models',
  requestBodies: 'Request bodies',
  responses: 'Responses',
  parameters: 'Parameters',
  examples: 'Examples',
  errors: 'Errors',
};

const EXPLORER_SECTION_COPY: Record<string, { title: string; desc: string }> = {
  parameters: {
    title: 'Parameters',
    desc: 'Create or select a reusable parameter (name, primitive type, required).',
  },
  examples: {
    title: 'Examples',
    desc: 'Example payloads and sample requests will be managed here. This section is coming soon.',
  },
  requestBodies: {
    title: 'Request bodies',
    desc: 'Pick a POST, PUT, or PATCH endpoint to model its JSON request payload.',
  },
  responses: {
    title: 'Responses',
    desc: 'Pick an endpoint on the left to model its JSON response.',
  },
  errors: {
    title: 'Errors',
    desc: 'Reusable error payloads and problem details (RFC 7807 style) will be managed here. This section is coming soon.',
  },
};

const DEFAULT_FOLDER_OPEN: Record<ModelingExplorerFolderKey, boolean> = {
  models: true,
  requestBodies: false,
  responses: false,
  parameters: false,
  examples: false,
  errors: false,
};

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
    ProjectRulesetPickerComponent,
    ProjectGuidelinesPanelComponent,
    ProjectStepCodeToolbarComponent,
    SplitPanelComponent,
    ModelingExplorerComponent,
    ModelingFieldsTreeComponent,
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
  protected readonly middleTab = signal<'schema' | 'example'>('schema');
  protected readonly schemaTreeExpandedByContext = signal({
    ...DEFAULT_SCHEMA_TREE_EXPANDED,
  });
  protected readonly schemaTreeExpanded = computed(() =>
    isSchemaTreeExpandedForEditorKind(
      this.editorKind(),
      this.schemaTreeExpandedByContext(),
    ),
  );

  protected readonly explorerFolderOpen = signal({
    ...DEFAULT_FOLDER_OPEN,
  });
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
    listModelingExplorerRoutes(this.endpointsSnapshot(), this.pathsSnapshot()),
  );

  protected readonly anyExplorerFolderOpen = computed(() => {
    const state = this.explorerFolderOpen();
    return Object.values(state).some(Boolean);
  });

  protected readonly hasWriteRoutes = computed(() =>
    this.journeyRoutes().some((route) => REQUEST_BODY_METHODS.has(route.method.toUpperCase())),
  );

  protected readonly project = signal<Project | null>(null);
  protected readonly specVersion = signal('3.0.3');
  protected readonly pathsSnapshot = signal<Record<string, unknown>>({});
  protected readonly tagsSnapshot = signal<{ name: string; description?: string }[] | undefined>(
    undefined,
  );
  protected readonly componentsSnapshot = signal<Record<string, unknown>>({
    schemas: {},
  });
  protected readonly infoSnapshot = signal<OpenApiInfoForm>(createEmptyOpenApiInfoForm());
  protected readonly needsSnapshot = signal<OpenApiNeedsForm | null>(null);
  protected readonly endpointsSnapshot = signal<OpenApiEndpointsDoc | null>(null);
  protected readonly securitySnapshot = signal<OpenApiSecurityForm>(createEmptySecurityForm());
  protected readonly codeConsoleStorageKey = PROJECT_STEP_CODE_CONSOLE_HEIGHT_KEY.modeling;

  private readonly formPanelRef = viewChild<ElementRef<HTMLElement>>('formPanel');
  private readonly studioLayoutRef = viewChild<ElementRef<HTMLElement>>('studioLayout');
  private readonly explorerSplitterRef = viewChild<ElementRef<HTMLElement>>('explorerSplitter');
  private readonly yamlEditorRef = viewChild(OpenApiYamlEditorComponent);
  private readonly saveRevision = signal(0);
  private readonly formRevision = signal(0);
  protected codeEditor!: ProjectStepCodeEditorBridge;
  protected lintFocus!: ProjectStepLintFocusBridge;

  protected readonly selectedModel = computed(() => {
    const id = this.selectedModelId();
    if (!id) {
      return null;
    }
    return this.models().find((model) => model.id === id) ?? null;
  });

  protected readonly modelToDelete = computed(() => {
    const id = this.deleteModelTargetId();
    if (!id) {
      return null;
    }
    return this.models().find((model) => model.id === id) ?? null;
  });

  protected readonly showModelWorkspace = computed(() => {
    if (!this.anyExplorerFolderOpen() || !this.explorerFolderOpen().models) {
      return false;
    }
    if (this.editorKind() !== 'model' || !this.selectedModel()) {
      return false;
    }
    const section = this.activeExplorerSection();
    if (section === 'requestBodies' || section === 'responses' || section === 'parameters') {
      return false;
    }
    return true;
  });

  protected readonly showEndpointSchemaWorkspace = computed(() => {
    if (!this.anyExplorerFolderOpen()) {
      return false;
    }
    const kind = this.editorKind();
    if (kind === 'requestBody') {
      return (
        this.explorerFolderOpen().requestBodies &&
        !!this.selectedRequestBodyKey() &&
        this.hasWriteRoutes()
      );
    }
    if (kind === 'response') {
      return (
        this.explorerFolderOpen().responses &&
        !!this.selectedResponseKey() &&
        this.journeyRoutes().length > 0
      );
    }
    return false;
  });

  protected readonly showParameterWorkspace = computed(() => {
    return (
      this.anyExplorerFolderOpen() &&
      this.explorerFolderOpen().parameters &&
      this.editorKind() === 'parameter' &&
      !!this.selectedParameter()
    );
  });

  protected readonly selectedEndpointSchema = computed((): ModelingEndpointSchemaDoc | null => {
    const kind = this.editorKind();
    if (kind === 'requestBody') {
      const key = this.selectedRequestBodyKey();
      return key ? (this.modelingRequestBodies().schemas[key] ?? null) : null;
    }
    if (kind === 'response') {
      const key = this.selectedResponseKey();
      return key ? (this.modelingResponses().schemas[key] ?? null) : null;
    }
    return null;
  });

  protected readonly selectedRouteLabel = computed(() => {
    const kind = this.editorKind();
    const key =
      kind === 'requestBody'
        ? this.selectedRequestBodyKey()
        : kind === 'response'
          ? this.selectedResponseKey()
          : null;
    if (!key) {
      return null;
    }
    const [method, ...pathParts] = key.split(':');
    return {
      method: method || 'GET',
      path: pathParts.join(':') || '/',
    };
  });

  protected readonly selectedParameter = computed(() => {
    const id = this.selectedParameterId();
    if (!id) {
      return null;
    }
    return this.modelingParameters().parameters.find((param) => param.id === id) ?? null;
  });

  protected readonly parameterDisplayName = computed(() => {
    const name = this.selectedParameter()?.name.trim();
    return name || 'Untitled';
  });

  protected readonly httpBaseLabel = computed(() => httpBaseDisplayLabel(this.infoSnapshot()));

  protected readonly fieldCountLabel = computed(() => {
    const count = this.selectedModel()?.fields.length ?? 0;
    return `{${count}}`;
  });

  protected readonly endpointSchemaResolvedModel = computed(() => {
    const schema = this.selectedEndpointSchema();
    if (!schema || schema.sourceMode !== 'ref') {
      return null;
    }
    return this.findModelBySchemaRef(schema.schemaRef);
  });

  protected readonly endpointSchemaDisplayFields = computed(() => {
    const schema = this.selectedEndpointSchema();
    if (!schema) {
      return [];
    }
    if (schema.sourceMode === 'ref') {
      const resolved = this.endpointSchemaResolvedModel();
      return resolved ? this.cloneFieldsForTreePreview(resolved.fields) : [];
    }
    return schema.fields;
  });

  protected readonly endpointSchemaDisplayModelType = computed((): ModelingModelType => {
    const schema = this.selectedEndpointSchema();
    if (!schema) {
      return 'object';
    }
    if (schema.sourceMode === 'ref') {
      return this.endpointSchemaResolvedModel()?.type ?? 'object';
    }
    return schema.type ?? 'object';
  });

  protected readonly endpointFieldCountLabel = computed(() => {
    const count = this.endpointSchemaDisplayFields().length;
    return `{${count}}`;
  });

  protected endpointMethodClass(method: string): string {
    return methodBadgeClass(method);
  }

  protected normalizedEndpointPath(path: string): string {
    const trimmed = path.trim();
    if (!trimmed) {
      return '/';
    }
    return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  }

  private getActiveExplorerSectionKey(): string | null {
    const section = this.activeExplorerSection();
    if (section) {
      return section;
    }
    const kind = this.editorKind();
    if (kind === 'requestBody') {
      return 'requestBodies';
    }
    if (kind === 'response') {
      return 'responses';
    }
    if (kind === 'parameter') {
      return 'parameters';
    }
    return null;
  }

  private buildExplorerSectionMeta(section: string): { title: string; desc: string } {
    const base = EXPLORER_SECTION_COPY[section] ?? {
      title: 'Components',
      desc: 'This section will be available in a future iteration.',
    };
    if (
      section === 'requestBodies' &&
      this.journeyRoutes().length > 0 &&
      !this.hasWriteRoutes()
    ) {
      return {
        title: base.title,
        desc: 'No POST, PUT, or PATCH routes yet. Add write operations in Paths or Endpoints first.',
      };
    }
    if (
      (section === 'requestBodies' || section === 'responses') &&
      this.journeyRoutes().length === 0
    ) {
      return {
        title: base.title,
        desc:
          'No routes yet. Define paths in the Paths step first, then come back here to model ' +
          (section === 'requestBodies' ? 'request bodies' : 'responses') +
          '.',
      };
    }
    return base;
  }

  protected readonly placeholderCopy = computed(() => {
    if (!this.anyExplorerFolderOpen()) {
      return EXPLORER_IDLE_COPY;
    }

    const kind = this.editorKind();
    if (kind === 'model' && !this.activeExplorerSection()) {
      return {
        title: 'Models',
        desc: 'Create or select a model from the left panel to edit its schema and example.',
      };
    }

    if (kind === 'parameter') {
      return {
        title: 'Parameters',
        desc: 'Create or select a parameter from the left panel to define its name, type, and required flag.',
      };
    }

    const sectionKey = this.getActiveExplorerSectionKey();
    if (sectionKey) {
      return this.buildExplorerSectionMeta(sectionKey);
    }

    return {
      title: 'Components',
      desc: 'This section will be available in a future iteration.',
    };
  });

  protected readonly placeholderIcon = computed(() => {
    const section = this.activeExplorerSection();
    if (
      (section === 'requestBodies' || section === 'responses') &&
      this.journeyRoutes().length === 0
    ) {
      return 'ph-path';
    }
    return 'ph-package';
  });

  protected readonly showPlaceholderGoToPaths = computed(() => {
    const section = this.activeExplorerSection();
    return (
      (section === 'requestBodies' || section === 'responses') &&
      this.journeyRoutes().length === 0
    );
  });

  protected readonly placeholderFolderAction = computed(() => {
    if (
      this.showModelWorkspace() ||
      this.showEndpointSchemaWorkspace() ||
      this.showParameterWorkspace()
    ) {
      return null;
    }

    const key = this.placeholderTargetFolder();
    if (!key) {
      return null;
    }

    const label = EXPLORER_FOLDER_LABELS[key];
    const isOpen = this.explorerFolderOpen()[key];
    if (!isOpen) {
      return { mode: 'open' as const, key, label };
    }

    if (this.isExplorerFolderEmpty(key)) {
      return {
        mode: 'close' as const,
        key,
        label,
        goToPaths:
          (key === 'requestBodies' || key === 'responses') &&
          this.journeyRoutes().length === 0,
      };
    }

    return null;
  });

  protected readonly modelingBuildContext = computed((): EndpointOpenApiBuildContext => ({
    requestBodySchemas: this.modelingRequestBodies(),
    responseSchemas: this.modelingResponses(),
  }));

  protected readonly previewSpec = computed(() => {
    this.formRevision();
    const onCodeTab = this.activeTab() === 'code';
    const codeYaml = onCodeTab ? (this.codeEditor?.codeEditorYaml() ?? '') : '';
    const formDoc = buildOpenApiDocument(
      this.infoSnapshot(),
      this.specVersion(),
      this.buildSpecExtras(),
      this.needsSnapshot(),
      this.endpointsSnapshot(),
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
    // Session export lags debounce and may stay locked; overlay form components for live schemas.
    return {
      ...resolved,
      components: mergeComponentsRich(resolved.components, formDoc.components) as typeof resolved.components,
    };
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
  /** After hydrate, ignore form→session until the user edits (avoids dump on open). */
  private allowFormSessionExport = false;
  private lastPersistedYaml = '';
  private lintFocusTimer: ReturnType<typeof setTimeout> | null = null;
  private explorerResizerTeardown: (() => void) | null = null;

  constructor() {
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

    this.destroyRef.onDestroy(() => {
      this.teardownExplorerResizer();
    });

    toObservable(this.saveRevision)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        debounceTime(AUTO_SAVE_DEBOUNCE_MS),
        filter(() => this.autoSaveEnabled && !this.loading() && this.allowFormSessionExport),
        tap(() => {
          applyFormExport(
            this.specSession,
            this.projectId,
            this.buildExportYaml(),
            this.buildCurrentYaml(),
          );
          this.codeEditor?.notifyFormRevision();
        }),
        map(() => this.buildCurrentYaml()),
        distinctUntilChanged(),
        filter((yaml) => yaml !== this.lastPersistedYaml),
        switchMap((yaml) => this.persistSpec(yaml)),
      )
      .subscribe();
  }

  private mountExplorerResizer(): void {
    if (this.explorerResizerTeardown) {
      return;
    }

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
      step: 'modeling',
      route: this.route,
      lintNavigation: this.lintNavigation,
      swaggerAsideTab: this.swaggerAsideTab,
      focusLint: (diagnostic, severity, _preferredFieldId, onSuccess) =>
        this.applyModelingLintFocus(diagnostic, severity, onSuccess),
    });

    this.loadProject(projectId);
  }

  protected pathsStepLink(): string {
    return `/workspace/projects/${this.projectId}/paths`;
  }

  protected openPlaceholderFolder(key: ModelingExplorerFolderKey): void {
    if (!this.explorerFolderOpen()[key]) {
      this.toggleExplorerFolder(key);
    }

    if (key === 'models' && this.models().length > 0) {
      const modelId =
        this.selectedModelId() && this.models().some((model) => model.id === this.selectedModelId())
          ? this.selectedModelId()!
          : this.models()[0].id;
      this.selectModel(modelId);
      return;
    }

    if (key === 'parameters' && this.modelingParameters().parameters.length > 0) {
      const paramId =
        this.selectedParameterId() &&
        this.modelingParameters().parameters.some((param) => param.id === this.selectedParameterId())
          ? this.selectedParameterId()!
          : this.modelingParameters().parameters[0].id;
      this.selectParameter(paramId);
    }
  }

  protected closePlaceholderFolder(key: ModelingExplorerFolderKey): void {
    if (this.explorerFolderOpen()[key]) {
      this.toggleExplorerFolder(key);
    }
  }

  protected toggleExplorerFolder(key: ModelingExplorerFolderKey): void {
    const wasOpen = this.explorerFolderOpen()[key];
    this.explorerFolderOpen.update((state) => ({ ...state, [key]: !state[key] }));
    const isOpen = !wasOpen;

    this.closeDetailModal();

    if (!isOpen) {
      this.onExplorerFolderClosed(key);
      return;
    }

    this.onExplorerFolderOpened(key);
  }

  private onExplorerFolderClosed(key: ModelingExplorerFolderKey): void {
    if (key === 'requestBodies' && this.editorKind() === 'requestBody') {
      this.selectedRequestBodyKey.set(null);
    }
    if (key === 'responses' && this.editorKind() === 'response') {
      this.selectedResponseKey.set(null);
    }
    if (key === 'parameters' && this.editorKind() === 'parameter') {
      this.selectedParameterId.set(null);
    }

    if (this.activeExplorerSection() === key) {
      this.activeExplorerSection.set(null);
    }

    if (!this.anyExplorerFolderOpen()) {
      this.activeExplorerSection.set(null);
      return;
    }

    if (
      (this.editorKind() === 'requestBody' && !this.explorerFolderOpen().requestBodies) ||
      (this.editorKind() === 'response' && !this.explorerFolderOpen().responses) ||
      (this.editorKind() === 'parameter' && !this.explorerFolderOpen().parameters) ||
      (this.editorKind() === 'model' && !this.explorerFolderOpen().models)
    ) {
      this.applyDefaultFocusFromFirstOpenFolder();
    }
  }

  private onExplorerFolderOpened(key: ModelingExplorerFolderKey): void {
    if (key === 'models') {
      this.selectedRequestBodyKey.set(null);
      this.selectedResponseKey.set(null);
      this.selectedParameterId.set(null);
      this.activeExplorerSection.set(null);
      if (this.models().length > 0) {
        const modelId =
          this.selectedModelId() &&
          this.models().some((model) => model.id === this.selectedModelId())
            ? this.selectedModelId()!
            : this.models()[0].id;
        this.selectModel(modelId);
        return;
      }
      this.editorKind.set('model');
      return;
    }

    if (key === 'parameters') {
      this.activeExplorerSection.set('parameters');
      if (this.modelingParameters().parameters.length > 0) {
        const paramId =
          this.selectedParameterId() &&
          this.modelingParameters().parameters.some(
            (param) => param.id === this.selectedParameterId(),
          )
            ? this.selectedParameterId()!
            : this.modelingParameters().parameters[0].id;
        this.selectParameter(paramId);
        return;
      }
      this.selectedRequestBodyKey.set(null);
      this.selectedResponseKey.set(null);
      this.selectedModelId.set(null);
      this.selectedFieldId.set(null);
      this.editorKind.set('parameter');
      return;
    }

    if (key === 'requestBodies') {
      this.activeExplorerSection.set('requestBodies');
      if (!this.hasWriteRoutes()) {
        this.selectedRequestBodyKey.set(null);
        this.selectedModelId.set(null);
        this.selectedParameterId.set(null);
        this.selectedResponseKey.set(null);
        this.selectedFieldId.set(null);
        this.editorKind.set('model');
        return;
      }

      const currentKey = this.selectedRequestBodyKey();
      if (!currentKey || !this.isValidRequestBodyRouteKey(currentKey)) {
        const firstKey = this.firstWriteRouteKey();
        if (firstKey) {
          this.selectRequestBodyRoute(firstKey);
        }
        return;
      }

      this.selectedModelId.set(null);
      this.selectedParameterId.set(null);
      this.selectedResponseKey.set(null);
      this.selectedFieldId.set(null);
      this.editorKind.set('requestBody');
      return;
    }

    if (key === 'responses') {
      this.activeExplorerSection.set('responses');
      if (this.journeyRoutes().length === 0) {
        this.selectedResponseKey.set(null);
        this.selectedModelId.set(null);
        this.selectedParameterId.set(null);
        this.selectedRequestBodyKey.set(null);
        this.selectedFieldId.set(null);
        this.editorKind.set('model');
        return;
      }

      const currentKey = this.selectedResponseKey();
      if (!currentKey || !this.isValidJourneyRouteKey(currentKey)) {
        const firstKey = this.firstJourneyRouteKey();
        if (firstKey) {
          this.selectResponseRoute(firstKey);
        }
        return;
      }

      this.selectedModelId.set(null);
      this.selectedParameterId.set(null);
      this.selectedRequestBodyKey.set(null);
      this.selectedFieldId.set(null);
      this.editorKind.set('response');
      return;
    }

    this.activeExplorerSection.set(key);
    this.editorKind.set('model');
  }

  private applyDefaultFocusFromFirstOpenFolder(): void {
    const open = this.explorerFolderOpen();
    if (open.models) {
      this.editorKind.set('model');
      return;
    }
    if (open.parameters) {
      this.editorKind.set('parameter');
      return;
    }
    if (open.requestBodies) {
      this.editorKind.set(this.hasWriteRoutes() ? 'requestBody' : 'model');
      return;
    }
    if (open.responses) {
      this.editorKind.set(this.journeyRoutes().length > 0 ? 'response' : 'model');
      return;
    }
    this.editorKind.set('model');
  }

  protected selectModel(id: string): void {
    this.closeDetailModal();
    this.setSchemaTreeExpandedForContext('model', true);
    this.selectedModelId.set(id);
    this.selectedFieldId.set(null);
    this.selectedRequestBodyKey.set(null);
    this.selectedResponseKey.set(null);
    this.selectedParameterId.set(null);
    this.editorKind.set('model');
    this.activeExplorerSection.set(null);
    this.explorerFolderOpen.update((state) => ({ ...state, models: true }));
    this.bumpSave();
  }

  protected selectRequestBodyRoute(key: string): void {
    if (!key || !this.isValidRequestBodyRouteKey(key)) {
      return;
    }
    this.closeDetailModal();
    this.setSchemaTreeExpandedForContext('requestBody', true);
    this.selectedRequestBodyKey.set(key);
    this.selectedResponseKey.set(null);
    this.selectedParameterId.set(null);
    this.selectedModelId.set(null);
    this.selectedFieldId.set(null);
    this.editorKind.set('requestBody');
    this.activeExplorerSection.set('requestBodies');
    this.explorerFolderOpen.update((state) => ({ ...state, requestBodies: true }));
    this.modelingRequestBodies.update((doc) => {
      const hydrated = hydrateModelingEndpointSchemasFromOpenApiPaths(
        doc,
        this.pathsSnapshot(),
        'requestBody',
      );
      ensureModelingRequestBodySchema(hydrated, key);
      return { ...hydrated, schemas: { ...hydrated.schemas } };
    });
    this.bumpSave();
  }

  protected selectResponseRoute(key: string): void {
    if (!key || !this.isValidJourneyRouteKey(key)) {
      return;
    }
    this.closeDetailModal();
    this.setSchemaTreeExpandedForContext('response', true);
    this.selectedResponseKey.set(key);
    this.selectedRequestBodyKey.set(null);
    this.selectedParameterId.set(null);
    this.selectedModelId.set(null);
    this.selectedFieldId.set(null);
    this.editorKind.set('response');
    this.activeExplorerSection.set('responses');
    this.explorerFolderOpen.update((state) => ({ ...state, responses: true }));
    this.modelingResponses.update((doc) => {
      const hydrated = hydrateModelingEndpointSchemasFromOpenApiPaths(
        doc,
        this.pathsSnapshot(),
        'response',
      );
      ensureModelingResponseSchema(hydrated, key);
      return { ...hydrated, schemas: { ...hydrated.schemas } };
    });
    this.bumpSave();
  }

  protected selectParameter(id: string): void {
    if (this.selectedParameterId() !== id) {
      this.closeDetailModal();
    }
    this.selectedParameterId.set(id);
    this.selectedRequestBodyKey.set(null);
    this.selectedResponseKey.set(null);
    this.selectedModelId.set(null);
    this.selectedFieldId.set(null);
    this.editorKind.set('parameter');
    this.activeExplorerSection.set('parameters');
    this.explorerFolderOpen.update((state) => ({ ...state, parameters: true }));
  }

  protected addParameter(): void {
    const param = createEmptyModelingParameter();
    param.name = this.nextNumericParameterName();
    this.modelingParameters.update((doc) => ({
      ...doc,
      parameters: [...doc.parameters, param],
    }));
    this.selectParameter(param.id);
    this.bumpSave();
  }

  protected removeParameter(id: string): void {
    this.modelingParameters.update((doc) => ({
      ...doc,
      parameters: doc.parameters.filter((param) => param.id !== id),
    }));
    if (this.selectedParameterId() === id) {
      const next = this.modelingParameters().parameters[0];
      if (next) {
        this.selectParameter(next.id);
      } else {
        this.selectedParameterId.set(null);
        this.editorKind.set('parameter');
      }
    }
    this.bumpSave();
  }

  protected updateParameter(id: string, patch: Partial<ModelingParameter>): void {
    this.modelingParameters.update((doc) => ({
      ...doc,
      parameters: doc.parameters.map((param) =>
        param.id === id ? normalizeModelingParameter({ ...param, ...patch }) : param,
      ),
    }));
    this.bumpSave();
  }

  protected setEndpointSchemaSourceMode(mode: 'inline' | 'ref'): void {
    this.patchSelectedEndpointSchema({ sourceMode: mode });
  }

  protected updateEndpointSchemaFields(fields: ModelingField[]): void {
    this.patchSelectedEndpointSchema({
      fields: fields.map(normalizeModelingField),
      sourceMode: 'inline',
    });
  }

  protected updateEndpointSchemaExemple(exemple: string): void {
    this.patchSelectedEndpointSchema({ exemple });
  }

  protected openEndpointSchemaRefPicker(): void {
    const schema = this.selectedEndpointSchema();
    if (!schema) {
      return;
    }
    this.schemaRefPicker.open('endpoint-schema-root', schema.schemaRef, (ref) => {
      this.patchSelectedEndpointSchema({ sourceMode: 'ref', schemaRef: ref, fields: [] });
    });
  }

  protected endpointSchemaTypeLabel(): string {
    const schema = this.selectedEndpointSchema();
    if (!schema) {
      return 'object';
    }
    if (schema.sourceMode === 'ref') {
      const resolvedName = this.endpointSchemaResolvedModel()?.name.trim();
      if (resolvedName) {
        return resolvedName;
      }
      const ref = schema.schemaRef.trim();
      if (!ref) {
        return 'model';
      }
      const segment = ref.split('/').pop();
      return segment || 'model';
    }
    return schema.type ?? 'object';
  }

  protected endpointSchemaTypeClass(): string {
    const schema = this.selectedEndpointSchema();
    const type = schema?.sourceMode === 'ref' ? 'model' : (schema?.type ?? 'object');
    const map: Record<string, string> = {
      model: 'project-modeling__model-type--model',
      object: 'project-modeling__model-type--object',
      array: 'project-modeling__model-type--array',
      allOf: 'project-modeling__model-type--allof',
      oneOf: 'project-modeling__model-type--oneof',
      anyOf: 'project-modeling__model-type--anyof',
    };
    return map[type] ?? 'project-modeling__model-type--object';
  }

  private findModelBySchemaRef(ref: string): ModelingModel | null {
    const normalizedRef = ref.trim();
    if (!normalizedRef) {
      return null;
    }
    return (
      this.models().find((model) => schemaRefMatchesModelName(normalizedRef, model.name)) ??
      null
    );
  }

  protected toggleSchemaTreeExpanded(): void {
    const context = schemaTreeContextForEditorKind(this.editorKind());
    if (!context) {
      return;
    }

    this.schemaTreeExpandedByContext.update((state) => ({
      ...state,
      [context]: !state[context],
    }));
  }

  private setSchemaTreeExpandedForContext(
    context: ModelingSchemaTreeContext,
    expanded: boolean,
  ): void {
    this.schemaTreeExpandedByContext.update((state) => ({
      ...state,
      [context]: expanded,
    }));
  }

  protected openEndpointReferencedModel(): void {
    const resolved = this.endpointSchemaResolvedModel();
    if (!resolved) {
      return;
    }
    this.selectModel(resolved.id);
  }

  private cloneFieldsForTreePreview(fields: ModelingField[]): ModelingField[] {
    return fields.map((field) => ({
      ...field,
      expanded: true,
      children: field.children?.length
        ? this.cloneFieldsForTreePreview(field.children)
        : field.children,
    }));
  }

  protected openEndpointSchemaTypeMenu(event: MouseEvent): void {
    event.stopPropagation();
    const anchor = event.currentTarget;
    if (!(anchor instanceof HTMLElement)) {
      return;
    }
    this.typeMenu.open(anchor, MODELING_ENDPOINT_SCHEMA_TYPE_MENU_ITEMS, 'model', (type) => {
      if (type === 'model') {
        this.openEndpointSchemaRefPicker();
        return;
      }

      const schema = this.selectedEndpointSchema();
      const modelType = type as ModelingModelType;
      const isCombination = isCombinationFieldType(modelType);
      const fields = convertRootFieldsForModelCombination(schema?.fields ?? [], isCombination);
      this.patchSelectedEndpointSchema({
        sourceMode: 'inline',
        schemaRef: '',
        type: modelType,
        fields,
      });
    });
  }

  protected updateEndpointSchemaRef(schemaRef: string): void {
    this.patchSelectedEndpointSchema({ sourceMode: 'ref', schemaRef });
  }

  private patchSelectedEndpointSchema(patch: Partial<ModelingEndpointSchemaDoc>): void {
    const kind = this.editorKind();
    const key =
      kind === 'requestBody'
        ? this.selectedRequestBodyKey()
        : kind === 'response'
          ? this.selectedResponseKey()
          : null;
    if (!key) {
      return;
    }

    if (kind === 'requestBody') {
      this.modelingRequestBodies.update((doc) => {
        const current = doc.schemas[key] ?? createEmptyModelingEndpointSchemaDoc();
        return {
          ...doc,
          schemas: {
            ...doc.schemas,
            [key]: { ...current, ...patch },
          },
        };
      });
    } else if (kind === 'response') {
      this.modelingResponses.update((doc) => {
        const current = doc.schemas[key] ?? createEmptyModelingEndpointSchemaDoc();
        return {
          ...doc,
          schemas: {
            ...doc.schemas,
            [key]: { ...current, ...patch },
          },
        };
      });
    }
    this.bumpSave();
  }

  private placeholderTargetFolder(): ModelingExplorerFolderKey | null {
    const section = this.activeExplorerSection();
    if (
      section === 'models' ||
      section === 'requestBodies' ||
      section === 'responses' ||
      section === 'parameters' ||
      section === 'examples' ||
      section === 'errors'
    ) {
      return section;
    }
    if (!this.explorerFolderOpen().models) {
      return 'models';
    }
    return null;
  }

  private isExplorerFolderEmpty(key: ModelingExplorerFolderKey): boolean {
    if (key === 'models') {
      return this.models().length === 0;
    }
    if (key === 'parameters') {
      return this.modelingParameters().parameters.length === 0;
    }
    if (key === 'requestBodies') {
      return !this.hasWriteRoutes();
    }
    if (key === 'responses') {
      return this.journeyRoutes().length === 0;
    }
    return true;
  }

  private nextNumericParameterName(): string {
    let max = 0;
    for (const param of this.modelingParameters().parameters) {
      const match = String(param.name).match(/^param(\d+)$/i);
      if (match) {
        max = Math.max(max, Number(match[1]));
      }
    }
    return `param${max + 1}`;
  }

  private applyModelingDeepLinkFromQuery(): void {
    const focus = this.route.snapshot.queryParamMap.get('focus');
    const endpoint = this.route.snapshot.queryParamMap.get('endpoint');
    const ref = this.route.snapshot.queryParamMap.get('ref');

    if (focus === 'model' && ref) {
      const model = this.models().find((item) => {
        const name = item.name.trim();
        return ref === `#/components/schemas/${name}` || ref.endsWith(`/${name}`);
      });
      if (model) {
        this.selectModel(model.id);
        return;
      }
    }

    if (focus === 'requestBody' && endpoint && this.isValidRequestBodyRouteKey(endpoint)) {
      this.selectRequestBodyRoute(endpoint);
      return;
    }

    if (focus === 'response' && endpoint && this.isValidJourneyRouteKey(endpoint)) {
      this.selectResponseRoute(endpoint);
    }
  }

  private closeDetailModal(): void {
    if (this.detailModal.state().open) {
      this.detailModal.close();
    }
  }

  private syncDetailModalFromState(): void {
    const modalState = this.detailModal.state();
    if (!modalState.open) {
      return;
    }

    if (modalState.mode === 'field') {
      const field = findModelingFieldForDetailModal(
        modalState.entityId,
        this.models(),
        this.editorKind(),
        this.selectedEndpointSchema(),
      );
      if (!field) {
        this.detailModal.close();
        return;
      }
      this.detailModal.syncField(field);
      return;
    }

    if (modalState.mode !== 'parameter') {
      return;
    }

    const targetId = modalState.parameter?.id ?? modalState.entityId;
    const parameter = this.modelingParameters().parameters.find((param) => param.id === targetId);
    if (!parameter) {
      if (this.selectedParameterId() !== targetId) {
        this.detailModal.close();
      }
      return;
    }
    this.detailModal.syncParameter(parameter);
  }

  private routeKeyFromParts(method: string, path: string): string {
    return endpointKeyFromParts(method, path);
  }

  private isValidJourneyRouteKey(key: string): boolean {
    return this.journeyRoutes().some(
      (route) => this.routeKeyFromParts(route.method, route.path) === key,
    );
  }

  private isValidRequestBodyRouteKey(key: string): boolean {
    const [method] = key.split(':');
    if (!REQUEST_BODY_METHODS.has(method.toUpperCase())) {
      return false;
    }
    return this.isValidJourneyRouteKey(key);
  }

  private firstWriteRouteKey(): string | null {
    const route = this.journeyRoutes().find((item) =>
      REQUEST_BODY_METHODS.has(item.method.toUpperCase()),
    );
    return route ? this.routeKeyFromParts(route.method, route.path) : null;
  }

  private firstJourneyRouteKey(): string | null {
    const route = this.journeyRoutes()[0];
    return route ? this.routeKeyFromParts(route.method, route.path) : null;
  }

  private reconcileLoadedModelingSchemas(
    schemas: Record<string, unknown>,
    requestBodies: ModelingEndpointSchemasDoc,
    responses: ModelingEndpointSchemasDoc,
    paths: Record<string, unknown>,
  ): {
    models: ModelingModel[];
    requestBodies: ModelingEndpointSchemasDoc;
    responses: ModelingEndpointSchemasDoc;
  } {
    const partition = partitionSchemasForModeling(schemas);
    const passthroughNames = Object.keys(partition.passthroughSchemas);
    let models = this.ensureUniqueModelIds(partition.models.map(normalizeModelingModel));
    models = models.map((model) => ({
      ...model,
      fields: reconcileOrphanModelingSchemaRefsInFields(
        model.fields,
        models,
        passthroughNames,
      ),
    }));
    this.passthroughSchemas.set(partition.passthroughSchemas);
    const hydratedRequestBodies = hydrateModelingEndpointSchemasFromOpenApiPaths(
      requestBodies,
      paths,
      'requestBody',
    );
    const hydratedResponses = hydrateModelingEndpointSchemasFromOpenApiPaths(
      responses,
      paths,
      'response',
    );
    return {
      models,
      requestBodies: reconcileEndpointDocInlineFields(
        reconcileUnresolvedModelingSchemaRefs(models, hydratedRequestBodies, passthroughNames),
        models,
        passthroughNames,
      ),
      responses: reconcileEndpointDocInlineFields(
        reconcileUnresolvedModelingSchemaRefs(models, hydratedResponses, passthroughNames),
        models,
        passthroughNames,
      ),
    };
  }

  private reconcileRouteSelectionsAfterPathsChange(): void {
    const requestBodyKey = this.selectedRequestBodyKey();
    if (requestBodyKey && !this.isValidRequestBodyRouteKey(requestBodyKey)) {
      this.selectedRequestBodyKey.set(null);
      if (this.editorKind() === 'requestBody') {
        this.editorKind.set('model');
      }
    }

    const responseKey = this.selectedResponseKey();
    if (responseKey && !this.isValidJourneyRouteKey(responseKey)) {
      this.selectedResponseKey.set(null);
      if (this.editorKind() === 'response') {
        this.editorKind.set('model');
      }
    }
  }

  protected addModel(): void {
    const model = createNewModelingModel(this.nextNumericModelName());
    this.models.update((list) => [...list, model]);
    this.selectModel(model.id);
  }

  protected removeModel(id: string): void {
    this.deleteModelTargetId.set(id);
    this.deleteModelModalOpen.set(true);
  }

  protected closeDeleteModelModal(): void {
    this.deleteModelModalOpen.set(false);
    this.deleteModelTargetId.set(null);
  }

  protected confirmDeleteModel(): void {
    const id = this.deleteModelTargetId();
    if (!id) {
      return;
    }

    const deleted = this.models().find((model) => model.id === id);
    const deletedName = deleted?.name.trim() ?? '';

    this.models.update((list) => {
      const remaining = list.filter((model) => model.id !== id);
      if (!deletedName) {
        return remaining;
      }
      return remaining.map((model) => ({
        ...model,
        fields: clearModelingSchemaRefsInFields(model.fields, deletedName),
      }));
    });

    if (deletedName) {
      this.modelingRequestBodies.update((doc) =>
        clearModelingSchemaRefsInEndpointSchemasDoc(doc, deletedName),
      );
      this.modelingResponses.update((doc) =>
        clearModelingSchemaRefsInEndpointSchemasDoc(doc, deletedName),
      );
    }

    if (this.selectedModelId() === id) {
      const next = this.models()[0];
      if (next) {
        this.selectModel(next.id);
      } else {
        this.selectedModelId.set(null);
        this.selectedFieldId.set(null);
      }
    }
    this.closeDeleteModelModal();
    this.bumpSave();
  }

  protected updateModelName(id: string, name: string): void {
    const current = this.models().find((model) => model.id === id);
    const oldName = current?.name.trim() ?? '';
    const newName = name.trim();

    this.models.update((list) =>
      list.map((model) => {
        if (model.id === id) {
          return { ...model, name: newName };
        }
        if (oldName && newName && oldName !== newName) {
          return {
            ...model,
            fields: renameModelingSchemaRefsInFields(model.fields, oldName, newName),
          };
        }
        return model;
      }),
    );

    if (oldName && newName && oldName !== newName) {
      this.modelingRequestBodies.update((doc) =>
        renameModelingSchemaRefsInEndpointSchemasDoc(doc, oldName, newName),
      );
      this.modelingResponses.update((doc) =>
        renameModelingSchemaRefsInEndpointSchemasDoc(doc, oldName, newName),
      );
    }

    this.bumpSave();
  }

  protected setModelShared(shared: boolean): void {
    const id = this.selectedModelId();
    if (!id) {
      return;
    }
    this.models.update((list) =>
      list.map((model) => (model.id === id ? { ...model, shared } : model)),
    );
    this.bumpSave();
  }

  protected updateModelType(type: string): void {
    const id = this.selectedModelId();
    if (!id) {
      return;
    }
    this.models.update((list) =>
      list.map((model) => {
        if (model.id !== id) {
          return model;
        }
        const nextType = type as ModelingModelType;
        const wasComb = isCombinationFieldType(model.type);
        const isComb = isCombinationFieldType(nextType);
        const fields =
          wasComb !== isComb
            ? convertRootFieldsForModelCombination(model.fields, isComb)
            : model.fields;
        return { ...model, type: nextType, fields };
      }),
    );
    this.bumpSave();
  }

  protected openModelTypeMenu(event: MouseEvent): void {
    event.stopPropagation();
    const anchor = event.currentTarget;
    if (!(anchor instanceof HTMLElement)) {
      return;
    }

    this.typeMenu.open(anchor, MODELING_MODEL_TYPE_MENU_ITEMS, 'model', (type) =>
      this.updateModelType(type),
    );
  }

  protected modelTypeClass(): string {
    const type = this.selectedModel()?.type ?? 'object';
    const map: Record<string, string> = {
      object: 'project-modeling__model-type--object',
      allOf: 'project-modeling__model-type--allof',
      oneOf: 'project-modeling__model-type--oneof',
      anyOf: 'project-modeling__model-type--anyof',
    };
    return map[type] ?? 'project-modeling__model-type--object';
  }

  protected updateModelExemple(exemple: string): void {
    const id = this.selectedModelId();
    if (!id) {
      return;
    }
    this.models.update((list) =>
      list.map((model) => (model.id === id ? { ...model, exemple } : model)),
    );
    this.bumpSave();
  }

  protected updateSelectedModelFields(fields: ModelingField[]): void {
    const id = this.selectedModelId();
    if (!id) {
      return;
    }
    this.models.update((list) =>
      list.map((model) =>
        model.id === id ? { ...model, fields: fields.map(normalizeModelingField) } : model,
      ),
    );
    this.bumpSave();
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
          'modeling',
          (synced) => {
            this.project.set(synced);
            this.workspaceStore.patchProject(synced);
          },
        );
        this.loadIsLarge.set(isLargeOpenApiImport(content));
        this.specVersion.set(loaded.specVersion);
        this.pathsSnapshot.set(loaded.specExtras.paths);
        this.tagsSnapshot.set(loaded.specExtras.tags);
        this.componentsSnapshot.set(loaded.specExtras.components);
        this.infoSnapshot.set(mergeInfoWithLatestProjectState(project, content));
        this.needsSnapshot.set(loaded.needs);
        this.endpointsSnapshot.set(loaded.endpoints);
        this.securitySnapshot.set(parseSecurityFromOpenApiYaml(content));
        this.modelingParameters.set(loaded.modelingParameters);
        this.studioExtensions.set(pickStudioExtensionSnapshots(loaded));

        const components = loaded.specExtras.components;
        const schemas =
          components['schemas'] &&
          typeof components['schemas'] === 'object' &&
          !Array.isArray(components['schemas'])
            ? (components['schemas'] as Record<string, unknown>)
            : {};

        const reconciled = this.reconcileLoadedModelingSchemas(
          schemas,
          loaded.modelingRequestBodies,
          loaded.modelingResponses,
          loaded.specExtras.paths,
        );
        this.models.set(reconciled.models);
        this.modelingRequestBodies.set(reconciled.requestBodies);
        this.modelingResponses.set(reconciled.responses);
        this.selectedModelId.set(null);
        this.selectedFieldId.set(null);
        this.activeExplorerSection.set(null);
        this.explorerFolderOpen.update((state) => ({ ...state, models: true }));
        if (reconciled.models.length > 0) {
          this.selectModel(reconciled.models[0].id);
        }

        this.applyModelingDeepLinkFromQuery();

        this.allowFormSessionExport = false;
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

        // Form rebuild (models select) can differ from locked bytes; do not autosave on open.
        this.lastPersistedYaml = this.buildCurrentYaml();
        this.autoSaveEnabled = true;
        this.loading.set(false);
        this.lintBadge.refresh(this.projectId, this.destroyRef);
        this.lintFocus.applyPendingFocusOnLanding();
      });
  }

  private applyModelingLintFocus(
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

    const target = this.resolveModelingLintFocusTarget(diagnostic);
    if (!target) {
      return;
    }

    this.prepareModelingLintFocus(target);
    this.focusModelingField(target.fieldId, severity, onSuccess);
  }

  private resolveModelingLintFocusTarget(
    diagnostic?: ProjectLintDiagnosticResponse,
  ): ModelingLintFocusTarget | null {
    if (!diagnostic) {
      return null;
    }

    if (this.models().length === 0) {
      this.addModel();
    }

    return resolveModelingLintFocusTarget(diagnostic, this.models());
  }

  private prepareModelingLintFocus(target: ModelingLintFocusTarget): void {
    this.selectModel(target.modelId);
    this.middleTab.set('schema');
    if (target.modelingFieldTreeId) {
      this.selectedFieldId.set(target.modelingFieldTreeId);
    }
  }

  private focusModelingField(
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

  private bumpSave(): void {
    if (!this.loading()) {
      this.allowFormSessionExport = true;
    }
    this.formRevision.update((revision) => revision + 1);
    this.saveRevision.update((revision) => revision + 1);
    this.codeEditor?.notifyFormRevision();
  }

  private readModels(): ModelingModel[] {
    return this.models();
  }

  private buildSpecExtrasFromServer(base: OpenApiSpecExtras): OpenApiSpecExtras {
    const security = this.securitySnapshot();
    const schemes = buildSecuritySchemesComponent(security.schemes);
    let components = { ...base.components };
    components['schemas'] = buildSchemasFromModels(this.readModels(), this.passthroughSchemas());

    if (Object.keys(schemes).length > 0) {
      components['securitySchemes'] = schemes;
    } else {
      delete components['securitySchemes'];
    }

    const endpoints = this.endpointsSnapshot()?.endpoints ?? [];
    if (endpoints.length > 0) {
      components = mergeEndpointErrorSchemas(components, endpoints);
    }

    const globalSecurity = buildGlobalSecurityArray(security.globalRequirements);
    const tags =
      base.tags && base.tags.length > 0
        ? base.tags
        : [{ name: 'API', description: 'Operations for this API' }];

    const paths =
      endpoints.length > 0
        ? buildPathsFromEndpoints(endpoints, security, this.modelingBuildContext())
        : base.paths;

    return {
      paths,
      components,
      tags,
      security: globalSecurity.length > 0 ? globalSecurity : undefined,
    };
  }

  private buildSpecExtras(): OpenApiSpecExtras {
    return this.buildSpecExtrasFromServer({
      paths: this.pathsSnapshot(),
      components: this.componentsSnapshot(),
      tags: this.tagsSnapshot(),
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
    const applied = applyExportYamlToSpecState(text, {
      needs: this.needsSnapshot(),
      endpoints: this.endpointsSnapshot(),
      modelingRequestBodies: this.modelingRequestBodies(),
      modelingResponses: this.modelingResponses(),
      modelingParameters: this.modelingParameters(),
    });
    if (!applied.ok) {
      return false;
    }

    this.specVersion.set(applied.snapshots.specVersion);
    this.pathsSnapshot.set(applied.snapshots.specExtras.paths);
    this.tagsSnapshot.set(applied.snapshots.specExtras.tags);
    this.componentsSnapshot.set(applied.snapshots.specExtras.components);
    this.infoSnapshot.set(applied.info);

    const components = applied.snapshots.specExtras.components;
    const schemas =
      components['schemas'] &&
      typeof components['schemas'] === 'object' &&
      !Array.isArray(components['schemas'])
        ? (components['schemas'] as Record<string, unknown>)
        : {};
    const reconciled = this.reconcileLoadedModelingSchemas(
      schemas,
      this.modelingRequestBodies(),
      this.modelingResponses(),
      applied.snapshots.specExtras.paths,
    );
    this.models.set(reconciled.models);
    this.modelingRequestBodies.set(reconciled.requestBodies);
    this.modelingResponses.set(reconciled.responses);
    this.reconcileRouteSelectionsAfterPathsChange();

    const models = reconciled.models;
    if (models.length > 0 && !models.some((m) => m.id === this.selectedModelId())) {
      this.selectModel(models[0].id);
    } else if (models.length === 0) {
      this.selectedModelId.set(null);
      this.selectedFieldId.set(null);
    }

    this.closeDetailModal();

    // Paste locks the contract; do not let model select / form rebuild overwrite it.
    this.allowFormSessionExport = false;
    this.formRevision.update((revision) => revision + 1);
    this.saveRevision.update((revision) => revision + 1);

    const yaml = this.buildCurrentYaml();
    applyCodeEditorYaml(this.specSession, this.projectId, text, yaml);
    if (yaml !== this.lastPersistedYaml && this.autoSaveEnabled) {
      this.lastPersistedYaml = yaml;
      this.persistSpec(yaml).subscribe();
    }
    return true;
  }

  private persistSpec(_yaml: string) {
    const project = this.project();
    if (!project) {
      return EMPTY;
    }

    return persistProjectStepSpec(
      this.projectsService,
      project,
      'modeling',
      (server: ServerSpecState) => ({
        info: server.info,
        snapshots: {
          ...server.snapshots,
          specExtras: this.buildSpecExtrasFromServer(server.snapshots.specExtras),
          modelingRequestBodies: this.modelingRequestBodies(),
          modelingResponses: this.modelingResponses(),
          modelingParameters: this.modelingParameters(),
        },
      }),
    ).pipe(
      tap(({ yaml, project: updated, info, snapshots }) => {
        const current = this.project();
        if (!current) {
          return;
        }
        this.infoSnapshot.set(info);
        this.needsSnapshot.set(snapshots.needs);
        this.endpointsSnapshot.set(snapshots.endpoints);
        this.modelingRequestBodies.set(snapshots.modelingRequestBodies);
        this.modelingResponses.set(snapshots.modelingResponses);
        this.modelingParameters.set(snapshots.modelingParameters);
        this.studioExtensions.set(pickStudioExtensionSnapshots(snapshots));
        this.pathsSnapshot.set(snapshots.specExtras.paths);
        this.tagsSnapshot.set(snapshots.specExtras.tags);
        this.componentsSnapshot.set(snapshots.specExtras.components);
        this.project.set({
          ...updated,
          currentStep: 'modeling',
        });
        this.lastPersistedYaml = yaml;
        this.lintRefreshToken.update((token) => token + 1);
        this.lintBadge.refresh(this.projectId, this.destroyRef, true);
      }),
      catchError(() => {
        this.toast.show('Could not save API modeling.', { variant: 'danger' });
        return EMPTY;
      }),
    );
  }

  private ensureUniqueModelIds(models: ModelingModel[]): ModelingModel[] {
    const seen = new Set<string>();
    return models.map((model) => {
      if (!seen.has(model.id)) {
        seen.add(model.id);
        return model;
      }
      const next = { ...model, id: createModelingModelId() };
      seen.add(next.id);
      return next;
    });
  }

  private nextNumericModelName(): string {
    let max = 0;
    const pattern = /^Model(\d+)$/;
    for (const model of this.models()) {
      const match = model.name.trim().match(pattern);
      if (!match) {
        continue;
      }
      const value = Number.parseInt(match[1], 10);
      if (value > max) {
        max = value;
      }
    }
    return `Model${max + 1}`;
  }
}
