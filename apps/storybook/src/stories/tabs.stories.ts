import { moduleMetadata, type Meta, type StoryObj } from '@storybook/angular';
import { TabComponent, TabListComponent, TabPanelComponent } from '@apiora/angular-ui';

const meta: Meta = {
  title: 'Navigation/Tabs',
  tags: ['autodocs'],
  decorators: [
    moduleMetadata({
      imports: [TabListComponent, TabComponent, TabPanelComponent],
    }),
  ],
};

export default meta;
type Story = StoryObj;

export const Workspace: Story = {
  render: () => ({
    props: { tab: 'form' },
    template: `
      <div class="relative border-b border-slate-200 px-4 pt-3 pb-0 dark:border-slate-800">
        <apiora-tab-list variant="workspace" [(selected)]="tab">
          <apiora-tab value="form">API Info</apiora-tab>
          <apiora-tab value="code">Code Editor</apiora-tab>
          <apiora-tab value="assistant">AI Assistant</apiora-tab>
        </apiora-tab-list>
      </div>
    `,
  }),
};

export const Underline: Story = {
  render: () => ({
    props: { tab: 'schema' },
    template: `
      <apiora-tab-list variant="underline" [(selected)]="tab">
        <apiora-tab value="schema">Schema</apiora-tab>
        <apiora-tab value="example">Example</apiora-tab>
        <apiora-tab-panel value="schema"><p>Schema panel</p></apiora-tab-panel>
        <apiora-tab-panel value="example"><p>Example panel</p></apiora-tab-panel>
      </apiora-tab-list>
    `,
  }),
};

export const Panel: Story = {
  render: () => ({
    props: { tab: 'infos' },
    template: `
      <apiora-tab-list variant="panel" [(selected)]="tab">
        <apiora-tab value="infos">Info</apiora-tab>
        <apiora-tab value="params">Params</apiora-tab>
        <apiora-tab value="io">I/O</apiora-tab>
      </apiora-tab-list>
    `,
  }),
};
