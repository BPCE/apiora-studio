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
import { ToastService } from '@apiora/angular-ui';
import { catchError, map, of } from 'rxjs';

import { PLATFORM_DEFAULT_PRESET, type Ruleset } from '@apiora/contracts';

import {
  partitionRulesetOptions,
  platformDefaultRuleset,
} from '../../../../core/rulesets/partition-ruleset-options';
import { RulesetsApiService } from '../../../../core/rulesets/rulesets-api.service';
import { ProjectsService } from '../../services/projects.service';

@Component({
  selector: 'app-project-ruleset-picker',
  standalone: true,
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

  /** When set, selection is persisted on the project. When omitted, only emits. */
  readonly projectId = input<string | null>(null);
  readonly activeRulesetId = input<string | null>(null);

  readonly activeRulesetIdChange = output<string | null>();
  readonly loadFailedChange = output<boolean>();
  readonly selectionStarted = output<void>();
  readonly selectionFailed = output<void>();

  protected readonly rulesets = signal<Ruleset[]>([]);
  protected readonly saving = signal(false);
  protected readonly loadFailed = signal(false);
  protected readonly menuOpen = signal(false);

  protected readonly partitioned = computed(() => partitionRulesetOptions(this.rulesets()));

  protected readonly platformDefault = computed(() => platformDefaultRuleset(this.rulesets()));

  protected readonly selectedLabel = computed(() => {
    const activeId = this.activeRulesetId();

    if (activeId) {
      const match = this.rulesets().find((item) => item.id === activeId);

      if (match) {
        return match.name;
      }
    }

    return this.platformDefault()?.name ?? PLATFORM_DEFAULT_PRESET.name;
  });

  protected readonly triggerDisabled = computed(
    () => this.saving() || this.loadFailed() || this.rulesets().length === 0,
  );

  ngOnInit(): void {
    this.rulesetsApi
      .listWorkspace()
      .pipe(
        map((response) => response.items),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (items) => {
          this.rulesets.set(items);
          this.loadFailed.set(false);
          this.loadFailedChange.emit(false);
        },
        error: () => {
          this.rulesets.set([]);
          this.loadFailed.set(true);
          this.loadFailedChange.emit(true);
        },
      });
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

  protected isSelected(ruleset: Ruleset): boolean {
    const activeId = this.activeRulesetId() ?? null;
    const platform = this.platformDefault();

    if (activeId === null) {
      return platform !== null && ruleset.id === platform.id;
    }

    return activeId === ruleset.id;
  }

  /** Platform default persists as null; other rulesets use their UUID. */
  protected selectionIdFor(ruleset: Ruleset): string | null {
    const platform = this.platformDefault();

    if (platform && ruleset.id === platform.id) {
      return null;
    }

    return ruleset.id;
  }

  protected selectRuleset(ruleset: Ruleset): void {
    if (this.saving() || !ruleset.activeVersionId) {
      return;
    }

    const nextId = this.selectionIdFor(ruleset);
    const currentId = this.activeRulesetId() ?? null;
    this.menuOpen.set(false);

    if (nextId === currentId) {
      return;
    }

    this.selectionStarted.emit();
    const projectId = this.projectId();

    if (!projectId) {
      this.activeRulesetIdChange.emit(nextId);
      return;
    }

    this.saving.set(true);
    this.projectsService
      .update(projectId, { activeRulesetId: nextId })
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
          this.selectionFailed.emit();
          return;
        }

        this.activeRulesetIdChange.emit(project.activeRulesetId ?? null);
        this.toast.show(`Ruleset set to “${ruleset.name}”. Lint is refreshing…`, {
          variant: 'success',
        });
      });
  }
}
