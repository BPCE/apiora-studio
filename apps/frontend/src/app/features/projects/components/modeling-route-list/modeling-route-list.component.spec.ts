import { provideRouter } from '@angular/router';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { ModelingRouteListComponent } from './modeling-route-list.component';

describe('ModelingRouteListComponent sorting', () => {
  it('sorts filtered routes by path then method without emitting reorder', async () => {
    await TestBed.configureTestingModule({
      imports: [ModelingRouteListComponent],
      providers: [provideRouter([])],
    }).compileComponents();

    const fixture = TestBed.createComponent(ModelingRouteListComponent);
    const reordered = vi.fn();
    fixture.componentRef.setInput('routes', [
      { method: 'POST', path: '/zeta' },
      { method: 'GET', path: '/alpha' },
      { method: 'PUT', path: '/alpha' },
      { method: 'GET', path: '/beta' },
    ]);
    fixture.componentRef.setInput('selectedKey', 'PUT:/alpha');
    fixture.componentRef.setInput('editorKind', 'response');
    fixture.componentRef.setInput('kind', 'response');
    fixture.componentRef.setInput('searchQuery', 'alp');
    fixture.componentRef.setInput('sortMode', 'asc');
    fixture.componentInstance.reordered.subscribe(reordered);
    fixture.detectChanges();

    const paths = Array.from(
      fixture.nativeElement.querySelectorAll(
        '.modeling-route-list__path',
      ) as NodeListOf<HTMLElement>,
    ).map((node) => node.textContent?.trim() ?? '');
    const methods = Array.from(
      fixture.nativeElement.querySelectorAll(
        '.modeling-route-list__method',
      ) as NodeListOf<HTMLElement>,
    ).map((node) => node.textContent?.trim() ?? '');
    expect(paths).toEqual(['/alpha', '/alpha']);
    expect(methods).toEqual(['GET', 'PUT']);
    expect(
      fixture.nativeElement
        .querySelector('.modeling-route-list__row--active .modeling-route-list__method')
        ?.textContent?.trim(),
    ).toBe('PUT');

    const handle = fixture.nativeElement.querySelector(
      'button[aria-label^="Reorder"]',
    ) as HTMLButtonElement;
    handle.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true }),
    );
    expect(reordered).not.toHaveBeenCalled();
  });
});
