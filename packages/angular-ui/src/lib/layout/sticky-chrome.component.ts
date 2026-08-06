import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
} from '@angular/core';

@Component({
  selector: 'apiora-sticky-chrome',
  standalone: true,
  templateUrl: './sticky-chrome.component.html',
  styleUrl: './sticky-chrome.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'apiora-sticky-chrome',
  },
})
export class StickyChromeComponent {}
