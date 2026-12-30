// @vitest-environment jsdom
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '../../test-utils/intlRender';
import DataTable, { DataTableColumn, useTableSort } from './DataTable';

interface Row {
  id: string;
  name: string;
}
const ROWS: Row[] = [
  { id: '1', name: 'Berta' },
  { id: '2', name: 'Anton' },
];

function Example({ rows = ROWS }: { rows?: Row[] }) {
  const sort = useTableSort<'id' | 'name'>('id');
  const columns: DataTableColumn<Row, 'id' | 'name'>[] = [
    { id: 'id', label: 'Nr.', sortField: 'id', tight: true, render: (r) => r.id },
    { id: 'name', label: 'Name', sortField: 'name', render: (r) => r.name, input: <input /> },
    { id: 'actions', label: 'Aktionen', render: () => null },
  ];
  const sorted = [...rows].sort(
    (a, b) => a[sort.field].localeCompare(b[sort.field]) * (sort.direction === 'asc' ? 1 : -1),
  );
  return (
    <DataTable
      columns={columns}
      rows={sorted}
      rowKey={(r) => r.id}
      rowState={(r) => ({ domId: `row-${r.id}` })}
      sort={sort}
      empty="Nichts da"
      renderCard={(r) => <span data-testid="card">{r.name}</span>}
    />
  );
}

const names = () =>
  screen
    .getAllByRole('row')
    .slice(2)
    .map((row) => within(row).getAllByRole('cell')[1].textContent);

describe('DataTable', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('sorts by heading and turns around on a second click', async () => {
    const user = userEvent.setup();
    renderWithIntl(<Example />);
    expect(names()).toEqual(['Berta', 'Anton']);
    expect(screen.queryByRole('button', { name: 'Aktionen' })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Name' }));
    expect(names()).toEqual(['Anton', 'Berta']);
    expect(screen.getByRole('columnheader', { name: 'Name' })).toHaveAttribute(
      'aria-sort',
      'ascending',
    );
    await user.click(screen.getByRole('button', { name: 'Name' }));
    expect(names()).toEqual(['Berta', 'Anton']);
  });

  it('lights up entries under the pointer, but not the input row', () => {
    renderWithIntl(<Example />);
    const [, input, first] = screen.getAllByRole('row');
    expect(input).not.toHaveClass('MuiTableRow-hover');
    expect(first).toHaveClass('MuiTableRow-hover');
    expect(first).toHaveAttribute('id', 'row-1');
  });

  it('shows the empty text', () => {
    renderWithIntl(<Example rows={[]} />);
    expect(screen.getByText('Nichts da')).toBeInTheDocument();
  });

  it('shades every other row only when asked to', () => {
    const columns = [{ id: 'name', label: 'Name', render: (r: Row) => r.name }];
    const props = { columns, rows: ROWS, rowKey: (r: Row) => r.id, renderCard: () => null };
    const { unmount } = renderWithIntl(<DataTable {...props} striped />);
    const striped = () =>
      screen.getAllByRole('row').slice(1).map((r) => r.getAttribute('data-striped'));
    expect(striped()).toEqual(['false', 'true']);
    unmount();
    renderWithIntl(<DataTable {...props} />);
    expect(striped()).toEqual([null, null]);
  });

  it('leaves the whole row to renderRow', () => {
    renderWithIntl(
      <DataTable
        columns={[{ id: 'name', label: 'Name', render: () => 'unused' }]}
        rows={ROWS}
        rowKey={(r) => r.id}
        renderCard={() => null}
        renderRow={(r) => (
          <tr data-testid="own">
            <td>{r.name}</td>
          </tr>
        )}
      />,
    );
    expect(screen.getAllByTestId('own').map((r) => r.textContent)).toEqual(['Berta', 'Anton']);
    expect(screen.queryByText('unused')).toBeNull();
  });

  it('shows cards that can be sorted on a narrow screen', async () => {
    vi.stubGlobal('matchMedia', () => ({
      matches: true,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    const user = userEvent.setup();
    renderWithIntl(<Example />);
    const cards = () => screen.getAllByTestId('card').map((c) => c.textContent);
    expect(screen.queryByRole('table')).toBeNull();
    expect(cards()).toEqual(['Berta', 'Anton']);
    await user.click(screen.getByRole('button', { name: 'Aufsteigend' }));
    expect(cards()).toEqual(['Anton', 'Berta']);
  });
});
