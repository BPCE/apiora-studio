import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { ModelingComponentListComponent } from './modeling-component-list.component';

describe('ModelingComponentListComponent sorting', () => {
  it('sorts names for display and leaves the input order untouched', async () => {
    await TestBed.configureTestingModule({
      imports: [ModelingComponentListComponent],
    }).compileComponents();

    const fixture = TestBed.createComponent(ModelingComponentListComponent);
    const names = ['Webhook', 'Payment', 'Invoice'];
    fixture.componentRef.setInput('names', names);
    fixture.componentRef.setInput('sortMode', 'asc');
    fixture.detectChanges();

    const rendered = Array.from(fixture.nativeElement.querySelectorAll('.component-row span')).map(
      (node) => (node as HTMLElement).textContent?.trim() ?? '',
    );
    expect(rendered).toEqual(['Invoice', 'Payment', 'Webhook']);
    expect(names).toEqual(['Webhook', 'Payment', 'Invoice']);
  });

  it('locks reorder while alphabetical sorting is active', async () => {
    await TestBed.configureTestingModule({
      imports: [ModelingComponentListComponent],
    }).compileComponents();

    const fixture = TestBed.createComponent(ModelingComponentListComponent);
    const reordered = vi.fn();
    fixture.componentRef.setInput('names', ['B', 'A']);
    fixture.componentRef.setInput('sortMode', 'asc');
    fixture.componentInstance.reordered.subscribe(reordered);
    fixture.detectChanges();

    const handle = fixture.nativeElement.querySelector(
      'button[aria-label^="Reorder"]',
    ) as HTMLButtonElement;
    handle.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true }),
    );
    expect(reordered).not.toHaveBeenCalled();
  });
});
