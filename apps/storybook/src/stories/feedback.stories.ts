import { signal } from '@angular/core';
import { moduleMetadata, type Meta, type StoryObj } from '@storybook/angular';
import {
  ButtonComponent,
  EmptyStateComponent,
  LoadingOverlayComponent,
  ProblemItemComponent,
  ProblemListComponent,
  SpinnerComponent,
} from '@apiora/angular-ui';
import { ToastDemoComponent } from './toast-demo.component';

const meta: Meta = {
  title: 'Feedback',
  tags: ['autodocs'],
  decorators: [
    moduleMetadata({
      imports: [
        SpinnerComponent,
        EmptyStateComponent,
        LoadingOverlayComponent,
        ProblemListComponent,
        ProblemItemComponent,
        ButtonComponent,
        ToastDemoComponent,
      ],
    }),
  ],
};

export default meta;
type Story = StoryObj;

export const Spinner: Story = {
  render: () => ({
    template: `<apiora-spinner label="Switching workspace" />`,
  }),
};

export const EmptyState: Story = {
  render: () => ({
    template: `
      <apiora-empty-state title="No projects yet" description="Create your first API design to get started.">
        <apiora-button variant="primary">New project</apiora-button>
      </apiora-empty-state>
    `,
  }),
};

export const LoadingOverlay: Story = {
  render: () => ({
    props: { open: signal(true) },
    template: `<apiora-loading-overlay [open]="open()" message="Switching workspace..." />`,
  }),
};

export const ProblemList: Story = {
  render: () => ({
    template: `
      <apiora-problem-list style="max-width:20rem">
        <apiora-problem-item message="Missing required field info.title" meta="L12" severity="error" />
        <apiora-problem-item message="paths./users missing operationId" meta="L48" severity="warning" />
        <apiora-problem-item message="Consider adding license" severity="info" />
        <apiora-problem-item
          message="Attribute does not have the correct type. Should be integer based on attribute name."
          meta="datatypes-missing-integer-format"
          metaTitle="#/paths/~1v1~1organisationRelationships~1search-1byPerson/get/responses/200/content/application~1json/schema/properties/items/items/properties/example"
          severity="error"
        />
      </apiora-problem-list>
    `,
  }),
};

export const ToastDemo: Story = {
  render: () => ({
    template: '<story-toast-demo />',
  }),
  decorators: [
    moduleMetadata({
      imports: [ToastDemoComponent],
    }),
  ],
};
