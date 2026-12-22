// @vitest-environment jsdom
import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithIntl as render } from '../../test-utils/intlRender';
import { DataSchemaField } from '../firebase/firestore';
import LabelFieldsSelect from './LabelFieldsSelect';

const schema: DataSchemaField[] = [
  { key: 'co', label: 'CO', unit: 'ppm', type: 'number' },
  { key: 'o2', label: 'O2', unit: '%', type: 'number' },
];

describe('LabelFieldsSelect', () => {
  it('starts with the name and adds a data field', () => {
    const onChange = vi.fn();
    render(
      <LabelFieldsSelect value={undefined} dataSchema={schema} labelsShown onChange={onChange} />,
    );
    const select = screen.getByRole('combobox');
    expect(select).toHaveTextContent('Bezeichnung');
    fireEvent.mouseDown(select);
    fireEvent.click(screen.getByRole('option', { name: 'CO (ppm)' }));
    expect(onChange).toHaveBeenCalledWith(['$name', 'co']);
  });

  it('is disabled while the layer hides its labels', () => {
    render(
      <LabelFieldsSelect value={['co']} dataSchema={schema} labelsShown={false} onChange={vi.fn()} />,
    );
    expect(screen.getByRole('combobox')).toHaveAttribute('aria-disabled', 'true');
  });
});
