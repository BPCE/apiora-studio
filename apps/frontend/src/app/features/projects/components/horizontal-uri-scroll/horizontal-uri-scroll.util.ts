export function uriContentOverflows(scrollWidth: number, clientWidth: number): boolean {
  return scrollWidth - clientWidth > 1;
}

export function horizontalDeltaFromWheel(deltaX: number, deltaY: number): number {
  return deltaX !== 0 ? deltaX : deltaY;
}

export function applyHorizontalWheelScroll(
  element: { scrollLeft: number; scrollWidth: number; clientWidth: number },
  deltaX: number,
  deltaY: number,
): boolean {
  const max = element.scrollWidth - element.clientWidth;
  if (max <= 1) {
    return false;
  }

  const next = Math.min(max, Math.max(0, element.scrollLeft + horizontalDeltaFromWheel(deltaX, deltaY)));
  if (next === element.scrollLeft) {
    return false;
  }

  element.scrollLeft = next;
  return true;
}

