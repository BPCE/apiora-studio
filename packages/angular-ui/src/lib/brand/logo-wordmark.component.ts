import { ChangeDetectionStrategy, Component } from '@angular/core';

@Component({
  selector: 'apiora-logo-wordmark',
  standalone: true,
  templateUrl: './logo-wordmark.component.html',
  styleUrl: './logo-wordmark.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'apiora-logo-wordmark',
  },
})
export class LogoWordmarkComponent {}
