import type { Meta, StoryObj } from '@storybook/angular';
import { BadgeComponent } from '@apiora/angular-ui';

const meta: Meta<BadgeComponent> = {
  title: 'Feedback/Badge',
  component: BadgeComponent,
  tags: ['autodocs'],
  argTypes: {
    variant: {
      control: 'select',
      options: ['neutral', 'primary', 'success', 'warning', 'danger', 'info'],
    },
  },
};

export default meta;
type Story = StoryObj<BadgeComponent>;

export const Default: Story = {
  args: { variant: 'primary' },
  render: (args) => ({
    props: args,
    template: `<apiora-badge [variant]="variant">Published</apiora-badge>`,
  }),
};

export const Variants: Story = {
  render: () => ({
    template: `
      <div style="display:flex;gap:0.5rem;flex-wrap:wrap">
        <apiora-badge variant="neutral">Neutral</apiora-badge>
        <apiora-badge variant="primary">Primary</apiora-badge>
        <apiora-badge variant="success">Success</apiora-badge>
        <apiora-badge variant="warning">Warning</apiora-badge>
        <apiora-badge variant="danger">Danger</apiora-badge>
        <apiora-badge variant="info">Info</apiora-badge>
      </div>
    `,
  }),
};
