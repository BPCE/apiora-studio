import { CommonModule } from '@angular/common';
import { moduleMetadata, type Meta, type StoryObj } from '@storybook/angular';

const meta: Meta = {
  title: 'Foundation/Tokens',
  tags: ['autodocs'],
  decorators: [moduleMetadata({ imports: [CommonModule] })],
};

export default meta;
type Story = StoryObj;

const swatches = [
  { name: 'Primary 500', var: '--apiora-color-primary-500' },
  { name: 'Success', var: '--apiora-color-success-500' },
  { name: 'Warning', var: '--apiora-color-warning-500' },
  { name: 'Danger', var: '--apiora-color-danger-500' },
  { name: 'Page BG', var: '--apiora-color-page-bg' },
  { name: 'Surface raised', var: '--apiora-color-surface-raised' },
];

export const ColorSwatches: Story = {
  render: () => ({
    props: { swatches },
    template: `
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(8rem,1fr));gap:1rem">
        @for (s of swatches; track s.var) {
          <div>
            <div [style.background]="'var(' + s.var + ')'" style="height:3rem;border-radius:0.5rem;border:1px solid var(--apiora-color-border-subtle)"></div>
            <p style="margin:0.5rem 0 0;font-size:0.6875rem">{{ s.name }}</p>
            <code style="font-size:0.625rem;color:var(--apiora-color-text-muted)">{{ s.var }}</code>
          </div>
        }
      </div>
    `,
  }),
};
