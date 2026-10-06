import { NgClass } from '@angular/common';
import { HorizontalUriScrollComponent } from '../horizontal-uri-scroll/horizontal-uri-scroll.component';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  ModalBodyComponent,
  ModalComponent,
  ModalHeaderComponent,
} from '@apiora/angular-ui';

import {
  type ApiEndpointForm,
  type EndpointErrorHttpRow,
  type EndpointParamKind,
  type EndpointParamRow,
  type EndpointParamType,
  endpointKeyFromParts,
  extractPathTemplateParamNames,
  getModelingRequestBodySchema,
  getModelingResponseSchema,
  isModelingEndpointSchemaDocEmpty,
  methodBadgeClass,
  methodUsesRequestBody,
  addEndpointErrorHttpRow,
  listEndpointErrorHttpRows,
  modelingEndpointSchemaLabel,
  removeEndpointErrorHttpRow,
  resolveEndpointErrorRowSchemaRef,
  resolveEndpointSuccessHttpCode,
  schemaRefSegment,
  setEndpointSuccessHttpCode,
  updateEndpointErrorHttpRow,
  updateEndpointErrorHttpRowSchemaRef,
  httpErrorStatusOptionsForCode,
  httpStatusOptionsForCode,
  type ModelingEndpointSchemaDoc,
  type ModelingEndpointSchemasDoc,
  type ModelingParameter,
  type ModelingParameterLocation,
} from '@apiora/studio-spec';
import { buildLintControlClass } from '../../utils/lint/core/project-lint-control.util';
import type { LinterSeverityFilter } from '../../utils/lint/core/project-lint-display.util';

