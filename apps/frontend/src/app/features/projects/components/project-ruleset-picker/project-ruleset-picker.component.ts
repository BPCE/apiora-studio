import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  HostListener,
  inject,
  input,
  OnInit,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { SpinnerComponent, ToastService } from '@apiora/angular-ui';
import { catchError, map, of } from 'rxjs';

import type { Ruleset } from '@apiora/contracts';
import { RulesetsApiService } from '../../../../core/rulesets/rulesets-api.service';
import { ProjectsService } from '../../services/projects.service';

@Component({
  selector: 'app-project-ruleset-picker',
  standalone: true,
  imports: [SpinnerComponent],
  templateUrl: './project-ruleset-picker.component.html',
  styleUrl: './project-ruleset-picker.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectRulesetPickerComponent implements OnInit {
  private readonly rulesetsApi = inject(RulesetsApiService);
  private readonly projectsService = inject(ProjectsService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly host = inject(ElementRef<HTMLElement>);

  readonly projectId = input.required<string>();
  readonly activeRulesetId = input<string | null>(null);

  readonly activeRulesetIdChange = output<string | null>();

  protected readonly rulesets = signal<Ruleset[]>([]);
  protected readonly saving = signal(false);
  protected readonly loadFailed = signal(false);
  protected readonly menuOpen = signal(false);

  protected readonly catalogueRulesets = computed(() =>
    this.rulesets().filter((item) => !item.isPlatformDefault),
  );

  protected readonly platformDefault = computed(
    () => this.rulesets().find((item) => item.isPlatformDefault) ?? null,
  );

  protected readonly selectedLabel = computed(() => {
    const activeId = this.activeRulesetId();
    if (activeId) {
      const match = this.rulesets().find((item) => item.id === activeId);
      if (match) {
        return match.name;
      }
    }
    return this.platformDefault()?.name ?? 'Platform default';
  });

  protected readonly triggerDisabled = computed(
    () => this.saving() || this.loadFailed() || this.rulesets().length === 0,
  );

  ngOnInit(): void {
    this.rulesetsApi
      .listWorkspace()
      .pipe(
        map((response) => response.items),
        catchError(() => {
          this.loadFailed.set(true);
          return of([] as Ruleset[]);
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((items) => this.rulesets.set(items));
  }

  @HostListener('document:click', ['$event'])
  protected onDocumentClick(event: MouseEvent): void {
    if (!this.menuOpen()) {
      return;
    }
    const target = event.target;
    if (!(target instanceof Node)) {
      return;
    }
    if (this.host.nativeElement.contains(target)) {
      return;
    }
    this.menuOpen.set(false);
  }

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    this.menuOpen.set(false);
  }

  protected toggleMenu(): void {
    if (this.triggerDisabled()) {
      return;
    }
    this.menuOpen.update((open) => !open);
  }

  protected isSelected(rulesetId: string | null): boolean {
    return (this.activeRulesetId() ?? null) === rulesetId;
  }

  protected selectRuleset(nextId: string | null, label: string): void {
    if (this.saving()) {
      return;
    }

    const currentId = this.activeRulesetId() ?? null;
    this.menuOpen.set(false);

    if (nextId === currentId) {
      return;
    }

    this.saving.set(true);
    this.projectsService
      .update(this.projectId(), { activeRulesetId: nextId })
      .pipe(
        catchError(() => {
          this.toast.show('Could not update ruleset. Try again.', {
            variant: 'danger',
          });
          return of(null);
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((project) => {
        this.saving.set(false);
        if (!project) {
          return;
        }
        this.activeRulesetIdChange.emit(project.activeRulesetId ?? null);
        this.toast.show(`Ruleset set to “${label}”. Lint is refreshing…`, {
          variant: 'success',
        });
      });
  }
}
