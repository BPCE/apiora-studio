import { beforeEach, describe, expect, it } from 'vitest';

import {
  clampHorizontalSplitWidth,
  initHorizontalSplitResizer,
} from './horizontal-split-resizer';

describe('clampHorizontalSplitWidth', () => {
  it('keeps both panes at their mins when the layout is wide enough', () => {
    expect(clampHorizontalSplitWidth(280, 800, 200, 280, 4)).toBe(280);
    expect(clampHorizontalSplitWidth(80, 800, 200, 280, 4)).toBe(200);
    expect(clampHorizontalSplitWidth(700, 800, 200, 280, 4)).toBe(516);
  });

  it('shrinks the left pane first so the editor keeps a compact floor', () => {
    expect(clampHorizontalSplitWidth(280, 360, 200, 280, 4)).toBe(142);
  });
});

describe('initHorizontalSplitResizer', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('restores saved width from localStorage', () => {
    localStorage.setItem('test-explorer-width', '280');

    const layout = document.createElement('div');
    Object.defineProperty(layout, 'getBoundingClientRect', {
      value: () => ({ width: 800, left: 0, top: 0, right: 800, bottom: 400, height: 400 }),
    });

    const splitter = document.createElement('div');
    const teardown = initHorizontalSplitResizer({
      layout,
      splitter,
      cssVariableName: '--test-explorer-width',
      storageKey: 'test-explorer-width',
      minLeftWidth: 200,
      minRightWidth: 280,
      desktopBreakpoint: 640,
    });

    expect(layout.style.getPropertyValue('--test-explorer-width')).toBe('280px');
    teardown();
  });

  it('updates width while dragging', () => {
    const layout = document.createElement('div');
    Object.defineProperty(layout, 'getBoundingClientRect', {
      value: () => ({ width: 800, left: 100, top: 0, right: 900, bottom: 400, height: 400 }),
    });

    const splitter = document.createElement('div');
    const teardown = initHorizontalSplitResizer({
      layout,
      splitter,
      cssVariableName: '--test-explorer-width',
      storageKey: 'test-explorer-width-drag',
      minLeftWidth: 200,
      minRightWidth: 280,
      desktopBreakpoint: 0,
    });

    splitter.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    document.dispatchEvent(new PointerEvent('pointermove', { clientX: 340, bubbles: true }));
    document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));

    expect(layout.style.getPropertyValue('--test-explorer-width')).toBe('240px');
    expect(localStorage.getItem('test-explorer-width-drag')).toBe('240');
    teardown();
  });

  it('reclamps when the parent pane shrinks without overwriting the preferred width', () => {
    localStorage.setItem('test-explorer-width-resize', '280');

    const layout = document.createElement('div');
    let layoutWidth = 800;
    Object.defineProperty(layout, 'getBoundingClientRect', {
      value: () => ({
        width: layoutWidth,
        left: 0,
        top: 0,
        right: layoutWidth,
        bottom: 400,
        height: 400,
      }),
    });

    const splitter = document.createElement('div');
    const teardown = initHorizontalSplitResizer({
      layout,
      splitter,
      cssVariableName: '--test-explorer-width',
      storageKey: 'test-explorer-width-resize',
      minLeftWidth: 200,
      minRightWidth: 280,
      desktopBreakpoint: 640,
    });

    layoutWidth = 360;
    window.dispatchEvent(new Event('resize'));

    expect(layout.style.getPropertyValue('--test-explorer-width')).toBe('142px');
    expect(localStorage.getItem('test-explorer-width-resize')).toBe('280');

    layoutWidth = 800;
    window.dispatchEvent(new Event('resize'));

    expect(layout.style.getPropertyValue('--test-explorer-width')).toBe('280px');
    teardown();
  });
});
