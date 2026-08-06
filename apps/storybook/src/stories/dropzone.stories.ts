import { moduleMetadata, type Meta, type StoryObj } from '@storybook/angular';
import { DropzoneComponent } from '@apiora/angular-ui';

const meta: Meta<DropzoneComponent> = {
  title: 'Forms/Dropzone',
  component: DropzoneComponent,
  tags: ['autodocs'],
};

export default meta;
type Story = StoryObj<DropzoneComponent>;

export const Default: Story = {
  render: () => ({
    template: `
      <apiora-dropzone style="max-width:24rem" (filesSelected)="onFiles($event)">
        <p style="margin:0;font-size:0.75rem;font-weight:600">Drag and drop your OpenAPI file</p>
        <p style="margin:0.25rem 0 0;font-size:0.6875rem;color:var(--apiora-color-text-muted)">or click to browse</p>
      </apiora-dropzone>
    `,
    props: {
      onFiles: (files: FileList) => {
        // eslint-disable-next-line no-console
        console.log('Selected', files[0]?.name);
      },
    },
  }),
};
