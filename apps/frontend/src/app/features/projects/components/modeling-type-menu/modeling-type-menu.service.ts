import { Injectable, signal } from '@angular/core';

import {
  computeMenuPlacement,
  estimateMenuHeight,
  getViewportBoundsForMenu,
  type RectLike,
} from './modeling-type-menu-position.util';
import type { ModelingTypeMenuItem } from './modeling-type-menu.data';

export type ModelingTypeMenuKind = 'field' | 'model' | 'schema-slot';

interface ModelingTypeMenuState {
  open: boolean;
  top: number;
  left: number;
  maxHeight: number;
  kind: ModelingTypeMenuKind;
  items: ModelingTypeMenuItem[];
}

const CLOSED: ModelingTypeMenuState = {
  open: false,
  top: 0,
  left: 0,
  maxHeight: 0,
  kind: 'field',
  items: [],
};

@Injectable({ providedIn: 'root' })
export class ModelingTypeMenuService {
  readonly state = signal<ModelingTypeMenuState>(CLOSED);

  private selectHandler: ((type: string) => void) | null = null;
  private anchor: HTMLElement | null = null;
  private anchorRect: RectLike | null = null;

  open(
    anchor: HTMLElement,
    items: ModelingTypeMenuItem[],
    kind: ModelingTypeMenuKind,
    onSelect: (type: string) => void,
  ): void {
    this.anchor = anchor;
    const rect = anchor.getBoundingClientRect();
    this.anchorRect = {
      top: rect.top,
      bottom: rect.bottom,
      left: rect.left,
    };

    const bounds = getViewportBoundsForMenu(document, globalThis);
    const menuWidth = kind === 'field' ? 180 : 160;
    const dividerCount = kind === 'field' ? 2 : 0;
    const estimatedHeight = estimateMenuHeight(items.length, dividerCount);
    const placement = computeMenuPlacement({
      anchor: this.anchorRect,
      menuWidth,
      menuHeight: estimatedHeight,
      bounds,
    });

    this.selectHandler = onSelect;
    this.state.set({
      open: true,
      kind,
      items,
      ...placement,
    });
  }

  fitToMenuElement(menuEl: HTMLElement | null): void {
    if (!menuEl || !this.anchorRect || !this.state().open) {
      return;
    }

    this.applyPlacement(menuEl);

    requestAnimationFrame(() => {
      if (!menuEl.isConnected || !this.anchorRect || !this.state().open) {
        return;
      }
      this.applyPlacement(menuEl);
    });
  }

  select(type: string): void {
    this.selectHandler?.(type);
    this.close(true);
  }

  close(restoreFocus = false): void {
    if (restoreFocus && this.anchor?.isConnected) this.anchor.focus();
    this.anchor = null;
    this.selectHandler = null;
    this.anchorRect = null;
    this.state.set(CLOSED);
  }

  private applyPlacement(menuEl: HTMLElement): void {
    const anchor = this.anchorRect;
    if (!anchor) {
      return;
    }

    const state = this.state();
    const bounds = getViewportBoundsForMenu(document, globalThis);
    const menuWidth = menuEl.offsetWidth || (state.kind === 'field' ? 180 : 160);
    const menuHeight = menuEl.scrollHeight;
    const placement = computeMenuPlacement({
      anchor,
      menuWidth,
      menuHeight,
      bounds,
    });

    if (
      placement.top === state.top &&
      placement.left === state.left &&
      placement.maxHeight === state.maxHeight
    ) {
      return;
    }

    this.state.update((current) => ({
      ...current,
      ...placement,
    }));
  }
}
