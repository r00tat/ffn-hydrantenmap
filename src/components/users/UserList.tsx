'use client';

import BlockIcon from '@mui/icons-material/Block';
import CheckIcon from '@mui/icons-material/Check';
import EditIcon from '@mui/icons-material/Edit';
import FilterListIcon from '@mui/icons-material/FilterList';
import Badge from '@mui/material/Badge';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import Chip from '@mui/material/Chip';
import FormControlLabel from '@mui/material/FormControlLabel';
import IconButton from '@mui/material/IconButton';
import ListItemText from '@mui/material/ListItemText';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import TablePagination from '@mui/material/TablePagination';
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import { useMemo, useRef, useState } from 'react';
import {
  countUserKinds,
  defaultUserFilters,
  feuerwehrName,
  filterUsers,
  sortUsers,
  UserFilters,
  UserSortField,
} from '../../app/users/filterUsers';
import { guestCanWrite, isFirecallGuest } from '../../common/firecallGuest';
import { userMemberGroupIds } from '../../common/userGroupRoles';
import { isLinkUser, isMonitorUser, userKind } from '../../common/userKind';
import { UserRecordExtended } from '../../common/users';
import DataTable, { DataTableColumn, useTableSort } from '../common/DataTable';

export interface UserListProps {
  users: UserRecordExtended[];
  /** Group names by id, in the order of the filter menu. */
  groups: { [key: string]: string };
  onToggleAuthorized: (user: UserRecordExtended) => void;
  onEdit: (user: UserRecordExtended) => void;
}

function UserChips({ user }: { user: UserRecordExtended }) {
  const t = useTranslations('users');
  const monitor = isMonitorUser(user);
  return (
    <>
      {user.isAdmin && <Chip label={t('adminChip')} size="small" color="primary" />}
      {monitor && <Chip label={t('monitorChip')} size="small" />}
      {!monitor && isLinkUser(user) && <Chip label={t('guestChip')} size="small" />}
      {!monitor && isFirecallGuest(user) && (
        <Chip
          label={guestCanWrite(user) ? t('guestWrite') : t('guestReadOnly')}
          size="small"
          variant="outlined"
          color={guestCanWrite(user) ? 'warning' : 'default'}
        />
      )}
      {userKind(user) === 'test' && <Chip label={t('testChip')} size="small" />}
    </>
  );
}

function UserEmail({ user }: { user: UserRecordExtended }) {
  const t = useTranslations('users');
  if (!user.email) return null;
  return (
    <>
      {user.email}
      {!user.emailVerified && (
        <Typography component="span" variant="body2" color="error">
          {' '}
          {t('unverified')}
        </Typography>
      )}
    </>
  );
}

