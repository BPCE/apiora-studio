import { Component, provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TabComponent } from './tab.component';
import { TabListComponent } from './tab-list.component';

@Component({
  standalone: true,
  imports: [TabListComponent, TabComponent],
  template: `
    <apiora-tab-list variant="workspace" [(selected)]="selected">
      <apiora-tab value="form">API Info</apiora-tab>
      <apiora-tab value="code">Code Editor</apiora-tab>
    </apiora-tab-list>
  `,
})
class WorkspaceTabsHost {
  selected = 'form';
}

describe('TabListComponent (workspace)', () => {
  let fixture: ComponentFixture<WorkspaceTabsHost>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [WorkspaceTabsHost],
      providers: [provideZonelessChangeDetection()],
    }).compileComponents();

    fixture = TestBed.createComponent(WorkspaceTabsHost);
    fixture.detectChanges();
  });

  it('renders workspace tab bar class', () => {
    const bar = fixture.nativeElement.querySelector('.apiora-workspace-tabs');
    expect(bar).not.toBeNull();
  });

  it('marks the selected tab with workspace active class', () => {
    const tabs = fixture.nativeElement.querySelectorAll(
      '.apiora-workspace-tab',
    ) as NodeListOf<HTMLButtonElement>;
    expect(tabs.length).toBe(2);
    expect(tabs[0].classList.contains('apiora-workspace-tab--active')).toBe(
      true,
    );
    expect(tabs[1].classList.contains('apiora-workspace-tab--active')).toBe(
      false,
    );
  });

  it('updates selection when another tab is clicked', () => {
    const tabs = fixture.nativeElement.querySelectorAll(
      '.apiora-workspace-tab',
    ) as NodeListOf<HTMLButtonElement>;
    tabs[1].click();
    fixture.detectChanges();

    expect(fixture.componentInstance.selected).toBe('code');
    expect(tabs[1].classList.contains('apiora-workspace-tab--active')).toBe(
      true,
    );
  });
});
