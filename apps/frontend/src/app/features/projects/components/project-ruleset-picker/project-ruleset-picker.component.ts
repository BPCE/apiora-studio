import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  OnInit,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, map, of } from 'rxjs';

import type { Ruleset } from '@apiora/contracts';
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
  private readonly destroyRef = inject(DestroyRef);

  readonly projectId = input.required<string>();
  readonly activeRulesetId = input<string | null>(null);

  readonly activeRulesetIdChange = output<string | null>();

  protected readonly rulesets = signal<Ruleset[]>([]);
  protected readonly saving = signal(false);
  protected readonly loadFailed = signal(false);

  protected readonly platformDefaultLabel = computed(() => {
    const name = this.rulesets().find((item) => item.isPlatformDefault)?.name;
    return name ? `Default (${name})` : 'Platform default';
  });

  protected readonly selectValue = computed(() => this.activeRulesetId() ?? '');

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

  protected onSelectChange(event: Event): void {
    const select = event.target as HTMLSelectElement;
    const nextId = select.value === '' ? null : select.value;
    const currentId = this.activeRulesetId() ?? null;
    if (nextId === currentId) {
      return;
    }

    this.saving.set(true);
    this.projectsService
      .update(this.projectId(), { activeRulesetId: nextId })
      .pipe(
        catchError(() => {
          select.value = this.selectValue();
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
      });
  }
}
