import { ChangeDetectionStrategy, Component } from '@angular/core';

@Component({
  selector: 'apiora-logo-tagline',
  standalone: true,
  templateUrl: './logo-tagline.component.html',
  styleUrl: './logo-tagline.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'apiora-logo-tagline',
  },
})
export class LogoTaglineComponent {}
