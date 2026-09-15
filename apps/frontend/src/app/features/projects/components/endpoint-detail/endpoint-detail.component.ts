import { NgClass } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  ButtonComponent,
  ModalBodyComponent,
  ModalComponent,
  ModalFooterComponent,
  ModalHeaderComponent,
} from '@apiora/angular-ui';

import {
  type ApiEndpointForm,
  type EndpointErrorHttpRow,
  type EndpointErrorMappingRow,
  type EndpointErrorStyle,
  type EndpointParamKind,
  type EndpointParamRow,
  type EndpointParamType,
  defaultResponseCodeForMethod,
  endpointKeyFromParts,
  getModelingRequestBodySchema,
  getModelingResponseSchema,
  isModelingEndpointSchemaDocEmpty,
  methodBadgeClass,
  methodUsesRequestBody,
  modelingEndpointSchemaLabel,
  type ModelingEndpointSchemaDoc,
  type ModelingEndpointSchemasDoc,
  type ModelingParameter,
  type ModelingParameterLocation,
} from '@apiora/studio-spec';
import { buildLintControlClass } from '../../utils/lint/core/project-lint-control.util';
import type { LinterSeverityFilter } from '../../utils/lint/core/project-lint-display.util';

export type EndpointDetailTab = 'infos' | 'params' | 'io' | 'errors';
type ErrorsAccordion = 'format' | 'http' | 'mapping';
type ParamsAccordion = EndpointParamKind;
type IoAccordion = 'inputs' | 'outputs';

type IoViewMode = 'no-route' | 'no-body-method' | 'empty' | 'table';

