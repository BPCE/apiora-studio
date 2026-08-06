import type { Meta, StoryObj } from '@storybook/angular';
import { ButtonComponent } from '@apiora/angular-ui';

const meta: Meta<ButtonComponent> = {
  title: 'Actions/Button',
  component: ButtonComponent,
  tags: ['autodocs'],
  argTypes: {
    variant: {
      control: 'select',
      options: ['primary', 'secondary', 'ghost', 'ghost-icon', 'icon', 'danger'],
    },
    size: { control: 'select', options: ['xs', 'sm', 'md'] },
    disabled: { control: 'boolean' },
    loading: { control: 'boolean' },
    compact: { control: 'boolean' },
    fullWidth: { control: 'boolean' },
  },
};

export default meta;
type Story = StoryObj<ButtonComponent>;

export const Primary: Story = {
  args: { variant: 'primary', size: 'md' },
  render: (args) => ({
    props: args,
    template: `<apiora-button [variant]="variant" [size]="size" [disabled]="disabled" [loading]="loading" [compact]="compact" [fullWidth]="fullWidth">Save</apiora-button>`,
  }),
};

export const Secondary: Story = {
  args: { variant: 'secondary', size: 'md' },
  render: (args) => ({
    props: args,
    template: `<apiora-button [variant]="variant" [size]="size">Export</apiora-button>`,
  }),
};

export const Icon: Story = {
  args: { variant: 'icon', size: 'md' },
  render: (args) => ({
    props: args,
    template: `<apiora-button [variant]="variant" [size]="size" aria-label="Theme">☀</apiora-button>`,
  }),
};

export const Danger: Story = {
  args: { variant: 'danger', size: 'sm' },
  render: (args) => ({
    props: args,
    template: `<apiora-button [variant]="variant" [size]="size">Delete</apiora-button>`,
  }),
};

export const AllSizes: Story = {
  render: () => ({
    template: `
      <div style="display:flex;gap:0.5rem;flex-wrap:wrap;align-items:center">
        <apiora-button variant="primary" size="xs">XS</apiora-button>
        <apiora-button variant="primary" size="sm">SM</apiora-button>
        <apiora-button variant="primary" size="md">MD</apiora-button>
      </div>
    `,
  }),
};
