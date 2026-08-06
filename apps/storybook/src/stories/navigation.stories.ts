import { moduleMetadata, type Meta, type StoryObj } from '@storybook/angular';
import {
  SegmentComponent,
  SegmentGroupComponent,
  StepNavLinkComponent,
  TopNavLinkComponent,
} from '@apiora/angular-ui';

const meta: Meta = {
  title: 'Navigation',
  tags: ['autodocs'],
  decorators: [
    moduleMetadata({
      imports: [
        TopNavLinkComponent,
        StepNavLinkComponent,
        SegmentComponent,
        SegmentGroupComponent,
      ],
    }),
  ],
};

export default meta;
type Story = StoryObj;

export const TopNav: Story = {
  render: () => ({
    template: `
      <nav style="display:flex;gap:0.25rem;flex-wrap:wrap">
        <apiora-top-nav-link href="#" [active]="true">Projects</apiora-top-nav-link>
        <apiora-top-nav-link href="#">OAS</apiora-top-nav-link>
        <apiora-top-nav-link href="#">Assistant</apiora-top-nav-link>
      </nav>
    `,
  }),
};

export const StepNav: Story = {
  render: () => ({
    template: `
      <nav style="display:flex;gap:0.25rem;flex-wrap:wrap">
        <apiora-step-nav-link href="#" [active]="true">Info</apiora-step-nav-link>
        <apiora-step-nav-link href="#" status="green">Needs</apiora-step-nav-link>
        <apiora-step-nav-link href="#" status="orange">Paths</apiora-step-nav-link>
        <apiora-step-nav-link href="#" [disabled]="true">Endpoints</apiora-step-nav-link>
      </nav>
    `,
  }),
};

export const Segments: Story = {
  render: () => ({
    template: `
      <apiora-segment-group>
        <apiora-segment [selected]="true" value="rest">REST</apiora-segment>
        <apiora-segment [disabled]="true" value="graphql">GraphQL</apiora-segment>
        <apiora-segment value="events">Events</apiora-segment>
      </apiora-segment-group>
    `,
  }),
};