@Component({
  selector: 'app-endpoint-detail',
  standalone: true,
  imports: [
    FormsModule,
    NgClass,
    RouterLink,
    ModalComponent,
    ModalHeaderComponent,
    ModalBodyComponent,
    ModalFooterComponent,
    ButtonComponent,
  ],
  templateUrl: './endpoint-detail.component.html',
  styleUrl: './endpoint-detail.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EndpointDetailComponent {
  readonly endpoint = input<ApiEndpointForm | null>(null);
  readonly httpBase = input('');
  readonly projectId = input('');
  readonly modelingRequestBodies = input<ModelingEndpointSchemasDoc | null>(null);
  readonly modelingResponses = input<ModelingEndpointSchemasDoc | null>(null);
  readonly modelingParameters = input<ModelingParameter[]>([]);
  readonly activeTab = input<EndpointDetailTab>('infos');
  readonly lintHighlight = input<{
    fieldId: string;
    severity: LinterSeverityFilter;
  } | null>(null);

  readonly tabChange = output<EndpointDetailTab>();
  readonly endpointChange = output<ApiEndpointForm>();

  protected readonly paramKindOrder: EndpointParamKind[] = ['headers', 'path', 'query'];

  protected readonly paramsAccordion = signal<Record<ParamsAccordion, boolean>>({
    headers: false,
    path: false,
    query: false,
  });
  protected readonly ioAccordion = signal<Record<IoAccordion, boolean>>({
    inputs: false,
    outputs: false,
  });
  protected readonly errorsAccordion = signal<Record<ErrorsAccordion, boolean>>({
    format: false,
    http: false,
    mapping: false,
  });
  protected readonly paramPickerOpen = signal(false);
  protected readonly paramPickerKind = signal<EndpointParamKind | null>(null);
  protected readonly paramPickerSearch = signal('');

  protected readonly uriPreview = computed(() => {
    const ep = this.endpoint();
    if (!ep) {
      return '';
    }
    return buildEndpointUriPreview(this.httpBase(), ep);
  });

  protected readonly ioInputView = computed(() => {
    const ep = this.endpoint();
    if (!ep || !ep.path.trim()) {
      return { mode: 'no-route' as IoViewMode };
    }
    if (!methodUsesRequestBody(ep.method)) {
      return { mode: 'no-body-method' as IoViewMode, method: ep.method };
    }
    const epKey = endpointKeyFromParts(ep.method, ep.path);
    const bodiesDoc = this.modelingRequestBodies();
    const doc = bodiesDoc ? getModelingRequestBodySchema(bodiesDoc, epKey) : null;
    if (!doc || isModelingEndpointSchemaDocEmpty(doc)) {
      return { mode: 'empty' as IoViewMode, epKey };
    }
    return {
      mode: 'table' as IoViewMode,
      epKey,
      doc,
      label: modelingEndpointSchemaLabel(doc),
    };
  });

  protected readonly ioOutputView = computed(() => {
    const ep = this.endpoint();
    if (!ep || !ep.path.trim()) {
      return { mode: 'no-route' as IoViewMode };
    }
    const epKey = endpointKeyFromParts(ep.method, ep.path);
    const responsesDoc = this.modelingResponses();
    const doc = responsesDoc ? getModelingResponseSchema(responsesDoc, epKey) : null;
    if (!doc || isModelingEndpointSchemaDocEmpty(doc)) {
      return { mode: 'empty' as IoViewMode, epKey };
    }
    return {
      mode: 'table' as IoViewMode,
      epKey,
      doc,
      label: modelingEndpointSchemaLabel(doc),
      httpCode: defaultResponseCodeForMethod(ep.method),
    };
  });

  protected readonly filteredPickerParameters = computed(() => {
    const kind = this.paramPickerKind();
    if (!kind) {
      return [];
    }
    const location = paramKindToModelingLocation(kind);
    const query = this.paramPickerSearch().trim().toLowerCase();
    return this.modelingParameters().filter((param) => {
      if (param.in !== location || !param.name.trim()) {
        return false;
      }
      if (!query) {
        return true;
      }
      return (
        param.name.toLowerCase().includes(query) ||
        param.type.toLowerCase().includes(query) ||
        param.description.toLowerCase().includes(query)
      );
    });
  });

  protected paramRows(kind: EndpointParamKind): EndpointParamRow[] {
    return this.endpoint()?.params[kind] ?? [];
  }

  protected paramKindLabel(kind: EndpointParamKind): string {
    if (kind === 'headers') {
      return 'Headers';
    }
    if (kind === 'path') {
      return 'Path params';
    }
    return 'Query params';
  }

  protected methodClass(method: string): string {
    return methodBadgeClass(method);
  }

  protected fieldDomId(
    suffix: 'summary' | 'description' | 'operationId' | 'tag',
  ): string {
    const endpointId = this.endpoint()?.id;
    if (!endpointId) {
      return `endpoint-unknown-${suffix}`;
    }

    return `endpoint-${endpointId}-${suffix}`;
  }

  protected lintControlClass(
    suffix: 'summary' | 'description' | 'operationId' | 'tag',
  ): string {
    return buildLintControlClass(this.fieldDomId(suffix), this.lintHighlight(), 'endpoint-detail');
  }

  protected modelingLinkQuery(
    focus: 'requestBody' | 'response' | 'model',
    epKey?: string,
    ref?: string,
  ): Record<string, string> {
    const params: Record<string, string> = { focus };
    if (epKey) {
      params['endpoint'] = epKey;
    }
    if (ref) {
      params['ref'] = ref;
    }
    return params;
  }

  protected ioModelingQuery(
    kind: 'requestBody' | 'response',
    epKey: string,
    doc: ModelingEndpointSchemaDoc,
  ): Record<string, string> {
    const ref = doc.sourceMode === 'ref' ? doc.schemaRef.trim() : '';
    if (ref) {
      return this.modelingLinkQuery('model', epKey, ref);
    }
    return this.modelingLinkQuery(kind === 'requestBody' ? 'requestBody' : 'response', epKey);
  }

  protected pathsStepLink(): string[] {
    const id = this.projectId();
    return id ? ['/workspace/projects', id, 'paths'] : ['/workspace/projects'];
  }

  protected modelingStepLink(): string[] {
    const id = this.projectId();
    return id ? ['/workspace/projects', id, 'modeling'] : ['/workspace/projects'];
  }

  protected toggleParamsAccordion(kind: ParamsAccordion): void {
    this.paramsAccordion.update((state) => ({
      ...state,
      [kind]: !state[kind],
    }));
  }

  protected toggleIoAccordion(kind: IoAccordion): void {
    this.ioAccordion.update((state) => ({
      ...state,
      [kind]: !state[kind],
    }));
  }

  protected toggleErrorsAccordion(kind: ErrorsAccordion): void {
    this.errorsAccordion.update((state) => ({
      ...state,
      [kind]: !state[kind],
    }));
  }

  protected isParamsOpen(kind: ParamsAccordion): boolean {
    return this.paramsAccordion()[kind];
  }

  protected isIoOpen(kind: IoAccordion): boolean {
    return this.ioAccordion()[kind];
  }

  protected isErrorsOpen(kind: ErrorsAccordion): boolean {
    return this.errorsAccordion()[kind];
  }

  protected isLinkedParamRow(row: EndpointParamRow): boolean {
    return !!row.modelingParameterId;
  }

  protected isParamRequiredReadonly(kind: EndpointParamKind): boolean {
    return kind === 'path' || kind === 'query';
  }

  protected paramRequiredValue(kind: EndpointParamKind, row: EndpointParamRow): boolean {
    if (kind === 'path') {
      return true;
    }
    if (kind === 'query') {
      return false;
    }
    return !!row.required;
  }

  protected paramRequiredLabel(kind: EndpointParamKind, row: EndpointParamRow): string {
    return this.paramRequiredValue(kind, row) ? 'yes' : 'no';
  }

  protected toggleDeprecated(): void {
    const ep = this.endpoint();
    if (!ep) {
      return;
    }
    this.emitChange({ ...ep, deprecated: !ep.deprecated });
  }

  protected patchInfo(
    patch: Partial<Pick<ApiEndpointForm, 'action' | 'description' | 'operationId' | 'tag'>>,
  ): void {
    const ep = this.endpoint();
    if (!ep) {
      return;
    }
    this.emitChange({ ...ep, ...patch });
  }

  protected patchErrors(patch: Partial<ApiEndpointForm['errors']>): void {
    const ep = this.endpoint();
    if (!ep) {
      return;
    }
    this.emitChange({ ...ep, errors: { ...ep.errors, ...patch } });
  }

  protected openParamPicker(kind: EndpointParamKind): void {
    this.paramPickerKind.set(kind);
    this.paramPickerSearch.set('');
    this.paramPickerOpen.set(true);
  }

  protected closeParamPicker(): void {
    this.paramPickerOpen.set(false);
    this.paramPickerKind.set(null);
    this.paramPickerSearch.set('');
  }

  protected selectParamFromPicker(param: ModelingParameter): void {
    const ep = this.endpoint();
    const kind = this.paramPickerKind();
    if (!ep || !kind) {
      return;
    }

    const duplicate = ep.params[kind].some((row) => row.modelingParameterId === param.id);
    if (duplicate) {
      return;
    }

    const row: EndpointParamRow = {
      name: param.name,
      type: coerceParamType(param.type),
      required: kind === 'path' ? true : kind === 'query' ? false : param.required,
      description: param.description,
      modelingParameterId: param.id,
    };

    this.emitChange({
      ...ep,
      params: {
        ...ep.params,
        [kind]: [...ep.params[kind], row],
      },
    });
    this.closeParamPicker();
  }

  protected addParamRow(kind: EndpointParamKind): void {
    const ep = this.endpoint();
    if (!ep) {
      return;
    }
    const row: EndpointParamRow = {
      name: '',
      type: 'string',
      required: kind === 'path',
      description: '',
    };
    this.emitChange({
      ...ep,
      params: {
        ...ep.params,
        [kind]: [...ep.params[kind], row],
      },
    });
  }

  protected updateParamRow(
    kind: EndpointParamKind,
    index: number,
    patch: Partial<EndpointParamRow> & { type?: string },
  ): void {
    const ep = this.endpoint();
    if (!ep) {
      return;
    }
    const normalized: Partial<EndpointParamRow> = { ...patch };
    if (patch.type != null) {
      normalized.type = coerceParamType(patch.type);
    }
    const rows = ep.params[kind].map((row, i) => {
      if (i !== index) {
        return row;
      }
      const merged = { ...row, ...normalized };
      if (kind === 'path') {
        merged.required = true;
      }
      if (kind === 'query') {
        merged.required = false;
      }
      return merged;
    });
    this.emitChange({
      ...ep,
      params: { ...ep.params, [kind]: rows },
    });
  }

  protected removeParamRow(kind: EndpointParamKind, index: number): void {
    const ep = this.endpoint();
    if (!ep) {
      return;
    }
    this.emitChange({
      ...ep,
      params: {
        ...ep.params,
        [kind]: ep.params[kind].filter((_, i) => i !== index),
      },
    });
  }

  protected patchErrorsStyle(value: string): void {
    const style: EndpointErrorStyle = value === 'custom' ? 'custom' : 'rfc7807';
    this.patchErrors({ style });
  }

  protected addErrorsHttpRow(): void {
    const ep = this.endpoint();
    if (!ep) {
      return;
    }
    const row: EndpointErrorHttpRow = { code: '', meaning: '' };
    this.patchErrors({ http: [...ep.errors.http, row] });
  }

  protected updateErrorsHttpRow(index: number, patch: Partial<EndpointErrorHttpRow>): void {
    const ep = this.endpoint();
    if (!ep) {
      return;
    }
    const http = ep.errors.http.map((row, i) => (i === index ? { ...row, ...patch } : row));
    this.patchErrors({ http });
  }

  protected removeErrorsHttpRow(index: number): void {
    const ep = this.endpoint();
    if (!ep) {
      return;
    }
    this.patchErrors({
      http: ep.errors.http.filter((_, i) => i !== index),
    });
  }

  protected addErrorsMappingRow(): void {
    const ep = this.endpoint();
    if (!ep) {
      return;
    }
    const row: EndpointErrorMappingRow = {
      businessCode: '',
      http: '',
      message: '',
    };
    this.patchErrors({ mapping: [...ep.errors.mapping, row] });
  }

  protected updateErrorsMappingRow(index: number, patch: Partial<EndpointErrorMappingRow>): void {
    const ep = this.endpoint();
    if (!ep) {
      return;
    }
    const mapping = ep.errors.mapping.map((row, i) => (i === index ? { ...row, ...patch } : row));
    this.patchErrors({ mapping });
  }

  protected removeErrorsMappingRow(index: number): void {
    const ep = this.endpoint();
    if (!ep) {
      return;
    }
    this.patchErrors({
      mapping: ep.errors.mapping.filter((_, i) => i !== index),
    });
  }

  private emitChange(endpoint: ApiEndpointForm): void {
    this.endpointChange.emit(endpoint);
  }
}

function paramKindToModelingLocation(kind: EndpointParamKind): ModelingParameterLocation {
  if (kind === 'headers') {
    return 'header';
  }
  if (kind === 'path') {
    return 'path';
  }
  return 'query';
}

function coerceParamType(value: string): EndpointParamType {
  if (value === 'number' || value === 'integer' || value === 'boolean') {
    return value;
  }
  return 'string';
}

function getPathTemplateParamNames(path: string): string[] {
  const names: string[] = [];
  const re = /\{([^}]+)\}/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(path))) {
    const name = match[1]?.trim();
    if (name) {
      names.push(name);
    }
  }
  return names;
}

function buildEndpointUriPreview(httpBase: string, ep: ApiEndpointForm): string {
  const base = httpBase.trim().replace(/\/+$/, '') || 'https://api.example.com/v1';
  let path = ep.path.trim() || '/';
  if (!path.startsWith('/')) {
    path = `/${path}`;
  }
  let url = `${base}${path}`;

  const pathNamesInRoute = getPathTemplateParamNames(ep.path);
  for (const row of ep.params.path) {
    const name = row.name.trim();
    if (!name || pathNamesInRoute.includes(name) || url.includes(`{${name}}`)) {
      continue;
    }
    url += `/{${name}}`;
  }

  const queryNames = ep.params.query.map((row) => row.name.trim()).filter(Boolean);
  if (queryNames.length > 0) {
    url += `?${queryNames.map(encodeURIComponent).join('&')}`;
  }

  return url;
}
