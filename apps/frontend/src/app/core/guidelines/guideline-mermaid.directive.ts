import {
  afterRenderEffect,
  Directive,
  ElementRef,
  inject,
  input,
} from '@angular/core';
import type { SafeHtml } from '@angular/platform-browser';

import { hydrateGuidelineMermaid } from './hydrate-guideline-mermaid';

/**
 * Re-runs Mermaid hydration when guideline HTML changes.
 * Pair with `[innerHTML]` on the same host.
 */
@Directive({
  selector: '[appGuidelineMermaid]',
  standalone: true,
})
export class GuidelineMermaidDirective {
  readonly content = input.required<SafeHtml>({ alias: 'appGuidelineMermaid' });

  private readonly el = inject(ElementRef<HTMLElement>);

  constructor() {
    afterRenderEffect(() => {
      this.content();
      void hydrateGuidelineMermaid(this.el.nativeElement);
    });
  }
}
