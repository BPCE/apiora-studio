import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { SplitPanelComponent } from './split-panel.component';

describe('SplitPanelComponent', () => {
  let fixture: ComponentFixture<SplitPanelComponent>;
  let component: SplitPanelComponent;

  const gutter = (): HTMLElement | null =>
    fixture.nativeElement.querySelector('.apiora-split-panel__gutter');

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SplitPanelComponent],
      providers: [provideZonelessChangeDetection()],
    }).compileComponents();

    fixture = TestBed.createComponent(SplitPanelComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('renders a draggable separator with the initial ratio', () => {
    fixture.componentRef.setInput('ratio', 40);
    fixture.detectChanges();

    const separator = gutter();
    expect(separator).not.toBeNull();
    expect(separator?.getAttribute('role')).toBe('separator');
    expect(separator?.getAttribute('aria-orientation')).toBe('vertical');
    expect(separator?.getAttribute('aria-valuenow')).toBe('40');

    const start = fixture.nativeElement.querySelector(
      '.apiora-split-panel__start',
    ) as HTMLElement;
    expect(start.style.flex).toBe('0 0 40%');
  });

  it('moves the divider with the keyboard and clamps to bounds', () => {
    fixture.componentRef.setInput('ratio', 50);
    fixture.componentRef.setInput('max', 80);
    fixture.detectChanges();

    const emitted: number[] = [];
    component.ratioChange.subscribe((value) => emitted.push(value));

    const separator = gutter() as HTMLElement;
    separator.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    fixture.detectChanges();
    expect(separator.getAttribute('aria-valuenow')).toBe('52');

    separator.dispatchEvent(new KeyboardEvent('keydown', { key: 'End' }));
    fixture.detectChanges();
    expect(separator.getAttribute('aria-valuenow')).toBe('80');
    expect(emitted).toEqual([52, 80]);
  });

  it('shows a static divider and no separator when not resizable', () => {
    fixture.componentRef.setInput('resizable', false);
    fixture.detectChanges();

    expect(gutter()).toBeNull();
    expect(
      fixture.nativeElement.querySelector('.apiora-split-panel__divider'),
    ).not.toBeNull();
  });
});
