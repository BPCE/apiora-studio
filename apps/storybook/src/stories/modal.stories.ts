import { moduleMetadata, type Meta, type StoryObj } from '@storybook/angular';
import {
  ButtonComponent,
  ModalBodyComponent,
  ModalComponent,
  ModalFooterComponent,
  ModalHeaderComponent,
} from '@apiora/angular-ui';
import { ModalDemoComponent } from './modal-demo.component';

const meta: Meta = {
  title: 'Overlays/Modal',
  tags: ['autodocs'],
  decorators: [
    moduleMetadata({
      imports: [
        ModalComponent,
        ModalHeaderComponent,
        ModalBodyComponent,
        ModalFooterComponent,
        ButtonComponent,
        ModalDemoComponent,
      ],
    }),
  ],
};

export default meta;
type Story = StoryObj;

export const ImportDialog: Story = {
  render: () => ({
    template: '<story-modal-demo />',
  }),
};
