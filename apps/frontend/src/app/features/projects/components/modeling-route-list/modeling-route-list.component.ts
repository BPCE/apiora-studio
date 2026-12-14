import { CdkDrag } from '@angular/cdk/drag-drop';
import { NgClass } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

import { methodBadgeClass, type OpenApiHttpMethod } from '@apiora/studio-spec';

import {
  isModelingListReorderLocked,
  sortModelingListItems,
  type ModelingListSortMode,
} from '../modeling-list-sort/modeling-list-sort';
import {
  ModelingReorderDirective,
  ModelingReorderHandleDirective,
  type ModelingReorder,
} from '../modeling-reorder/modeling-reorder.directive';

export interface ModelingRouteListItem {
  method: OpenApiHttpMethod;
  path: string;
  action?: string;
}

export type ModelingRouteListKind = 'requestBody' | 'response';

export type ModelingRouteListEmptyState = 'none' | 'no-routes' | 'no-write-routes' | 'fallback';

@Component({
  selector: 'app-modeling-route-list',
  standalone: true,
  imports: [CdkDrag, ModelingReorderDirective, ModelingReorderHandleDirective, NgClass, RouterLink],
  templateUrl: './modeling-route-list.component.html',
  styleUrl: './modeling-route-list.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModelingRouteListComponent {
  readonly reordered = output<ModelingReorder>();
  readonly routes = input.required<ModelingRouteListItem[]>();
  readonly selectedKey = input<string | null>(null);
  readonly editorKind = input<'model' | 'requestBody' | 'response' | 'parameter'>('model');
  readonly filterMethods = input<OpenApiHttpMethod[] | null>(null);
  readonly emptyMessage = input('No matches');
  readonly searchQuery = input('');
  readonly sortMode = input<ModelingListSortMode>('document');
  readonly kind = input<ModelingRouteListKind>('response');
  readonly projectId = input('');

  readonly selectRoute = output<string>();

  protected readonly reorderLocked = computed(() =>
    isModelingListReorderLocked(this.sortMode(), this.searchQuery()),
  );

  protected readonly pathsLink = computed(() => `/workspace/projects/${this.projectId()}/paths`);

  protected readonly emptyState = computed((): ModelingRouteListEmptyState => {
    if (this.visibleRoutes().length > 0) {
      return 'none';
    }
    if (this.routes().length === 0) {
      return 'no-routes';
    }
    const methodFiltered = this.methodFilteredRoutes();
    if (methodFiltered.length === 0 && this.filterMethods()?.length) {
      return 'no-write-routes';
    }
    if (this.searchQuery().trim()) {
      return 'fallback';
    }
    return 'fallback';
  });

  protected routeKeys(): string[] {
    return this.visibleRoutes().map((route) => this.routeKey(route));
  }

  protected visibleRoutes(): ModelingRouteListItem[] {
    return sortModelingListItems(
      this.filteredRoutes(),
      (route) => `${route.path}\0${route.method}`,
      this.sortMode(),
    );
  }

  private filteredRoutes(): ModelingRouteListItem[] {
    const query = this.searchQuery().trim().toLowerCase();
    const routes = this.methodFilteredRoutes();
    if (!query) {
      return routes;
    }
    return routes.filter((route) => {
      const method = route.method.toLowerCase();
      const path = route.path.toLowerCase();
      return method.includes(query) || path.includes(query);
    });
  }

  private methodFilteredRoutes(): ModelingRouteListItem[] {
    const methods = this.filterMethods();
    const routes = this.routes();
    if (!methods?.length) {
      return routes;
    }
    const allowed = new Set(methods.map((method) => method.toUpperCase()));
    return routes.filter((route) => allowed.has(route.method.toUpperCase()));
  }

  protected routeKey(route: ModelingRouteListItem): string {
    return `${route.method.toUpperCase()}:${route.path}`;
  }

  protected methodClass(method: string): string {
    return methodBadgeClass(method);
  }

  protected isSelected(route: ModelingRouteListItem): boolean {
    if (this.editorKind() !== this.kind()) {
      return false;
    }
    const key = this.selectedKey();
    return !!key && key === this.routeKey(route);
  }
}
