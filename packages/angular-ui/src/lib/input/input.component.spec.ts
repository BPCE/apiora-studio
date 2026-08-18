import { Component, provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { InputComponent } from './input.component';

@Component({
  standalone: true,
  imports: [InputComponent],
  template: `
    <form (submit)="onSubmit($event)">
      <apiora-input />
      @if (withSubmit) {
        <button type="submit">Save</button>
      }
    </form>
  `,
})
class InputFormHostComponent {
  withSubmit = true;
  submitted = 0;

  onSubmit(event: Event): void {
    event.preventDefault();
    this.submitted += 1;
  }
}

describe('InputComponent', () => {
  let fixture: ComponentFixture<InputComponent>;
  let component: InputComponent;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [InputComponent, InputFormHostComponent],
      providers: [provideZonelessChangeDetection()],
    }).compileComponents();

    fixture = TestBed.createComponent(InputComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('applies template classes on the native input', () => {
    fixture.componentRef.setInput('size', 'sm');
    fixture.componentRef.setInput('mono', true);
    fixture.detectChanges();

    const input = fixture.nativeElement.querySelector('input') as HTMLInputElement;
    expect(input.classList.contains('apiora-input')).toBe(true);
    expect(input.classList.contains('apiora-input-sm')).toBe(true);
    expect(input.classList.contains('apiora-input-mono')).toBe(true);
  });

  it('implements ControlValueAccessor writeValue and onChange', () => {
    let latest = '';
    component.registerOnChange((value: string) => {
      latest = value;
    });
    component.writeValue('hello');
    fixture.detectChanges();

    const input = fixture.nativeElement.querySelector('input') as HTMLInputElement;
    expect(input.value).toBe('hello');

    input.value = 'updated';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(latest).toBe('updated');
  });

  it('respects setDisabledState', () => {
    component.setDisabledState(true);
    fixture.detectChanges();

    const input = fixture.nativeElement.querySelector('input') as HTMLInputElement;
    expect(input.disabled).toBe(true);
  });

  it('toggles password visibility via the reveal button', () => {
    fixture.componentRef.setInput('type', 'password');
    fixture.detectChanges();

    const input = fixture.nativeElement.querySelector('input') as HTMLInputElement;
    const toggle = fixture.nativeElement.querySelector(
      '.apiora-input__toggle',
    ) as HTMLButtonElement;

    expect(input.type).toBe('password');
    expect(toggle).not.toBeNull();
    expect(toggle.getAttribute('aria-pressed')).toBe('false');

    toggle.click();
    fixture.detectChanges();
    expect(input.type).toBe('text');
    expect(toggle.getAttribute('aria-pressed')).toBe('true');

    toggle.click();
    fixture.detectChanges();
    expect(input.type).toBe('password');
  });

  it('does not render the reveal button for non-password inputs', () => {
    fixture.componentRef.setInput('type', 'email');
    fixture.detectChanges();

    const toggle = fixture.nativeElement.querySelector('.apiora-input__toggle');
    expect(toggle).toBeNull();
  });

  it('submits the nearest form on Enter when a submit button exists', () => {
    const hostFixture = TestBed.createComponent(InputFormHostComponent);
    hostFixture.detectChanges();

    const input = hostFixture.nativeElement.querySelector('input') as HTMLInputElement;
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

    expect(hostFixture.componentInstance.submitted).toBe(1);
  });

  it('does not submit on Enter when the form has no submit button', () => {
    const hostFixture = TestBed.createComponent(InputFormHostComponent);
    hostFixture.componentInstance.withSubmit = false;
    hostFixture.detectChanges();

    const input = hostFixture.nativeElement.querySelector('input') as HTMLInputElement;
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

    expect(hostFixture.componentInstance.submitted).toBe(0);
  });
});
