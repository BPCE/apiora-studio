import { randomUUID } from 'node:crypto';

import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { createEmptyModelingParameter } from '@apiora/studio-spec';

import { ModelingParametersListComponent } from './modeling-parameters-list.component';

const OFFSET_ID = randomUUID();
const LIMIT_ID = randomUUID();
const CURSOR_ID = randomUUID();

describe('ModelingParametersListComponent sorting', () => {
  it('combines search with alphabetical sorting and preserves selection', async () => {
    await TestBed.configureTestingModule({
      imports: [ModelingParametersListComponent],
    }).compileComponents();

    const fixture = TestBed.createComponent(ModelingParametersListComponent);
    fixture.componentRef.setInput('parameters', [
      { ...createEmptyModelingParameter(), id: OFFSET_ID, name: 'offset' },
      { ...createEmptyModelingParameter(), id: LIMIT_ID, name: 'Limit' },
      { ...createEmptyModelingParameter(), id: CURSOR_ID, name: 'cursor' },
    ]);
    fixture.componentRef.setInput('selectedParameterId', LIMIT_ID);
    fixture.componentRef.setInput('editorKind', 'parameter');
    fixture.componentRef.setInput('searchQuery', 'i');
    fixture.componentRef.setInput('sortMode', 'asc');
    fixture.detectChanges();

    const names = Array.from(
      fixture.nativeElement.querySelectorAll('.modeling-parameters-list__name'),
    ).map((node) => (node as HTMLInputElement).value);
    expect(names).toEqual(['Limit']);
    expect(
      fixture.nativeElement.querySelector('.modeling-parameters-list__row--active input')?.value,
    ).toBe('Limit');

    fixture.componentRef.setInput('searchQuery', 'o');
    fixture.componentRef.setInput('sortMode', 'asc');
    fixture.detectChanges();
    expect(
      Array.from(fixture.nativeElement.querySelectorAll('.modeling-parameters-list__name')).map(
        (node) => (node as HTMLInputElement).value,
      ),
    ).toEqual(['cursor', 'offset']);
  });

  it('does not emit reorder while sorted alphabetically', async () => {
    await TestBed.configureTestingModule({
      imports: [ModelingParametersListComponent],
    }).compileComponents();

    const fixture = TestBed.createComponent(ModelingParametersListComponent);
    const reordered = vi.fn();
    fixture.componentRef.setInput('parameters', [
      { ...createEmptyModelingParameter(), id: OFFSET_ID, name: 'offset' },
      { ...createEmptyModelingParameter(), id: LIMIT_ID, name: 'Limit' },
    ]);
    fixture.componentRef.setInput('sortMode', 'desc');
    fixture.componentInstance.reordered.subscribe(reordered);
    fixture.detectChanges();

    const handle = fixture.nativeElement.querySelector(
      'button[aria-label^="Reorder"]',
    ) as HTMLButtonElement;
    handle.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowUp', altKey: true, bubbles: true }),
    );
    expect(reordered).not.toHaveBeenCalled();
  });
});
