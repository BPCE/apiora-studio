import { initHorizontalSplitResizer } from './horizontal-split-resizer';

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
});