/** Filters, the users themselves and paging that stays in view. */
export default function UserList({
  users,
  groups,
  onToggleAuthorized,
  onEdit,
}: UserListProps) {
  const t = useTranslations('users');
  const [filters, setFilters] = useState(defaultUserFilters);
  const [groupsAnchor, setGroupsAnchor] = useState<null | HTMLElement>(null);
  const [requestedPage, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(25);
  const sort = useTableSort<UserSortField>('name');
  const topRef = useRef<HTMLDivElement>(null);

  const counts = useMemo(() => countUserKinds(users), [users]);
  const filtered = useMemo(
    () => sortUsers(filterUsers(users, filters), sort.field, sort.direction),
    [users, filters, sort.field, sort.direction],
  );
  // A refresh may leave fewer pages than before.
  const page = Math.min(
    requestedPage,
    Math.max(0, Math.ceil(filtered.length / rowsPerPage) - 1),
  );
  const rows = filtered.slice(page * rowsPerPage, (page + 1) * rowsPerPage);

  const changeFilters = (change: Partial<UserFilters>) => {
    setFilters((prev) => ({ ...prev, ...change }));
    setPage(0);
  };

  const groupNames = (user: UserRecordExtended) =>
    userMemberGroupIds(user)
      .map((id) => groups[id])
      .filter(Boolean)
      .join(', ');

  const nameOf = (user: UserRecordExtended) =>
    user.displayName || user.email || user.uid;

  const editButton = (user: UserRecordExtended) => (
    <Tooltip title={t('editUser', { name: nameOf(user) })}>
      <IconButton
        aria-label={t('editUser', { name: nameOf(user) })}
        onClick={() => onEdit(user)}
      >
        <EditIcon />
      </IconButton>
    </Tooltip>
  );

  const columns: DataTableColumn<UserRecordExtended, UserSortField>[] = [
    {
      id: 'actions',
      label: '',
      tight: true,
      render: (user) => {
        const label = user.authorized ? t('deauthorize') : t('authorize');
        return (
          <>
            <Tooltip title={label}>
              <IconButton aria-label={label} onClick={() => onToggleAuthorized(user)}>
                {user.authorized ? (
                  <CheckIcon color="success" />
                ) : (
                  <BlockIcon color="error" />
                )}
              </IconButton>
            </Tooltip>
            {editButton(user)}
          </>
        );
      },
    },
    {
      id: 'name',
      label: t('cols.name'),
      sortField: 'name',
      width: '25%',
      render: (user) => (
        <>
          {user.displayName}
          <Stack direction="row" useFlexGap spacing={0.5} sx={{ flexWrap: 'wrap' }}>
            <UserChips user={user} />
          </Stack>
        </>
      ),
    },
    {
      id: 'email',
      label: t('cols.email'),
      sortField: 'email',
      width: '25%',
      render: (user) => <UserEmail user={user} />,
    },
    {
      id: 'feuerwehr',
      label: t('cols.feuerwehr'),
      sortField: 'feuerwehr',
      render: (user) => (
        <>
          {feuerwehrName(user)}
          {user.description && (
            <Typography variant="body2" color="text.secondary">
              {user.description}
            </Typography>
          )}
        </>
      ),
    },
    { id: 'groups', label: t('cols.groups'), render: groupNames },
  ];

  const renderCard = (user: UserRecordExtended) => {
    const details = [
      [t('cols.feuerwehr'), [feuerwehrName(user), user.description].filter(Boolean).join(' · ')],
      [t('cols.groups'), groupNames(user)],
    ].filter(([, value]) => value);
    return (
      <>
        <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1 }}>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography variant="subtitle1" component="div" sx={{ fontWeight: 600 }}>
              {nameOf(user)}
            </Typography>
            <Typography variant="body2" component="div">
              <UserEmail user={user} />
            </Typography>
          </Box>
          {editButton(user)}
        </Box>
        {details.map(([label, value]) => (
          <Typography key={label} variant="body2" sx={{ mt: 0.5 }}>
            <Typography component="span" variant="body2" color="text.secondary">
              {label}:
            </Typography>{' '}
            {value}
          </Typography>
        ))}
        <Stack
          direction="row"
          useFlexGap
          spacing={0.5}
          sx={{ flexWrap: 'wrap', alignItems: 'center', mt: 1 }}
        >
          <Chip
            size="small"
            variant="outlined"
            icon={user.authorized ? <CheckIcon /> : <BlockIcon />}
            color={user.authorized ? 'success' : 'error'}
            label={user.authorized ? t('authorizedChip') : t('blockedChip')}
          />
          <UserChips user={user} />
          <Button size="small" sx={{ ml: 'auto' }} onClick={() => onToggleAuthorized(user)}>
            {user.authorized ? t('deauthorize') : t('authorize')}
          </Button>
        </Stack>
      </>
    );
  };

  return (
    <>
      <Stack
        ref={topRef}
        direction={{ xs: 'column', sm: 'row' }}
        useFlexGap
        spacing={1}
        sx={{ flexWrap: 'wrap', alignItems: { sm: 'center' }, mb: 1 }}
      >
        <TextField
          size="small"
          type="search"
          label={t('search')}
          placeholder={t('searchHint')}
          value={filters.search}
          onChange={(e) => changeFilters({ search: e.target.value })}
          sx={{ flex: { sm: '1 1 280px' }, maxWidth: { sm: 480 } }}
        />
        <Box>
          <Badge badgeContent={filters.groups.length} color="primary">
            <Button
              variant="outlined"
              startIcon={<FilterListIcon />}
              onClick={(e) => setGroupsAnchor(e.currentTarget)}
            >
              {t('filterByGroups')}
            </Button>
          </Badge>
        </Box>
        <Menu
          anchorEl={groupsAnchor}
          open={Boolean(groupsAnchor)}
          onClose={() => setGroupsAnchor(null)}
        >
          {Object.entries(groups).map(([id, name]) => (
            <MenuItem
              key={id}
              dense
              onClick={() =>
                changeFilters({
                  groups: filters.groups.includes(id)
                    ? filters.groups.filter((g) => g !== id)
                    : [...filters.groups, id],
                })
              }
            >
              <Checkbox checked={filters.groups.includes(id)} size="small" />
              <ListItemText primary={name} />
            </MenuItem>
          ))}
        </Menu>
        <FormControlLabel
          control={
            <Checkbox
              size="small"
              checked={filters.showLinkUsers}
              onChange={(e) => changeFilters({ showLinkUsers: e.target.checked })}
            />
          }
          label={t('showLinkUsers', { count: counts.linkUsers })}
        />
        <FormControlLabel
          control={
            <Checkbox
              size="small"
              checked={filters.showTestUsers}
              onChange={(e) => changeFilters({ showTestUsers: e.target.checked })}
            />
          }
          label={t('showTestUsers', { count: counts.testUsers })}
        />
      </Stack>
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(user) => user.uid}
        sort={sort}
        renderCard={renderCard}
        empty={<Typography color="text.secondary">{t('empty')}</Typography>}
      />
      {/* Sticks to the bottom of the page, so paging needs no scrolling. */}
      <Paper
        square
        elevation={3}
        sx={{
          position: 'sticky',
          bottom: 0,
          zIndex: 1,
          mt: 1,
          mx: { xs: -2, md: 0 },
          pb: 'var(--safe-area-inset-bottom, env(safe-area-inset-bottom, 0px))',
        }}
      >
        <TablePagination
          component="div"
          count={filtered.length}
          page={page}
          onPageChange={(_event, next) => {
            setPage(next);
            topRef.current?.scrollIntoView?.({ block: 'start' });
          }}
          rowsPerPage={rowsPerPage}
          onRowsPerPageChange={(e) => {
            setRowsPerPage(parseInt(e.target.value, 10));
            setPage(0);
          }}
          rowsPerPageOptions={[10, 25, 50, 100]}
          labelRowsPerPage={t('rowsPerPage')}
          getItemAriaLabel={(type) => t(type === 'next' ? 'nextPage' : 'previousPage')}
          labelDisplayedRows={({ from, to, count }) => t('pagination', { from, to, count })}
          sx={{
            // Label, selection and range together pushed the buttons out of a
            // narrow screen.
            '& .MuiTablePagination-selectLabel': { display: { xs: 'none', sm: 'block' } },
            '& .MuiTablePagination-input': { ml: { xs: 0, sm: 1 }, mr: { xs: 1, sm: 4 } },
            '& .MuiTablePagination-actions': { ml: { xs: 1, sm: 2.5 }, flexShrink: 0 },
          }}
        />
      </Paper>
    </>
  );
}
