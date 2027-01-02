'use client';

import RefreshIcon from '@mui/icons-material/Refresh';
import Box from '@mui/material/Box';
import IconButton from '@mui/material/IconButton';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import { useCallback, useMemo, useState } from 'react';
import { orderGroupsAsTree } from '../../common/groupHierarchy';
import { UserRecordExtended } from '../../common/users';
import { useSnackbar } from '../../components/providers/SnackbarProvider';
import AdminGuard from '../../components/site/AdminGuard';
import UserRecordExtendedDialog from '../../components/users/UserDialog';
import UserList from '../../components/users/UserList';
import useFirebaseCollection from '../../hooks/useFirebaseCollection';
import useUpdateUser from '../../hooks/useUpdateUser';
import useUserList from '../../hooks/useUserList';
import { Group } from '../groups/groupTypes';

export default function UsersPage() {
  return (
    <AdminGuard>
      <Users />
    </AdminGuard>
  );
}

function Users() {
  const t = useTranslations('users');
  const [showEditUserDialog, setShowEditUserDialog] = useState(false);
  const [editUser, setEditUser] = useState<UserRecordExtended>();
  const [users, fetchUsers] = useUserList();
  const updateApiCall = useUpdateUser();
  const showSnackbar = useSnackbar();

  const groupsArray = useFirebaseCollection<Group>({
    collectionName: 'groups',
    // pathSegments: [firecallId, 'group'],
    // queryConstraints: [orderBy('timestamp', order)],
  });

  // In Baumreihenfolge: Untergruppen direkt unter ihrer Elterngruppe.
  const groups: { [key: string]: string } = useMemo(
    () =>
      Object.fromEntries(
        orderGroupsAsTree(groupsArray).map(({ group: g }) => [g.id, g.name])
      ),
    [groupsArray]
  );

  const updateUser = useCallback(
    async (user: UserRecordExtended, memberGroupIds?: string[]) => {
      console.info(`update user`);
      const result = await updateApiCall(user, memberGroupIds);
      if (result && 'error' in result && result.error === 'notMigrated') {
        showSnackbar(
          t('notMigrated', { name: user.displayName || user.email || user.uid }),
          'warning'
        );
      }
      await fetchUsers();
    },
    [fetchUsers, updateApiCall, showSnackbar, t]
  );

  const authorizeAction = useCallback(
    async (user: UserRecordExtended) => {
      updateUser({
        ...user,
        authorized: !user.authorized,
      } as UserRecordExtended);
    },
    [updateUser]
  );
  const editAction = useCallback(async (user: UserRecordExtended) => {
    setEditUser(user);
    console.info(`edit user`);
    setShowEditUserDialog(true);
  }, []);

  return (
    <>
      <Box sx={{ p: 2, pb: 0 }}>
        <Typography variant="h3" gutterBottom sx={{ fontSize: { xs: '2rem', md: '3rem' } }}>
          {t('title')}{' '}
          <Tooltip title={t('refresh')}>
            <IconButton aria-label={t('refresh')} onClick={() => fetchUsers()}>
              <RefreshIcon />
            </IconButton>
          </Tooltip>
        </Typography>
        <UserList
          users={users}
          groups={groups}
          onToggleAuthorized={authorizeAction}
          onEdit={editAction}
        />
      </Box>
      {showEditUserDialog && editUser && (
        <UserRecordExtendedDialog
          user={editUser}
          groups={groups}
          groupHierarchy={groupsArray}
          onClose={(user, memberGroupIds) => {
            setShowEditUserDialog(false);
            if (user) {
              updateUser(user, memberGroupIds);
            }
          }}
        />
      )}
    </>
  );
}
