import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { ModelingListSortMenuComponent } from './modeling-list-sort-menu.component';

describe('ModelingListSortMenuComponent', () => {
  it('cycles Default → A–Z → Z–A and updates the icon', async () => {
    await TestBed.configureTestingModule({
      imports: [ModelingListSortMenuComponent],
    }).compileComponents();

    const fixture = TestBed.createComponent(ModelingListSortMenuComponent);
    const modeChange = vi.fn();
    fixture.componentRef.setInput('mode', 'document');
    fixture.componentInstance.modeChange.subscribe(modeChange);
    fixture.detectChanges();

    const trigger: HTMLButtonElement = fixture.nativeElement.querySelector(
      '.modeling-list-sort-menu__trigger',
    );
    expect(trigger.getAttribute('aria-label')).toBe('Sort: Default order');
    expect(trigger.querySelector('.ph-arrows-down-up')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('[role="menu"]')).toBeNull();

    trigger.click();
    expect(modeChange).toHaveBeenCalledWith('asc');

    fixture.componentRef.setInput('mode', 'asc');
    fixture.detectChanges();
    expect(trigger.getAttribute('aria-label')).toBe('Sort: A–Z');
    expect(trigger.querySelector('.ph-sort-ascending')).toBeTruthy();
    expect(trigger.classList.contains('modeling-list-sort-menu__trigger--active')).toBe(true);

    trigger.click();
    expect(modeChange).toHaveBeenCalledWith('desc');

    fixture.componentRef.setInput('mode', 'desc');
    fixture.detectChanges();
    expect(trigger.getAttribute('aria-label')).toBe('Sort: Z–A');
    expect(trigger.querySelector('.ph-sort-descending')).toBeTruthy();

    trigger.click();
    expect(modeChange).toHaveBeenCalledWith('document');
  });
});
