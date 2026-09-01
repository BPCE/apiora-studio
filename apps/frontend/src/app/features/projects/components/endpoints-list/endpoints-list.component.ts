import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { type ApiEndpointForm, methodBadgeClass } from '@apiora/studio-spec';

@Component({
  selector: 'app-endpoints-list',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './endpoints-list.component.html',
  styleUrl: './endpoints-list.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EndpointsListComponent {
  readonly endpoints = input.required<ApiEndpointForm[]>();
  readonly filteredEndpoints = input.required<ApiEndpointForm[]>();
  readonly selectedId = input<string | null>(null);
  readonly searchQuery = input('');

  readonly searchChange = output<string>();
  readonly addEndpoint = output<void>();
  readonly selectEndpoint = output<string>();
  readonly removeEndpoint = output<string>();
  readonly pathChange = output<{ id: string; path: string }>();

  protected methodClass(method: string): string {
    return methodBadgeClass(method);
  }

  protected trackById(_index: number, endpoint: ApiEndpointForm): string {
    return endpoint.id;
  }

  protected missingOperationId(endpoint: ApiEndpointForm): boolean {
    return !endpoint.operationId.trim();
  }
}
