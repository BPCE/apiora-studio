import { ChangeDetectionStrategy, Component } from '@angular/core';

@Component({
  selector: 'apiora-app-header',
  standalone: true,
  templateUrl: './app-header.component.html',
  styleUrl: './app-header.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'apiora-app-header',
    role: 'banner',
  },
})
export class AppHeaderComponent {}
