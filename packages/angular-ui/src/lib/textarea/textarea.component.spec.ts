import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { TextareaComponent } from './textarea.component';

describe('TextareaComponent', () => {
  let fixture: ComponentFixture<TextareaComponent>;
  let component: TextareaComponent;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TextareaComponent],
      providers: [provideZonelessChangeDetection()],
    }).compileComponents();

    fixture = TestBed.createComponent(TextareaComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('updates the native textarea when writeValue changes after user input', () => {
    let latest = '';
    component.registerOnChange((value: string) => {
      latest = value;
    });

    const textarea = fixture.nativeElement.querySelector('textarea') as HTMLTextAreaElement;
    textarea.value = 'previous guideline';
    textarea.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(latest).toBe('previous guideline');

    component.writeValue('');
    fixture.detectChanges();
    expect(textarea.value).toBe('');
  });
});
