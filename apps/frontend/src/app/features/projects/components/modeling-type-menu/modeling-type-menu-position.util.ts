export const MENU_VIEWPORT_MARGIN = 8;
export const MENU_ANCHOR_GAP = 4;
export const MENU_MIN_HEIGHT = 120;

export interface RectLike {
  top: number;
  bottom: number;
  left: number;
}

export interface ViewportBounds {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export interface MenuPlacementInput {
  anchor: RectLike;
  menuWidth: number;
  menuHeight: number;
  bounds: ViewportBounds;
  gap?: number;
}

export interface MenuPlacement {
  top: number;
  left: number;
  maxHeight: number;
}

export function estimateMenuHeight(itemCount: number, dividerCount: number): number {
  const head = 32;
  const item = 28;
  const divider = 9;
  const padding = 8;
  return head + itemCount * item + dividerCount * divider + padding;
}

export function getViewportBoundsForMenu(
  doc: Document,
  win: Pick<Window, 'innerWidth' | 'innerHeight'>,
): ViewportBounds {
  const margin = MENU_VIEWPORT_MARGIN;
  let top = margin;

  for (const el of doc.querySelectorAll('.apiora-sticky-chrome')) {
    const rect = el.getBoundingClientRect();
    if (rect.height <= 0 || rect.bottom <= top) {
      continue;
    }
    if (rect.top <= margin + 4) {
      top = Math.max(top, rect.bottom + margin);
    }
  }

  return {
    top,
    bottom: win.innerHeight - margin,
    left: margin,
    right: win.innerWidth - margin,
  };
}

/** Place the menu below the anchor when possible; otherwise align its bottom to the anchor. */
export function computeMenuPlacement(input: MenuPlacementInput): MenuPlacement {
  const gap = input.gap ?? MENU_ANCHOR_GAP;
  const { anchor, menuWidth, menuHeight, bounds } = input;

  let left = anchor.left;
  if (left + menuWidth > bounds.right) {
    left = Math.max(bounds.left, bounds.right - menuWidth);
  }

  const spaceBelow = bounds.bottom - anchor.bottom - gap;
  const spaceAbove = anchor.top - gap - bounds.top;
  const fitsBelow = spaceBelow >= menuHeight;
  const fitsAbove = spaceAbove >= menuHeight;

  if (fitsBelow || (!fitsAbove && spaceBelow >= spaceAbove)) {
    return {
      top: anchor.bottom + gap,
      left,
      maxHeight: Math.max(MENU_MIN_HEIGHT, spaceBelow),
    };
  }

  const maxHeight = Math.max(MENU_MIN_HEIGHT, spaceAbove);
  const visibleHeight = Math.min(menuHeight, maxHeight);
  return {
    top: Math.max(bounds.top, anchor.top - gap - visibleHeight),
    left,
    maxHeight,
  };
}
