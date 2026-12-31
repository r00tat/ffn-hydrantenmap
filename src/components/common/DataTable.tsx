'use client';

import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import Box from '@mui/material/Box';
import IconButton from '@mui/material/IconButton';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import { SystemStyleObject } from '@mui/system';
import { Theme } from '@mui/material/styles';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TableSortLabel from '@mui/material/TableSortLabel';
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTranslations } from 'next-intl';
import { Fragment, ReactNode, useCallback, useState } from 'react';

export type SortDirection = 'asc' | 'desc';

export interface TableSort<F extends string> {
  field: F;
  direction: SortDirection;
  /** A new field starts ascending, the same one turns around. */
  onSort: (field: F) => void;
}

export function useTableSort<F extends string>(
  initialField: F,
  initialDirection: SortDirection = 'asc',
): TableSort<F> {
  const [{ field, direction }, setSort] = useState({
    field: initialField,
    direction: initialDirection,
  });
  const onSort = useCallback(
    (next: F) =>
      setSort((prev) => ({
        field: next,
        direction: prev.field === next && prev.direction === 'asc' ? 'desc' : 'asc',
      })),
    [],
  );
  return { field, direction, onSort };
}

export interface DataTableColumn<T, F extends string = string> {
  id: string;
  label: string;
  render: (row: T) => ReactNode;
  /** Makes the heading sort by this field. */
  sortField?: F;
  /** As narrow as the content and on one line: numbers, times, buttons. */
  tight?: boolean;
  /** Share of the width, such as '20%'. */
  width?: string;
  /** For columns of inputs, which have no width of their own. */
  minWidth?: number;
  align?: 'center' | 'right';
  /** Padding of the cells: 'none' when the content fills the whole cell. */
  padding?: 'none' | 'checkbox';
  /** Input of the first row, for adding an entry in place. */
  input?: ReactNode;
}

export interface DataTableRowState {
  /** Anchor to scroll to. */
  domId?: string;
  /** Asked for by the search: coloured for a moment. */
  highlighted?: boolean;
  /** Coloured edge: orange while a row waits for something, green when done. */
  accent?: 'open' | 'done';
}

export interface DataTableProps<T, F extends string> {
  columns: DataTableColumn<T, F>[];
  rows: T[];
  rowKey: (row: T, index: number) => string;
  rowState?: (row: T) => DataTableRowState;
  sort?: TableSort<F>;
  /** The row on a narrow screen, where columns no longer fit. */
  renderCard: (row: T) => ReactNode;
  /**
   * For rows that hold state across their cells, such as inputs saved
   * together: returns the whole `TableRow`, the columns only give the
   * headings. `renderCard` then brings its own frame as well.
   */
  renderRow?: (row: T) => ReactNode;
  /** Shades every other row: for wide tables with little text to follow. */
  striped?: boolean;
  /** Scrolls the rows below a fixed heading. */
  maxHeight?: string;
  /** Shown instead of rows. */
  empty?: ReactNode;
}

const stateSx = ({ highlighted, accent }: DataTableRowState) => ({
  transition: 'background-color 0.6s',
  ...(highlighted && { backgroundColor: 'warning.light' }),
  ...(accent && {
    boxShadow: (theme: Theme) =>
      `inset 4px 0 0 ${theme.palette[accent === 'done' ? 'success' : 'warning'].main}`,
  }),
});

/**
 * The table for lists of entries: rows light up under the pointer, headings
 * sort, long text wraps in its column, and below `md` every row is a card.
 *
 * Colours, hover and headings come from the theme, so plain MUI tables look
 * the same (docs/tabellen.md).
 */
