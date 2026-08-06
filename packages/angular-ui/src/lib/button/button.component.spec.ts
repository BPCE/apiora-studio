import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { ButtonComponent } from './button.component';

describe('ButtonComponent', () => {
  let fixture: ComponentFixture<ButtonComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ButtonComponent],
      providers: [provideZonelessChangeDetection()],
    }).compileComponents();

    fixture = TestBed.createComponent(ButtonComponent);
    fixture.detectChanges();
  });

  function nativeButton(): HTMLButtonElement {
    return fixture.nativeElement.querySelector('button') as HTMLButtonElement;
  }

  it('applies template classes on native button for primary variant', () => {
    fixture.componentRef.setInput('variant', 'primary');
    fixture.detectChanges();

    const button = nativeButton();
    expect(button.classList.contains('apiora-btn')).toBe(true);
    expect(button.classList.contains('apiora-btn-primary')).toBe(true);
  });

  it('applies export modifier when compact', () => {
    fixture.componentRef.setInput('variant', 'secondary');
    fixture.componentRef.setInput('size', 'xs');
    fixture.componentRef.setInput('compact', true);
    fixture.detectChanges();

    const button = nativeButton();
    expect(button.classList.contains('apiora-btn-export')).toBe(true);
    expect(button.classList.contains('apiora-btn-xs')).toBe(true);
  });

  it('sets submit type on native button', () => {
    fixture.componentRef.setInput('type', 'submit');
    fixture.detectChanges();

    expect(nativeButton().type).toBe('submit');
  });

  it('emits clicked when enabled', () => {
    const onClick = jest.fn();
    fixture.componentInstance.clicked.subscribe(onClick);
    nativeButton().click();
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('does not emit clicked when disabled', () => {
    fixture.componentRef.setInput('disabled', true);
    fixture.detectChanges();

    const onClick = jest.fn();
    fixture.componentInstance.clicked.subscribe(onClick);
    nativeButton().click();
    expect(onClick).not.toHaveBeenCalled();
  });
});
