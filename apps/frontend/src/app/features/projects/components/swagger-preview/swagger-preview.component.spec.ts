import { TestBed } from '@angular/core/testing';
import type { OpenApiDocument } from '@apiora/studio-spec';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SwaggerPreviewComponent } from './swagger-preview.component';

const { mount, update } = vi.hoisted(() => {
  const update = vi.fn();
  const mount = vi.fn(({ domNode }: { domNode: HTMLElement; onComplete: () => void }) => {
    domNode.append(document.createElement('section'));
    return { specActions: { updateJsonSpec: update } };
  });
  return { mount, update };
});

vi.mock('swagger-ui-dist/swagger-ui-bundle.js', () => ({
  default: Object.assign(mount, { presets: { apis: {} } }),
}));

function contract(title: string, tag = 'Accounts'): OpenApiDocument {
  return {
    openapi: '3.1.0',
    info: { title, version: '1.0.0' },
    paths: { '/accounts': { get: { tags: [tag] } } },
  };
}

async function setup() {
  const fixture = TestBed.createComponent(SwaggerPreviewComponent);
  function set(spec: OpenApiDocument) {
    fixture.componentRef.setInput('spec', spec);
    fixture.detectChanges();
  }
  set(contract('Original'));
  await vi.dynamicImportSettled();
  fixture.detectChanges();
  await vi.advanceTimersByTimeAsync(1);
  return { fixture, set };
}

describe('Swagger preview lifecycle', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SwaggerPreviewComponent],
    }).compileComponents();
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame'],
    });
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it('mounts without a typing delay and only applies the latest changed revision', async () => {
    const { set } = await setup();
    expect(mount).toHaveBeenCalledTimes(1);
    set(contract('Original'));
    await vi.advanceTimersByTimeAsync(450);
    expect(update).not.toHaveBeenCalled();
    set(contract('Intermediate'));
    await vi.advanceTimersByTimeAsync(300);
    set(contract('Latest'));
    await vi.advanceTimersByTimeAsync(300);
    expect(update).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(100);
    expect(update).toHaveBeenCalledExactlyOnceWith(contract('Latest'));
    expect(mount).toHaveBeenCalledTimes(1);
  });

  it('restores the scroll position across an in-place revision', async () => {
    const { fixture, set } = await setup();
    await vi.advanceTimersByTimeAsync(350);
    const host: HTMLElement = fixture.nativeElement.querySelector('.swagger-preview__host');
    host.scrollTop = 70;
    set(contract('Edited'));
    await vi.advanceTimersByTimeAsync(400);
    host.scrollTop = 0;
    await vi.advanceTimersByTimeAsync(60);
    expect(host.scrollTop).toBe(70);
    expect(update).toHaveBeenCalledExactlyOnceWith(contract('Edited'));
  });

  it('only mounts the new project when leaving during bundle loading', async () => {
    const previous = TestBed.createComponent(SwaggerPreviewComponent);
    previous.componentRef.setInput('spec', contract('Previous'));
    previous.detectChanges();
    previous.destroy();
    await vi.dynamicImportSettled();
    await setup();
    await vi.advanceTimersByTimeAsync(500);
    expect(mount).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ spec: contract('Original') }),
    );
    expect(update).not.toHaveBeenCalled();
  });

  it('remounts changed operation groups and ignores late completion after destruction', async () => {
    const { fixture, set } = await setup();
    set(contract('New', 'Clients'));
    await vi.advanceTimersByTimeAsync(400);
    expect(mount).toHaveBeenCalledTimes(2);
    expect(update).not.toHaveBeenCalled();
    const [first, second] = mount.mock.calls;
    const timers = vi.getTimerCount();
    first[0].onComplete();
    expect(vi.getTimerCount()).toBe(timers);
    set(contract('Pending'));
    fixture.destroy();
    second[0].onComplete();
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(500);
    expect(mount).toHaveBeenCalledTimes(2);
    expect(update).not.toHaveBeenCalled();
  });
});
