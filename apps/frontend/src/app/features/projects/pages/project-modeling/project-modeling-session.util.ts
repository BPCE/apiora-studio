import { DestroyRef, type WritableSignal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import type { ActivatedRoute } from '@angular/router';
import { ToastService } from '@apiora/angular-ui';
import type { Project, ProjectLintDiagnosticResponse } from '@apiora/contracts';
import {
  applyExportYamlToSpecState,
  projectModelingEdit,
  type ModelingEditContext,
  type OpenApiDocument,
  parseSecurityFromOpenApiYaml,
  parseOpenApiSpecExtras,
  type ModelingEndpointSchemaDoc,
  type ModelingEndpointSchemasDoc,
  type ModelingModel,
  type ModelingParametersDoc,
  type OpenApiEndpointsDoc,
  type OpenApiInfoForm,
  type OpenApiNeedsForm,
  type OpenApiSecurityForm,
} from '@apiora/studio-spec';
import { catchError, EMPTY, of } from 'rxjs';

import type { ProjectLintBadgeService } from '../../services/project-lint-badge.service';
import type { ProjectSpecSessionService } from '../../services/project-spec-session.service';
import type { ProjectWorkspaceStore } from '../../services/project-workspace.store';
import type { ProjectsService } from '../../services/projects.service';
import { inspectModelingYaml } from '../../utils/modeling-yaml-safety';
import { isLargeOpenApiImport } from '../../utils/openapi-import-size.util';
import type { LinterSeverityFilter } from '../../utils/lint/core/project-lint-display.util';
import { focusLintField } from '../../utils/lint/core/project-lint-field-focus.util';
import {
  type ModelingLintFocusTarget,
  resolveModelingLintFocusTarget,
} from '../../utils/lint/navigation/project-modeling-lint-navigation.util';
import type { ProjectStepLintFocusBridge } from '../../utils/lint/bridge/project-step-lint-focus.bridge';
import { scheduleSyncProjectCurrentStep } from '../../utils/project-current-step.util';
import {
  applyCodeEditorYaml,
  bootstrapSessionAfterPageHydrate,
  mergeInfoWithLatestProjectState,
  pickStudioExtensionSnapshots,
  type ProjectSpecPersistSaved,
  type StudioExtensionSnapshots,
} from '../../utils/project-spec-persist.util';
import {
  fetchProjectWorkspaceBundle$,
  rememberProjectWorkspaceBundle,
  tryReadWarmProjectWorkspace,
  type ProjectWorkspaceBundle,
} from '../../utils/load-project-workspace.util';
import type { ModelingEditorKind } from './project-modeling-detail-modal.util';
import type { ModelingExplorerHost } from './project-modeling-explorer.util';
import {
  applyModelingDeepLink,
  reconcileRouteSelectionsAfterPathsChange,
} from './project-modeling-explorer.util';
import { extractNativeModelingSchemas } from './project-modeling-persist.util';
import { commitModelingEdit } from './project-modeling-edit.util';
import { reconcileLoadedModelingSchemas } from './project-modeling-reconcile.util';

export type ModelingSessionHost = {
  loading: WritableSignal<boolean>;
  modelingSafetyMessage: WritableSignal<string | null>;
  selectedEndpointSchema: () => ModelingEndpointSchemaDoc | null;
  loadIsLarge: WritableSignal<boolean>;
  project: WritableSignal<Project | null>;
  specVersion: WritableSignal<string>;
  pathsSnapshot: WritableSignal<Record<string, unknown>>;
  tagsSnapshot: WritableSignal<{ name: string; description?: string }[] | undefined>;
  documentTagSnapshot: WritableSignal<string | undefined>;
  componentsSnapshot: WritableSignal<Record<string, unknown>>;
  infoSnapshot: WritableSignal<OpenApiInfoForm>;
  needsSnapshot: WritableSignal<OpenApiNeedsForm | null>;
  endpointsSnapshot: WritableSignal<OpenApiEndpointsDoc | null>;
  securitySnapshot: WritableSignal<OpenApiSecurityForm>;
  modelingParameters: WritableSignal<ModelingParametersDoc>;
  modelingRequestBodies: WritableSignal<ModelingEndpointSchemasDoc>;
  modelingResponses: WritableSignal<ModelingEndpointSchemasDoc>;
  passthroughSchemas: WritableSignal<Record<string, unknown>>;
  models: WritableSignal<ModelingModel[]>;
  selectedModelId: WritableSignal<string | null>;
  selectedFieldId: WritableSignal<string | null>;
  selectedRequestBodyKey: WritableSignal<string | null>;
  selectedResponseKey: WritableSignal<string | null>;
  activeExplorerSection: WritableSignal<string | null>;
  explorerFolderOpen: ModelingExplorerHost['explorerFolderOpen'];
  editorKind: WritableSignal<ModelingEditorKind>;
  studioExtensions: WritableSignal<StudioExtensionSnapshots>;
  formRevision: WritableSignal<number>;
  saveRevision: WritableSignal<number>;
  activeTab: WritableSignal<'form' | 'code' | 'assistant'>;
  middleTab: WritableSignal<'schema' | 'example'>;
  lintHighlight: WritableSignal<{ fieldId: string; severity: LinterSeverityFilter } | null>;
  modelingHost: ModelingExplorerHost;
  destroyRef: DestroyRef;
  projectsService: ProjectsService;
  specSession: ProjectSpecSessionService;
  workspaceStore: ProjectWorkspaceStore;
  toast: ToastService;
  router: Router;
  lintBadge: ProjectLintBadgeService;
  getProjectId: () => string;
  getDeepLinkQuery: () => { focus: string | null; endpoint: string | null; ref: string | null };
  getAutoSaveEnabled: () => boolean;
  setAutoSaveEnabled: (value: boolean) => void;
  setAllowFormSessionExport: (value: boolean) => void;
  getAllowFormSessionExport: () => boolean;
  selectModel: (id: string) => void;
  closeDetailModal: () => void;
  buildExportYaml: () => string;
  buildCurrentYaml: () => string;
  markHydrated: () => void;
  enqueuePersist: () => void;
  getLintFocus: () => ProjectStepLintFocusBridge;
  getLintFocusTimer: () => ReturnType<typeof setTimeout> | null;
  setLintFocusTimer: (timer: ReturnType<typeof setTimeout> | null) => void;
};

/** Same-route project switches reuse the Angular component; the leave guard flushes first. */
export function bindModelingProjectChanges(
  host: ModelingSessionHost,
  route: ActivatedRoute,
  setProjectId: (projectId: string) => void,
): void {
  route.paramMap.pipe(takeUntilDestroyed(host.destroyRef)).subscribe((params) => {
    const projectId = params.get('projectId');
    if (!projectId || projectId === host.getProjectId()) return;
    host.specSession.releaseModelingDocument(host.getProjectId());
    setProjectId(projectId);
    loadModelingProject(host, projectId);
  });
}

export function loadModelingProject(host: ModelingSessionHost, projectId: string): void {
  const warm = tryReadWarmProjectWorkspace(projectId, host.specSession, host.workspaceStore);
  host.loading.set(!warm);
  host.loadIsLarge.set(false);
  host.setAutoSaveEnabled(false);

  const source$ = warm
    ? of(warm)
    : fetchProjectWorkspaceBundle$(
        projectId,
        host.projectsService,
        host.specSession,
        host.workspaceStore,
      ).pipe(
        catchError(() => {
          if (host.getProjectId() !== projectId) return EMPTY;
          host.loading.set(false);
          host.toast.show('Could not load project.', { variant: 'danger' });
          void host.router.navigate(['/workspace/projects']);
          return EMPTY;
        }),
      );

  source$.pipe(takeUntilDestroyed(host.destroyRef)).subscribe((bundle) => {
    if (host.getProjectId() === projectId) applyModelingWorkspaceBundle(host, bundle);
  });
}

export function applyModelingWorkspaceBundle(
  host: ModelingSessionHost,
  bundle: ProjectWorkspaceBundle,
): void {
  const project = bundle.project;
  const content = bundle.hydrateContent;
  const loaded = bundle.snapshots;
  const safety = inspectModelingYaml(content);
  host.modelingSafetyMessage.set(safety.message);
  host.project.set(project);
  scheduleSyncProjectCurrentStep(
    host.destroyRef,
    host.projectsService,
    project,
    'modeling',
    (synced) => {
      if (host.getProjectId() !== project.id) return;
      host.project.set(synced);
      host.workspaceStore.patchProject(synced);
    },
  );
  host.loadIsLarge.set(isLargeOpenApiImport(content));
  host.specVersion.set(loaded.specVersion);
  host.pathsSnapshot.set(loaded.specExtras.paths);
  host.tagsSnapshot.set(loaded.specExtras.tags);
  host.documentTagSnapshot.set(loaded.specExtras.documentTag);
  host.componentsSnapshot.set(loaded.specExtras.components);
  host.infoSnapshot.set(mergeInfoWithLatestProjectState(project, safety.safe ? content : ''));
  host.needsSnapshot.set(loaded.needs);
  host.endpointsSnapshot.set(loaded.endpoints);
  host.securitySnapshot.set(parseSecurityFromOpenApiYaml(safety.safe ? content : ''));
  host.modelingParameters.set(loaded.modelingParameters);
  host.studioExtensions.set(pickStudioExtensionSnapshots(loaded));

  const reconciled = reconcileLoadedModelingSchemas(
    extractNativeModelingSchemas(content, loaded.specExtras.components, loaded.specVersion),
    loaded.modelingRequestBodies,
    loaded.modelingResponses,
    loaded.specExtras.paths,
    safety.readOnlySchemaNames,
  );
  host.passthroughSchemas.set(reconciled.passthroughSchemas);
  host.models.set(reconciled.models);
  host.modelingRequestBodies.set(reconciled.requestBodies);
  host.modelingResponses.set(reconciled.responses);
  host.selectedModelId.set(null);
  host.selectedFieldId.set(null);
  host.activeExplorerSection.set(null);
  host.explorerFolderOpen.update((state) => ({ ...state, models: true }));
  if (reconciled.models.length > 0) {
    host.selectModel(reconciled.models[0].id);
  }

  applyModelingDeepLink(host.modelingHost, host.getDeepLinkQuery());

  host.setAllowFormSessionExport(false);
  bootstrapSessionAfterPageHydrate(
    host.specSession,
    host.getProjectId(),
    content,
    host.buildExportYaml(),
    host.buildCurrentYaml(),
  );
  rememberProjectWorkspaceBundle(
    host.getProjectId(),
    project,
    content,
    loaded,
    host.specSession,
    host.workspaceStore,
  );

  host.markHydrated();
  host.setAutoSaveEnabled(true);
  host.loading.set(false);
  host.lintBadge.refresh(host.getProjectId(), host.destroyRef);
  host.getLintFocus().applyPendingFocusOnLanding();
}

export function applyModelingYamlEditorText(host: ModelingSessionHost, text: string): boolean {
  const safety = inspectModelingYaml(text);
  if (!safety.safe) {
    host.toast.show(
      safety.message ?? 'Cannot safely edit this YAML. Use Code Editor to correct it.',
      { variant: 'danger' },
    );
    return false;
  }
  host.modelingSafetyMessage.set(null);
  const applied = applyExportYamlToSpecState(text, {
    needs: host.needsSnapshot(),
    endpoints: host.endpointsSnapshot(),
    modelingRequestBodies: host.modelingRequestBodies(),
    modelingResponses: host.modelingResponses(),
    modelingParameters: host.modelingParameters(),
  });
  if (!applied.ok) {
    return false;
  }

  host.specVersion.set(applied.snapshots.specVersion);
  host.pathsSnapshot.set(applied.snapshots.specExtras.paths);
  host.tagsSnapshot.set(applied.snapshots.specExtras.tags);
  host.documentTagSnapshot.set(applied.snapshots.specExtras.documentTag);
  host.componentsSnapshot.set(applied.snapshots.specExtras.components);
  host.infoSnapshot.set(applied.info);

  const reconciled = reconcileLoadedModelingSchemas(
    extractNativeModelingSchemas(
      text,
      applied.snapshots.specExtras.components,
      applied.snapshots.specVersion,
    ),
    host.modelingRequestBodies(),
    host.modelingResponses(),
    applied.snapshots.specExtras.paths,
    safety.readOnlySchemaNames,
  );
  host.passthroughSchemas.set(reconciled.passthroughSchemas);
  host.models.set(reconciled.models);
  host.modelingRequestBodies.set(reconciled.requestBodies);
  host.modelingResponses.set(reconciled.responses);
  reconcileRouteSelectionsAfterPathsChange(host.modelingHost);

  const models = reconciled.models;
  if (models.length > 0 && !models.some((model) => model.id === host.selectedModelId())) {
    host.selectModel(models[0].id);
  } else if (models.length === 0) {
    host.selectedModelId.set(null);
    host.selectedFieldId.set(null);
  }

  host.closeDetailModal();

  host.setAllowFormSessionExport(false);
  host.formRevision.update((revision) => revision + 1);
  host.saveRevision.update((revision) => revision + 1);

  const yaml = host.buildCurrentYaml();
  applyCodeEditorYaml(host.specSession, host.getProjectId(), text, yaml);
  if (host.getAutoSaveEnabled()) {
    host.enqueuePersist();
  }
  return true;
}

export function syncModelingSessionFromForm(
  host: ModelingSessionHost,
  intent?: ModelingEditContext,
): boolean {
  if (
    !host.getAutoSaveEnabled() ||
    host.loading() ||
    !host.getAllowFormSessionExport() ||
    host.modelingSafetyMessage()
  )
    return false;
  if (host.models().some((model) => !model.name.trim())) return false;
  const kind = host.editorKind();
  if ((kind === 'requestBody' || kind === 'response') && host.selectedEndpointSchema()?.unsupported)
    return false;
  const context: ModelingEditContext =
    kind === 'requestBody' || kind === 'response'
      ? {
          kind,
          key: kind === 'requestBody' ? host.selectedRequestBodyKey() : host.selectedResponseKey(),
        }
      : kind === 'model' && intent?.kind === 'model'
        ? intent
        : { kind };
  const entry = host.specSession.get(host.getProjectId());
  if (!entry) return false;
  let candidate: OpenApiDocument | null;
  try {
    candidate = projectModelingEdit({
      document: entry.doc,
      context,
      models: host.models(),
      selectedModelId: host.selectedModelId(),
      passthroughSchemas: host.passthroughSchemas(),
      endpointSchema: host.selectedEndpointSchema(),
      requestBodies: host.modelingRequestBodies(),
      responses: host.modelingResponses(),
      parameters: host.modelingParameters(),
    });
  } catch {
    host.toast.show(
      'Cannot safely project this contract in Modeling. Its content is preserved. Use Code Editor to correct unsupported values or reduce its complexity.',
      { variant: 'danger' },
    );
    return false;
  }
  if (!candidate) return false;
  const committed = commitModelingEdit(
    host.specSession,
    host.getProjectId(),
    candidate,
    '',
    context,
    (message) => host.toast.show(message, { variant: 'danger' }),
  );
  if (committed) {
    const entry = host.specSession.get(host.getProjectId());
    if (entry) {
      const extras = entry.doc['swagger']
        ? parseOpenApiSpecExtras(entry.exportYaml)
        : { paths: entry.doc.paths, components: entry.doc.components ?? {} };
      if (kind === 'model') {
        host.componentsSnapshot.set(extras.components);
        const schemas = extras.components['schemas'];
        if (schemas && typeof schemas === 'object')
          host.passthroughSchemas.set(
            Object.fromEntries(
              Object.keys(host.passthroughSchemas())
                .filter((name) => Object.hasOwn(schemas, name))
                .map((name) => [name, (schemas as Record<string, unknown>)[name]]),
            ),
          );
      } else if (kind === 'requestBody' || kind === 'response')
        host.pathsSnapshot.set(extras.paths);
    }
  }
  return committed;
}

export function applyPersistedModelingSpec(
  host: ModelingSessionHost,
  saved: ProjectSpecPersistSaved,
): void {
  host.infoSnapshot.set(saved.info);
  host.needsSnapshot.set(saved.snapshots.needs);
  host.endpointsSnapshot.set(saved.snapshots.endpoints);
  host.modelingRequestBodies.set(saved.snapshots.modelingRequestBodies);
  host.modelingResponses.set(saved.snapshots.modelingResponses);
  host.modelingParameters.set(saved.snapshots.modelingParameters);
  host.studioExtensions.set(pickStudioExtensionSnapshots(saved.snapshots));
  host.pathsSnapshot.set(saved.snapshots.specExtras.paths);
  host.tagsSnapshot.set(saved.snapshots.specExtras.tags);
  host.documentTagSnapshot.set(saved.snapshots.specExtras.documentTag);
  host.componentsSnapshot.set(saved.snapshots.specExtras.components);
  host.project.set({
    ...saved.project,
    currentStep: 'modeling',
  });
}

export function applyModelingLintFocus(
  host: ModelingSessionHost,
  diagnostic: ProjectLintDiagnosticResponse | undefined,
  severity: LinterSeverityFilter,
  onSuccess?: () => void,
): void {
  if (!diagnostic) {
    return;
  }

  if (host.activeTab() !== 'form') {
    host.activeTab.set('form');
  }

  const target = resolveModelingLintFocus(diagnostic, host.models());
  if (!target) {
    return;
  }

  host.selectModel(target.modelId);
  host.middleTab.set('schema');
  if (target.modelingFieldTreeId) {
    host.selectedFieldId.set(target.modelingFieldTreeId);
  }

  focusLintField(
    target.fieldId,
    severity,
    (highlight) => host.lintHighlight.set(highlight),
    () => host.getLintFocusTimer(),
    (timer) => host.setLintFocusTimer(timer),
    onSuccess,
  );
}

function resolveModelingLintFocus(
  diagnostic: ProjectLintDiagnosticResponse | undefined,
  models: ModelingModel[],
): ModelingLintFocusTarget | null {
  if (!diagnostic) {
    return null;
  }
  return resolveModelingLintFocusTarget(diagnostic, models);
}
