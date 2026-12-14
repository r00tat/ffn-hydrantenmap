// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithIntl as render } from '../../test-utils/intlRender';
import GroupSwitcher from './GroupSwitcher';

const groups = [
  { id: 'ffa', name: 'FF Musterdorf' },
  { id: 'ffb', name: 'FF Beispielstadt' },
];

describe('GroupSwitcher', () => {
  it('zeigt die gewählte Gruppe und meldet einen Wechsel', () => {
    const onChange = vi.fn();
    render(<GroupSwitcher groups={groups} value="ffa" onChange={onChange} />);
    const combobox = screen.getByRole('combobox');
    expect(combobox).toHaveTextContent('FF Musterdorf');
    expect(screen.getByLabelText('Gruppe')).toBeInTheDocument();

    fireEvent.mouseDown(combobox);
    fireEvent.click(within(screen.getByRole('listbox')).getByText('FF Beispielstadt'));
    expect(onChange).toHaveBeenCalledWith('ffb');
  });

  it('meldet keinen Wechsel auf die schon gewählte Gruppe', () => {
    const onChange = vi.fn();
    render(<GroupSwitcher groups={groups} value="ffa" onChange={onChange} />);
    fireEvent.mouseDown(screen.getByRole('combobox'));
    fireEvent.click(within(screen.getByRole('listbox')).getByText('FF Musterdorf'));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('ist bei nur einer Gruppe sichtbar, aber gesperrt', () => {
    render(<GroupSwitcher groups={[groups[0]]} value="ffa" onChange={vi.fn()} />);
    expect(screen.getByRole('combobox')).toHaveTextContent('FF Musterdorf');
    expect(screen.getByRole('combobox')).toHaveAttribute('aria-disabled', 'true');
  });

  it('bleibt ohne Gruppen und ohne Wahl leer statt zu warnen', () => {
    render(<GroupSwitcher groups={[]} value={undefined} onChange={vi.fn()} />);
    expect(screen.getByRole('combobox')).toHaveAttribute('aria-disabled', 'true');
  });

  it('zeigt eine gewählte Gruppe, die nicht zur Auswahl steht', () => {
    render(<GroupSwitcher groups={groups} value="ffx" onChange={vi.fn()} />);
    expect(screen.getByRole('combobox')).toHaveTextContent('ffx');
  });

  it('rückt Untergruppen nach ihrer Tiefe ein', () => {
    render(
      <GroupSwitcher
        groups={[
          { id: 'ffa', name: 'FF Musterdorf', depth: 0 },
          { id: 'ffa-zug', name: 'Zug 1', depth: 1 },
          { id: 'ffa-gruppe', name: 'Gruppe 1', depth: 2 },
        ]}
        value="ffa"
        onChange={vi.fn()}
      />,
    );
    fireEvent.mouseDown(screen.getByRole('combobox'));
    const listbox = within(screen.getByRole('listbox'));
    const indent = (name: string) =>
      parseFloat(getComputedStyle(listbox.getByText(name).closest('li')!).paddingLeft);
    expect(indent('Zug 1')).toBeGreaterThan(indent('FF Musterdorf'));
    expect(indent('Gruppe 1')).toBeGreaterThan(indent('Zug 1'));
  });

  it('übernimmt eine eigene Beschriftung', () => {
    render(
      <GroupSwitcher groups={groups} value="ffa" onChange={vi.fn()} label="Feuerwehr" />,
    );
    expect(screen.getByLabelText('Feuerwehr')).toBeInTheDocument();
  });
});
