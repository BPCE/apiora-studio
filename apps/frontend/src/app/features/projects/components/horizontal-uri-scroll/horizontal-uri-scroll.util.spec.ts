import { describe, expect, it } from 'vitest';

import {
  applyHorizontalWheelScroll,
  horizontalDeltaFromWheel,
  uriContentOverflows,
} from './horizontal-uri-scroll.util';

describe('uriContentOverflows', () => {
  it('is true when the URI is wider than the viewport', () => {
    expect(uriContentOverflows(420, 180)).toBe(true);
  });

  it('is false when the URI fits', () => {
    expect(uriContentOverflows(180, 180)).toBe(false);
    expect(uriContentOverflows(181, 180)).toBe(false);
  });
});

describe('horizontalDeltaFromWheel', () => {
  it('prefers native horizontal delta, otherwise uses the vertical wheel', () => {
    expect(horizontalDeltaFromWheel(40, 12)).toBe(40);
    expect(horizontalDeltaFromWheel(0, 24)).toBe(24);
  });
});

describe('applyHorizontalWheelScroll', () => {
  it('maps the mouse wheel to horizontal scroll while the URI overflows', () => {
    const element = { scrollLeft: 0, scrollWidth: 400, clientWidth: 180 };

    expect(applyHorizontalWheelScroll(element, 0, 50)).toBe(true);
    expect(element.scrollLeft).toBe(50);
  });

  it('does not steal the wheel when the URI fits', () => {
    const element = { scrollLeft: 0, scrollWidth: 180, clientWidth: 180 };

    expect(applyHorizontalWheelScroll(element, 0, 50)).toBe(false);
    expect(element.scrollLeft).toBe(0);
  });
});


describe('uriContentOverflows', () => {
  it('is true when the URI is wider than the viewport', () => {
    expect(uriContentOverflows(420, 180)).toBe(true);
  });

  it('is false when the URI fits', () => {
    expect(uriContentOverflows(180, 180)).toBe(false);
    expect(uriContentOverflows(181, 180)).toBe(false);
  });
});
