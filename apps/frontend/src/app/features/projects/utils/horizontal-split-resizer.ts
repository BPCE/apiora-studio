export interface HorizontalSplitResizerConfig {
  layout: HTMLElement;
  splitter: HTMLElement;
  cssVariableName: string;
  storageKey: string;
  minLeftWidth?: number;
  minRightWidth?: number;
  desktopBreakpoint?: number;
  defaultLeftRatio?: number;
}

export function initHorizontalSplitResizer(config: HorizontalSplitResizerConfig): () => void {
  const {
    layout,
    splitter,
    cssVariableName,
    storageKey,
    minLeftWidth = 360,
    minRightWidth = 320,
    desktopBreakpoint = 1024,
    defaultLeftRatio = null,
  } = config;

  let isDragging = false;

  const applyWidth = (widthPx: number): void => {
    const layoutWidth = layout.getBoundingClientRect().width;
    const maxLeftWidth = Math.max(minLeftWidth, layoutWidth - minRightWidth);
    const safeWidth = Math.min(Math.max(widthPx, minLeftWidth), maxLeftWidth);
    layout.style.setProperty(cssVariableName, `${safeWidth}px`);
    localStorage.setItem(storageKey, String(safeWidth));
  };

  const applyWidthFromClientX = (clientX: number): void => {
    const rect = layout.getBoundingClientRect();
    applyWidth(clientX - rect.left);
  };

  const onPointerMove = (event: PointerEvent): void => {
    if (!isDragging) {
      return;
    }
    event.preventDefault();
    applyWidthFromClientX(event.clientX);
  };

  const stopDragging = (): void => {
    if (!isDragging) {
      return;
    }
    isDragging = false;
    document.body.classList.remove('select-none');
    document.body.style.cursor = '';
    document.removeEventListener('pointermove', onPointerMove);
    document.removeEventListener('pointerup', stopDragging);
    document.removeEventListener('pointercancel', stopDragging);
  };

  const onPointerDown = (): void => {
    if (window.innerWidth < desktopBreakpoint) {
      return;
    }
    isDragging = true;
    document.body.classList.add('select-none');
    document.body.style.cursor = 'col-resize';
    document.addEventListener('pointermove', onPointerMove);
    document.addEventListener('pointerup', stopDragging);
    document.addEventListener('pointercancel', stopDragging);
  };

  const onResize = (): void => {
    const raw = getComputedStyle(layout).getPropertyValue(cssVariableName).trim();
    const currentWidth = Number.parseFloat(raw);
    if (!Number.isFinite(currentWidth)) {
      return;
    }
    applyWidth(currentWidth);
  };

  splitter.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('resize', onResize);

  const savedWidth = Number.parseInt(localStorage.getItem(storageKey) ?? '', 10);
  if (Number.isFinite(savedWidth)) {
    applyWidth(savedWidth);
  } else if (defaultLeftRatio != null && defaultLeftRatio > 0 && defaultLeftRatio < 1) {
    const runDefault = (): void => {
      const rect = layout.getBoundingClientRect();
      if (rect.width <= 0) {
        requestAnimationFrame(runDefault);
        return;
      }
      applyWidth(Math.round(rect.width * defaultLeftRatio));
    };
    requestAnimationFrame(runDefault);
  }

  return () => {
    stopDragging();
    splitter.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('resize', onResize);
  };
}
