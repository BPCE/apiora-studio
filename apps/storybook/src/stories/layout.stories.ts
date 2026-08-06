import { moduleMetadata, type Meta, type StoryObj } from '@storybook/angular';
import {
  AppHeaderComponent,
  CardComponent,
  DividerComponent,
  LogoTaglineComponent,
  LogoWordmarkComponent,
  PanelComponent,
  SplitPanelComponent,
  StickyChromeComponent,
} from '@apiora/angular-ui';

const meta: Meta = {
  title: 'Layout',
  tags: ['autodocs'],
  decorators: [
    moduleMetadata({
      imports: [
        AppHeaderComponent,
        StickyChromeComponent,
        PanelComponent,
        CardComponent,
        SplitPanelComponent,
        DividerComponent,
        LogoWordmarkComponent,
        LogoTaglineComponent,
      ],
    }),
  ],
};

export default meta;
type Story = StoryObj;

export const AppHeader: Story = {
  render: () => ({
    template: `
      <apiora-app-header>
        <div apioraHeaderBrand style="display:flex;flex-direction:column;gap:0.25rem">
          <apiora-logo-wordmark />
          <apiora-logo-tagline />
        </div>
        <span apioraHeaderNav>Nav slot</span>
        <span apioraHeaderActions>Actions slot</span>
      </apiora-app-header>
    `,
  }),
};

export const CardInteractive: Story = {
  render: () => ({
    template: `
      <apiora-card [interactive]="true" style="max-width:16rem">
        <strong>Payments API</strong>
        <p style="margin:0.5rem 0 0;font-size:0.75rem;color:var(--apiora-color-text-muted)">OpenAPI 3.1 · 12 paths</p>
      </apiora-card>
    `,
  }),
};

export const SplitPanel: Story = {
  render: () => ({
    template: `
      <div style="height:12rem;border:1px solid var(--apiora-color-border-subtle);border-radius:0.5rem;overflow:hidden">
        <apiora-split-panel [ratio]="40" [stackBelow]="null">
          <div apioraSplitStart style="padding:1rem">Explorer</div>
          <div apioraSplitEnd style="padding:1rem">Editor</div>
        </apiora-split-panel>
      </div>
    `,
  }),
};

export const PanelAndDivider: Story = {
  render: () => ({
    template: `
      <apiora-panel style="padding:1rem;max-width:20rem">
        <p style="margin:0">Panel surface</p>
        <apiora-divider style="margin:1rem 0" />
        <p style="margin:0;font-size:0.875rem">Secondary block</p>
      </apiora-panel>
    `,
  }),
};
