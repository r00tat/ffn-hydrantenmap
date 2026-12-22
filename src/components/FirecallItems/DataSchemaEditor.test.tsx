// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithIntl as render } from '../../test-utils/intlRender';
import { DataSchemaField } from '../firebase/firestore';

vi.mock('../firebase/importUtils', () => ({ slugify: (s: string) => s }));

import DataSchemaEditor from './DataSchemaEditor';

const schema: DataSchemaField[] = [
  { key: 'co', label: 'CO', unit: 'ppm', type: 'number' },
  { key: 'o2', label: 'O2', unit: '%', type: 'number' },
];
const onChange = vi.fn();
const onLabelKeysChange = vi.fn();

function show(labelKeys?: string[]) {
  render(
    <DataSchemaEditor
      dataSchema={schema}
      onChange={onChange}
      labelKeys={labelKeys}
      onLabelKeysChange={onLabelKeysChange}
    />,
  );
}

describe('DataSchemaEditor map label', () => {
  beforeEach(() => vi.clearAllMocks());

  it('selects fields in the order of the schema', () => {
    show(['o2']);
    const co = screen.getByRole('checkbox', { name: 'CO im Karten-Label anzeigen' });
    expect(co).not.toBeChecked();
    expect(screen.getByRole('checkbox', { name: /^O2/ })).toBeChecked();
    fireEvent.click(co);
    expect(onLabelKeysChange).toHaveBeenCalledWith(['co', 'o2']);
  });

  it('replaces the name with the first field, but allows both', () => {
    show(['$name']);
    fireEvent.click(screen.getByRole('checkbox', { name: /^CO/ }));
    expect(onLabelKeysChange).toHaveBeenLastCalledWith(['co']);
    cleanup();
    show(['co']);
    fireEvent.click(screen.getByRole('checkbox', { name: /^Bezeichnung/ }));
    expect(onLabelKeysChange).toHaveBeenLastCalledWith(['$name', 'co']);
  });

  it('can remove the name', () => {
    show(['$name', 'co']);
    fireEvent.click(screen.getByRole('checkbox', { name: /^Bezeichnung/ }));
    expect(onLabelKeysChange).toHaveBeenCalledWith(['co']);
  });

  it('keeps the selection when a key is renamed', () => {
    show(['co']);
    fireEvent.change(screen.getAllByLabelText('Key')[0], { target: { value: 'co2' } });
    expect(onLabelKeysChange).toHaveBeenCalledWith(['co2']);
  });

  it('offers no choice where there are no map labels', () => {
    show();
    expect(screen.queryByRole('checkbox')).toBeNull();
  });
});