export default function DataTable<T, F extends string = string>({
  columns,
  rows,
  rowKey,
  rowState = () => ({}),
  sort,
  renderCard,
  renderRow,
  striped = false,
  maxHeight,
  empty,
}: DataTableProps<T, F>) {
  const t = useTranslations('dataTable');
  const narrow = useMediaQuery((theme: Theme) => theme.breakpoints.down('md'));

  if (narrow) {
    const sortable = columns.filter((column) => column.sortField);
    return (
      <Stack spacing={1}>
        {sort && sortable.length > 0 && rows.length > 1 && (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <TextField
              select
              size="small"
              label={t('sortBy')}
              // The initial order need not be one of the columns.
              value={sortable.some((c) => c.sortField === sort.field) ? sort.field : ''}
              onChange={(e) => sort.onSort(e.target.value as F)}
              sx={{ minWidth: 160 }}
            >
              {sortable.map((column) => (
                <MenuItem key={column.id} value={column.sortField}>
                  {column.label}
                </MenuItem>
              ))}
            </TextField>
            <Tooltip title={t(sort.direction === 'asc' ? 'ascending' : 'descending')}>
              <IconButton
                aria-label={t(sort.direction === 'asc' ? 'ascending' : 'descending')}
                onClick={() => sort.onSort(sort.field)}
              >
                {sort.direction === 'asc' ? <ArrowUpwardIcon /> : <ArrowDownwardIcon />}
              </IconButton>
            </Tooltip>
          </Box>
        )}
        {rows.length === 0 && empty}
        {rows.map((row, index) => {
          if (renderRow) {
            return <Box key={rowKey(row, index)}>{renderCard(row)}</Box>;
          }
          const state = rowState(row);
          return (
            <Paper
              key={rowKey(row, index)}
              id={state.domId}
              variant="outlined"
              sx={{ p: 1.5, overflowWrap: 'anywhere', ...stateSx(state) }}
            >
              {renderCard(row)}
            </Paper>
          );
        })}
      </Stack>
    );
  }

  const cellSx = (column: DataTableColumn<T, F>): SystemStyleObject<Theme> =>
    column.tight
      ? { width: '1%', whiteSpace: 'nowrap' }
      : { width: column.width, minWidth: column.minWidth, overflowWrap: 'anywhere' };

  return (
    <TableContainer component={Paper} variant="outlined" sx={{ maxHeight }}>
      <Table size="small" stickyHeader={!!maxHeight}>
        <TableHead>
          <TableRow>
            {columns.map((column) => {
              const active = !!sort && column.sortField === sort.field;
              return (
                <TableCell
                  key={column.id}
                  align={column.align}
                  // The heading itself never breaks inside a word.
                  sx={{ ...cellSx(column), overflowWrap: 'normal' }}
                  sortDirection={active ? sort.direction : false}
                >
                  {sort && column.sortField ? (
                    <TableSortLabel
                      active={active}
                      direction={active ? sort.direction : 'asc'}
                      onClick={() => sort.onSort(column.sortField as F)}
                    >
                      {column.label}
                    </TableSortLabel>
                  ) : (
                    column.label
                  )}
                </TableCell>
              );
            })}
          </TableRow>
        </TableHead>
        <TableBody sx={{ '& > tr > td': { verticalAlign: 'top' } }}>
          {columns.some((column) => column.input !== undefined) && (
            <TableRow hover={false} sx={{ backgroundColor: 'action.hover' }}>
              {columns.map((column) => (
                <TableCell key={column.id} sx={{ ...cellSx(column), py: 1 }}>
                  {column.input}
                </TableCell>
              ))}
            </TableRow>
          )}
          {rows.length === 0 && empty && (
            <TableRow hover={false}>
              <TableCell colSpan={columns.length}>{empty}</TableCell>
            </TableRow>
          )}
          {rows.map((row, index) => {
            if (renderRow) {
              return <Fragment key={rowKey(row, index)}>{renderRow(row)}</Fragment>;
            }
            const state = rowState(row);
            const shaded = striped && index % 2 === 1;
            return (
              <TableRow
                key={rowKey(row, index)}
                id={state.domId}
                data-striped={striped ? shaded : undefined}
                sx={{
                  ...(shaded && { backgroundColor: 'action.hover' }),
                  ...(striped && {
                    '&.MuiTableRow-hover:hover': { backgroundColor: 'action.focus' },
                  }),
                  ...stateSx(state),
                }}
              >
                {columns.map((column) => (
                  <TableCell
                    key={column.id}
                    align={column.align}
                    padding={column.padding}
                    sx={cellSx(column)}
                  >
                    {column.render(row)}
                  </TableCell>
                ))}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
