import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { moduleMetadata, type Meta, type StoryObj } from '@storybook/angular';
import {
  CheckboxComponent,
  FieldComponent,
  InputComponent,
  LabelComponent,
  RadioComponent,
  RadioGroupComponent,
  SelectComponent,
  SwitchComponent,
  TextareaComponent,
} from '@apiora/angular-ui';

const meta: Meta = {
  title: 'Forms/Controls',
  tags: ['autodocs'],
  decorators: [
    moduleMetadata({
      imports: [
        ReactiveFormsModule,
        LabelComponent,
        InputComponent,
        TextareaComponent,
        SelectComponent,
        CheckboxComponent,
        FieldComponent,
        RadioGroupComponent,
        RadioComponent,
        SwitchComponent,
      ],
    }),
  ],
};

export default meta;
type Story = StoryObj;

export const InputSizes: Story = {
  render: () => ({
    template: `
      <div style="display:grid;gap:1rem;max-width:24rem">
        <apiora-input size="md" placeholder="Medium input" />
        <apiora-input size="sm" placeholder="Small input" />
        <apiora-input mono placeholder="Mono / slug" />
      </div>
    `,
  }),
};

export const FieldWithHint: Story = {
  render: () => ({
    template: `
      <apiora-field label="API title" controlId="api-title" [required]="true" hint="Shown in the workspace catalog.">
        <apiora-input id="api-title" placeholder="Payments API" />
      </apiora-field>
    `,
  }),
};

export const CheckboxAndSwitch: Story = {
  render: () => ({
    props: {
      terms: new FormControl(false),
      notifications: new FormControl(true),
    },
    template: `
      <div style="display:grid;gap:1rem;max-width:24rem">
        <apiora-checkbox [formControl]="terms">Accept terms</apiora-checkbox>
        <apiora-switch [formControl]="notifications" ariaLabel="Notifications">Email alerts</apiora-switch>
      </div>
    `,
  }),
};

export const RadioGroup: Story = {
  render: () => ({
    props: { version: new FormControl('3.1') },
    template: `
      <apiora-radio-group [formControl]="version">
        <apiora-radio value="3.0">OpenAPI 3.0</apiora-radio>
        <apiora-radio value="3.1">OpenAPI 3.1</apiora-radio>
      </apiora-radio-group>
    `,
  }),
};

export const SelectAndTextarea: Story = {
  render: () => ({
    template: `
      <div style="display:grid;gap:1rem;max-width:24rem">
        <apiora-select>
          <option value="">Pick ruleset</option>
          <option value="default">Default OAS</option>
        </apiora-select>
        <apiora-textarea placeholder="Description" rows="4"></apiora-textarea>
      </div>
    `,
  }),
};
