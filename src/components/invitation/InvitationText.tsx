import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import type { InvitationPreview } from '../../common/groupInvitation';

/** Who invites into which group, and which groups come along. */
export default function InvitationText({
  invitation,
}: {
  invitation: InvitationPreview;
}) {
  const t = useTranslations('invitation');
  const { groupName, invitedByName, parentGroupNames } = invitation;
  return (
    <>
      <Typography>
        {invitedByName
          ? t('invitedBy', { name: invitedByName, group: groupName })
          : t('invited', { group: groupName })}
      </Typography>
      {parentGroupNames.length > 0 && (
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
          {t('parents', { groups: parentGroupNames.join(', ') })}
        </Typography>
      )}
    </>
  );
}
