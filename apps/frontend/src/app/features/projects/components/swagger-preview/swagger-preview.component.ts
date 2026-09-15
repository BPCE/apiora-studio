import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  effect,
  ElementRef,
  input,
  signal,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';

import type { OpenApiDocument } from '@apiora/studio-spec';

type SwaggerUiInstance = {
  specActions?: {
    updateSpec?: (spec: string) => void;
    updateJsonSpec?: (spec: Record<string, unknown>) => void;
  };
};

type SwaggerUiBundle = ((config: Record<string, unknown>) => SwaggerUiInstance) & {
  presets: { apis: unknown };
  SwaggerUIStandalonePreset: unknown;
};

/** Debounce keystrokes so Swagger is not rebuilt on every character. */
const PREVIEW_DEBOUNCE_MS = 400;
/** Keep freeze overlay until React has painted the updated tree. */
const FREEZE_HOLD_MS = 80;

@Component({
  selector: 'app-swagger-preview',
  standalone: true,
  templateUrl: './swagger-preview.component.html',
  styleUrl: './swagger-preview.component.scss',
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SwaggerPreviewComponent implements AfterViewInit {
  readonly spec = input.required<OpenApiDocument>();

  private readonly host = viewChild.required<ElementRef<HTMLElement>>('host');
  private readonly freeze = viewChild.required<ElementRef<HTMLElement>>('freeze');

  private swaggerBundle: SwaggerUiBundle | null = null;
  private swaggerUi: SwaggerUiInstance | null = null;
  private readonly bundleReady = signal(false);
  private lastRenderedJson = '';
  private scrollRestoreTimers: ReturnType<typeof setTimeout>[] = [];
  private freezeReleaseTimer: ReturnType<typeof setTimeout> | null = null;
  private renderGeneration = 0;

  constructor() {
    effect((onCleanup) => {
      const spec = this.spec();
      if (!this.bundleReady()) {
        return;
      }

      const timeout = setTimeout(() => {
        void this.render(spec);
      }, PREVIEW_DEBOUNCE_MS);

      onCleanup(() => {
        clearTimeout(timeout);
      });
    });
  }

  ngAfterViewInit(): void {
    void this.bootstrap();
  }

  private async bootstrap(): Promise<void> {
    const module = await import('swagger-ui-dist/swagger-ui-bundle.js');
    this.swaggerBundle = module.default as SwaggerUiBundle;
    this.bundleReady.set(true);
  }

  private async render(spec: OpenApiDocument): Promise<void> {
    if (!this.swaggerBundle) {
      return;
    }

    const json = JSON.stringify(spec);
    if (json === this.lastRenderedJson) {
      return;
    }
    const remountForTags =
      this.lastRenderedJson.length > 0 &&
      operationTagLayout(this.lastRenderedJson) !== operationTagLayout(json);
    this.lastRenderedJson = json;

    const host = this.host().nativeElement;
    const scrollTop = host.scrollTop;
    const scrollLeft = host.scrollLeft;
    const generation = ++this.renderGeneration;

    // First paint: no freeze needed (nothing on screen yet).
    const hasContent = host.childElementCount > 0;
    if (hasContent) {
      this.showFreeze(host, scrollTop, scrollLeft);
    }

    const updatedInPlace = !remountForTags && this.tryUpdateInPlace(spec);
    if (!updatedInPlace) {
      this.mountSwagger(host, spec, scrollTop, scrollLeft, generation);
    }

    this.scheduleScrollRestore(host, scrollTop, scrollLeft, generation);
  }

  private tryUpdateInPlace(spec: OpenApiDocument): boolean {
    const actions = this.swaggerUi?.specActions;
    if (!actions) {
      return false;
    }

    try {
      if (typeof actions.updateJsonSpec === 'function') {
        actions.updateJsonSpec(spec as unknown as Record<string, unknown>);
        return true;
      }
      if (typeof actions.updateSpec === 'function') {
        actions.updateSpec(JSON.stringify(spec));
        return true;
      }
    } catch {
      this.swaggerUi = null;
      return false;
    }

    return false;
  }

  private mountSwagger(
    host: HTMLElement,
    spec: OpenApiDocument,
    scrollTop: number,
    scrollLeft: number,
    generation: number,
  ): void {
    if (!this.swaggerBundle) {
      return;
    }

    // Host is cleared under the freeze overlay so the user never sees a white frame.
    host.innerHTML = '';
    this.swaggerUi = null;

    const SwaggerUIBundle = this.swaggerBundle;
    this.swaggerUi = SwaggerUIBundle({
      domNode: host,
      spec: spec as unknown as Record<string, unknown>,
      deepLinking: false,
      // Keep Models open so schema edits stay near the same scroll region.
      defaultModelsExpandDepth: 1,
      defaultModelExpandDepth: 2,
      docExpansion: 'list',
      presets: [SwaggerUIBundle.presets.apis, SwaggerUIBundle.SwaggerUIStandalonePreset],
      layout: 'BaseLayout',
      onComplete: () => {
        this.scheduleScrollRestore(host, scrollTop, scrollLeft, generation);
      },
    });
  }

  private showFreeze(host: HTMLElement, scrollTop: number, scrollLeft: number): void {
    if (this.freezeReleaseTimer) {
      clearTimeout(this.freezeReleaseTimer);
      this.freezeReleaseTimer = null;
    }

    const layer = this.freeze().nativeElement;
    layer.replaceChildren();
    for (const child of Array.from(host.childNodes)) {
      layer.appendChild(child.cloneNode(true));
    }
    layer.scrollTop = scrollTop;
    layer.scrollLeft = scrollLeft;
    layer.classList.add('is-active');
  }

  private hideFreeze(generation: number): void {
    if (generation !== this.renderGeneration) {
      return;
    }
    if (this.freezeReleaseTimer) {
      clearTimeout(this.freezeReleaseTimer);
    }
    this.freezeReleaseTimer = setTimeout(() => {
      if (generation !== this.renderGeneration) {
        return;
      }
      const layer = this.freeze().nativeElement;
      layer.classList.remove('is-active');
      layer.replaceChildren();
      this.freezeReleaseTimer = null;
    }, FREEZE_HOLD_MS);
  }

  private scheduleScrollRestore(
    host: HTMLElement,
    scrollTop: number,
    scrollLeft: number,
    generation: number,
  ): void {
    this.clearScrollRestoreTimers();

    const restore = () => {
      if (generation !== this.renderGeneration) {
        return;
      }
      host.scrollTop = scrollTop;
      host.scrollLeft = scrollLeft;
    };

    requestAnimationFrame(() => {
      restore();
      requestAnimationFrame(() => {
        restore();
        this.hideFreeze(generation);
      });
    });

    for (const delay of [0, 50, 120, 220]) {
      this.scrollRestoreTimers.push(
        setTimeout(() => {
          restore();
          if (delay === 220) {
            this.hideFreeze(generation);
          }
        }, delay),
      );
    }
  }

  private clearScrollRestoreTimers(): void {
    for (const timer of this.scrollRestoreTimers) {
      clearTimeout(timer);
    }
    this.scrollRestoreTimers = [];
  }
}

const HTTP_METHODS = new Set(['get', 'put', 'post', 'delete', 'patch', 'head', 'options', 'trace']);

function operationTagLayout(specJson: string): string {
  try {
    const spec = JSON.parse(specJson) as {
      tags?: Array<{ name?: string }>;
      paths?: Record<string, Record<string, { tags?: unknown } | undefined>>;
    };
    const root = (spec.tags ?? []).map((tag) => String(tag.name ?? '')).join(',');
    const ops: string[] = [];
    for (const [path, item] of Object.entries(spec.paths ?? {})) {
      if (!item || typeof item !== 'object') {
        continue;
      }
      for (const [method, operation] of Object.entries(item)) {
        if (!HTTP_METHODS.has(method.toLowerCase()) || !operation || typeof operation !== 'object') {
          continue;
        }
        const tags = Array.isArray(operation.tags) ? operation.tags.map(String).join(',') : '';
        ops.push(`${method.toLowerCase()} ${path}:${tags}`);
      }
    }
    ops.sort();
    return `${root}|${ops.join(';')}`;
  } catch {
    return specJson;
  }
}