export type EndpointDetailTab = 'infos' | 'params' | 'io' | 'errors';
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
    HorizontalUriScrollComponent,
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
  /** Component schemas available as shared error models (`#/components/schemas/…`). */
  readonly availableErrorModels = input<ReadonlyArray<{ name: string; ref: string }>>([]);
  /** Existing operation tags offered as suggestions in the Tag field. */
  readonly availableTags = input<string[]>([]);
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
  protected readonly paramPickerOpen = signal(false);
  protected readonly paramPickerKind = signal<EndpointParamKind | null>(null);
  protected readonly paramPickerSearch = signal('');

  private readonly errorsTableScrollRef = viewChild<ElementRef<HTMLElement>>('errorsTableScroll');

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
    const httpCode = resolveEndpointSuccessHttpCode(ep);
    return {
      mode: 'table' as IoViewMode,
      epKey,
      doc,
      label: modelingEndpointSchemaLabel(doc),
      httpCode,
    };
  });

  protected readonly errorModelOptions = computed(() => {
    const options = [...this.availableErrorModels()];
    const ep = this.endpoint();
    if (!ep) {
      return options;
    }
    const refs = new Set(
      [
        ep.errors.schemaRef.trim(),
        ...listEndpointErrorHttpRows(ep).map((row) =>
          resolveEndpointErrorRowSchemaRef(ep, row),
        ),
      ].filter(Boolean),
    );
    for (const current of refs) {
      if (!options.some((entry) => entry.ref === current)) {
        const name = schemaRefSegment(current) || current;
        options.push({ name, ref: current });
      }
    }
    return options.sort((left, right) =>
      left.name.localeCompare(right.name, undefined, { sensitivity: 'base' }),
    );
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

  protected readonly tagSuggestionsOpen = signal(false);
  protected readonly tagHighlightIndex = signal(0);

  protected readonly filteredTagSuggestions = computed(() => {
    const query = (this.endpoint()?.tag ?? '').trim().toLowerCase();
    const tags = this.availableTags();
    if (!query) {
      return tags;
    }
    return tags.filter((tag) => tag.toLowerCase().includes(query));
  });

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

  protected tagSuggestionsListId(): string {
    return `${this.fieldDomId('tag')}-suggestions`;
  }

  protected openTagSuggestions(): void {
    if (this.availableTags().length === 0) {
      return;
    }
    this.tagSuggestionsOpen.set(true);
    this.tagHighlightIndex.set(0);
  }

  protected onTagInput(value: string): void {
    this.patchInfo({ tag: value });
    this.tagSuggestionsOpen.set(this.availableTags().length > 0);
    this.tagHighlightIndex.set(0);
  }

  protected onTagBlur(): void {
    // Delay so a suggestion click (mousedown) can apply before the panel closes.
    window.setTimeout(() => this.tagSuggestionsOpen.set(false), 120);
  }

  protected onTagKeydown(event: KeyboardEvent): void {
    if (!this.tagSuggestionsOpen()) {
      if (event.key === 'ArrowDown' && this.availableTags().length > 0) {
        event.preventDefault();
        this.openTagSuggestions();
      }
      return;
    }

    const options = this.filteredTagSuggestions();
    if (options.length === 0) {
      return;
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.tagHighlightIndex.update((index) => (index + 1) % options.length);
      return;
    }

    if (event.key === 'ArrowUp') {
      event.preventDefault();
      this.tagHighlightIndex.update((index) => (index - 1 + options.length) % options.length);
      return;
    }

    if (event.key === 'Enter') {
      const selected = options[this.tagHighlightIndex()];
      if (selected) {
        event.preventDefault();
        this.selectTagSuggestion(selected);
      }
      return;
    }

    if (event.key === 'Escape') {
      event.preventDefault();
      this.tagSuggestionsOpen.set(false);
    }
  }

  protected selectTagSuggestion(tag: string, event?: MouseEvent): void {
    event?.preventDefault();
    this.patchInfo({ tag });
    this.tagSuggestionsOpen.set(false);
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

  protected isParamsOpen(kind: ParamsAccordion): boolean {
    return this.paramsAccordion()[kind];
  }

  protected isIoOpen(kind: IoAccordion): boolean {
    return this.ioAccordion()[kind];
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

  protected patchSuccessHttpCode(httpCode: string): void {
    const ep = this.endpoint();
    if (!ep) {
      return;
    }
    this.emitChange(setEndpointSuccessHttpCode(ep, httpCode));
  }

  protected successStatusOptions(httpCode: string) {
    return httpStatusOptionsForCode(httpCode);
  }

  protected errorHttpRows() {
    const ep = this.endpoint();
    if (!ep) {
      return [];
    }
    return listEndpointErrorHttpRows(ep);
  }

  protected errorStatusOptions(httpCode: string, index: number) {
    const used = new Set(
      this.errorHttpRows()
        .filter((_, rowIndex) => rowIndex !== index)
        .map((row) => row.code),
    );
    return httpErrorStatusOptionsForCode(httpCode).filter(
      (option) => option.code === httpCode || !used.has(option.code),
    );
  }

  protected addErrorRow(): void {
    const ep = this.endpoint();
    if (!ep) {
      return;
    }
    const next = addEndpointErrorHttpRow(ep);
    if (next === ep) {
      return;
    }
    this.emitChange(next);
    this.scrollLastErrorRowIntoView(next.errors.http.length - 1);
  }

  private scrollLastErrorRowIntoView(index: number): void {
    if (index < 0) {
      return;
    }
    queueMicrotask(() => {
      requestAnimationFrame(() => {
        const scroller = this.errorsTableScrollRef()?.nativeElement;
        scroller?.scrollTo({ top: scroller.scrollHeight, behavior: 'smooth' });
        const select = document.getElementById(`endpoint-error-row-${index}-code`);
        if (select instanceof HTMLSelectElement) {
          select.focus();
        }
      });
    });
  }

  protected patchErrorHttpCode(index: number, httpCode: string): void {
    const ep = this.endpoint();
    if (!ep) {
      return;
    }
    this.emitChange(updateEndpointErrorHttpRow(ep, index, httpCode));
  }

  protected currentEndpointKey(): string {
    const ep = this.endpoint();
    if (!ep || !ep.path.trim()) {
      return '';
    }
    return endpointKeyFromParts(ep.method, ep.path);
  }

  protected errorRowSchemaRef(row: EndpointErrorHttpRow): string {
    const ep = this.endpoint();
    if (!ep) {
      return row.schemaRef.trim();
    }
    return resolveEndpointErrorRowSchemaRef(ep, row);
  }

  protected errorModelLabel(schemaRef: string): string {
    return schemaRefSegment(schemaRef) || schemaRef;
  }

  protected patchErrorSchemaRef(index: number, schemaRef: string): void {
    const ep = this.endpoint();
    if (!ep) {
      return;
    }
    this.emitChange(updateEndpointErrorHttpRowSchemaRef(ep, index, schemaRef));
  }

  protected removeErrorRow(index: number): void {
    const ep = this.endpoint();
    if (!ep) {
      return;
    }
    this.emitChange(removeEndpointErrorHttpRow(ep, index));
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

function buildEndpointUriPreview(httpBase: string, ep: ApiEndpointForm): string {
  const base = httpBase.trim().replace(/\/+$/, '') || 'https://api.example.com/v1';
  let path = ep.path.trim() || '/';
  if (!path.startsWith('/')) {
    path = `/${path}`;
  }
  let url = `${base}${path}`;

  const pathNamesInRoute = extractPathTemplateParamNames(ep.path);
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
