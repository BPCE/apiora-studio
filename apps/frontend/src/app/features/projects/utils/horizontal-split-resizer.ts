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

const COMPACT_LEFT_WIDTH = 160;
const COMPACT_RIGHT_WIDTH = 220;

export function clampHorizontalSplitWidth(
  requestedPx: number,
  layoutWidth: number,
  minLeftWidth: number,
  minRightWidth: number,
  splitterWidth = 4,
): number {
  const available = Math.max(0, layoutWidth - splitterWidth);
  if (available <= 0) {
    return 0;
  }

  if (available >= minLeftWidth + minRightWidth) {
    const maxLeft = available - minRightWidth;
    return Math.min(Math.max(requestedPx, minLeftWidth), maxLeft);
  }

  const minLeft = Math.min(COMPACT_LEFT_WIDTH, Math.max(0, Math.floor(available * 0.4)));
  const minRight = Math.min(COMPACT_RIGHT_WIDTH, Math.max(0, available - minLeft));
  const maxLeft = Math.max(minLeft, available - minRight);
  return Math.min(Math.max(requestedPx, minLeft), maxLeft);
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
  let preferredWidth = Number.parseInt(localStorage.getItem(storageKey) ?? '', 10);
  if (!Number.isFinite(preferredWidth)) {
    preferredWidth = Number.NaN;
  }

  const splitterWidth = (): number => {
    const width = splitter.getBoundingClientRect().width;
    return width > 0 ? width : 4;
  };

  const applyDisplayedWidth = (requestedPx: number, persist: boolean): number => {
    const safeWidth = clampHorizontalSplitWidth(
      requestedPx,
      layout.getBoundingClientRect().width,
      minLeftWidth,
      minRightWidth,
      splitterWidth(),
    );
    layout.style.setProperty(cssVariableName, `${safeWidth}px`);
    if (persist) {
      preferredWidth = requestedPx;
      localStorage.setItem(storageKey, String(requestedPx));
    }
    return safeWidth;
  };

  const applyPreferred = (persist: boolean): void => {
    if (Number.isFinite(preferredWidth)) {
      applyDisplayedWidth(preferredWidth, persist);
      return;
    }

    const raw = getComputedStyle(layout).getPropertyValue(cssVariableName).trim();
    const currentWidth = Number.parseFloat(raw);
    if (Number.isFinite(currentWidth)) {
      applyDisplayedWidth(currentWidth, persist);
    }
  };

  const applyWidthFromClientX = (clientX: number): void => {
    const rect = layout.getBoundingClientRect();
    applyDisplayedWidth(clientX - rect.left, true);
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
    applyPreferred(false);
  };

  splitter.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('resize', onResize);

  const resizeObserver =
    typeof ResizeObserver === 'function'
      ? new ResizeObserver(() => {
          applyPreferred(false);
        })
      : null;
  resizeObserver?.observe(layout);

  if (Number.isFinite(preferredWidth)) {
    applyDisplayedWidth(preferredWidth, false);
  } else if (defaultLeftRatio != null && defaultLeftRatio > 0 && defaultLeftRatio < 1) {
    const runDefault = (): void => {
      const rect = layout.getBoundingClientRect();
      if (rect.width <= 0) {
        requestAnimationFrame(runDefault);
        return;
      }
      preferredWidth = Math.round(rect.width * defaultLeftRatio);
      applyDisplayedWidth(preferredWidth, true);
    };
    requestAnimationFrame(runDefault);
  }

  return () => {
    stopDragging();
    splitter.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('resize', onResize);
    resizeObserver?.disconnect();
  };
}
