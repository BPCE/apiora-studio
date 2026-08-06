import { ChangeDetectionStrategy, Component, ViewEncapsulation } from '@angular/core';

@Component({
  selector: 'apiora-problem-list',
  standalone: true,
  templateUrl: './problem-list.component.html',
  styleUrl: './problem-list.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'apiora-problems-list',
    role: 'list',
  },
})
export class ProblemListComponent {}
