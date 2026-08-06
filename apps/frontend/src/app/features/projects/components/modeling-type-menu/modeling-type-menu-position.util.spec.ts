import { describe, expect, it } from 'vitest';

import {
  computeMenuPlacement,
  estimateMenuHeight,
  type ViewportBounds,
} from './modeling-type-menu-position.util';

const bounds: ViewportBounds = {
  top: 72,
  bottom: 900,
  left: 8,
  right: 1200,
};

describe('estimateMenuHeight', () => {
  it('grows with item count', () => {
    expect(estimateMenuHeight(10, 2)).toBeGreaterThan(estimateMenuHeight(4, 0));
  });
});

describe('computeMenuPlacement', () => {
  it('opens below the anchor when there is enough space', () => {
    const placement = computeMenuPlacement({
      anchor: { top: 300, bottom: 328, left: 420 },
      menuWidth: 180,
      menuHeight: 320,
      bounds,
    });

    expect(placement.top).toBe(332);
    expect(placement.maxHeight).toBe(900 - 328 - 4);
  });

  it('opens above and stays attached to the anchor on the last tree row', () => {
    const placement = computeMenuPlacement({
      anchor: { top: 820, bottom: 848, left: 420 },
      menuWidth: 180,
      menuHeight: 320,
      bounds,
    });

    expect(placement.top).toBe(820 - 4 - 320);
    expect(placement.maxHeight).toBe(820 - 4 - 72);
  });

  it('never places the menu above sticky chrome', () => {
    const placement = computeMenuPlacement({
      anchor: { top: 880, bottom: 908, left: 420 },
      menuWidth: 180,
      menuHeight: 900,
      bounds,
    });

    expect(placement.top).toBeGreaterThanOrEqual(bounds.top);
    expect(placement.maxHeight).toBe(880 - 4 - 72);
  });

  it('keeps the menu inside the viewport horizontally', () => {
    const placement = computeMenuPlacement({
      anchor: { top: 300, bottom: 328, left: 1150 },
      menuWidth: 180,
      menuHeight: 320,
      bounds,
    });

    expect(placement.left).toBe(1200 - 180);
  });
});
