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
import { ReactNode, useCallback, useState } from 'react';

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
  /** Input of the first row, for adding an entry in place. */
  input?: ReactNode;
}

export interface DataTableRowState {
  /** Anchor to scroll to. */
  domId?: string;
  /** Asked for by the search: coloured for a moment. */
  highlighted?: boolean;
  /** Coloured edge for a row that waits for something. */
  accent?: boolean;
}

export interface DataTableProps<T, F extends string> {
  columns: DataTableColumn<T, F>[];
  rows: T[];
  rowKey: (row: T, index: number) => string;
  rowState?: (row: T) => DataTableRowState;
  sort?: TableSort<F>;
  /** The row on a narrow screen, where columns no longer fit. */
  renderCard: (row: T) => ReactNode;
  /** Shown instead of rows. */
  empty?: ReactNode;
}

const stateSx = ({ highlighted, accent }: DataTableRowState) => ({
  transition: 'background-color 0.6s',
  ...(highlighted && { backgroundColor: 'warning.light' }),
  ...(accent && {
    boxShadow: (theme: Theme) => `inset 4px 0 0 ${theme.palette.warning.main}`,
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
              value={sort.field}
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
      : { width: column.width, overflowWrap: 'anywhere' };

  return (
    <TableContainer component={Paper} variant="outlined">
      <Table size="small">
        <TableHead>
          <TableRow>
            {columns.map((column) => {
              const active = !!sort && column.sortField === sort.field;
              return (
                <TableCell
                  key={column.id}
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
            const state = rowState(row);
            return (
              <TableRow key={rowKey(row, index)} id={state.domId} sx={stateSx(state)}>
                {columns.map((column) => (
                  <TableCell key={column.id} sx={cellSx(column)}>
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
