import { mutationKeys } from '@client/api/mutationKeys';
import { roomApi, type RoomScope } from '@client/api/room/roomApi';
import { showToast } from '@client/components/Toast/toast.service';
import { useDialog } from '@client/components/Dialog/DialogProvider';
import { ResetInviteDialog } from '@client/components/Dialog/ResetInviteDialog';
import {
  Menu,
  type MenuButtonProps,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  SplitButton,
} from '@fluentui/react-components';
import { ArrowSyncRegular, LinkRegular } from '@fluentui/react-icons';
import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

export function InviteLinkButton({ roomId, scope }: { roomId: string; scope: RoomScope }) {
  const { t } = useTranslation();
  const { openDialog } = useDialog();

  const copyLink = useMutation({
    mutationKey: mutationKeys.room(roomId).invite,
    mutationFn: async (reset: boolean) => {
      const invite = roomApi(roomId, scope).invite;
      const response = reset ? await invite.post() : await invite.get();
      if (response.error) throw new Error(t('invite.createFailed'));
      const link = `${window.location.origin}${response.data}`;
      await navigator.clipboard.writeText(link);
      return link;
    },
    onSuccess: (link, reset) =>
      showToast({
        intent: 'success',
        title: t('invite.copied.title'),
        text: reset ? t('invite.reset.text', { link }) : link,
      }),
    onError: (error) =>
      showToast({ intent: 'error', title: t('invite.copyFailed'), text: error.message }),
  });

  return (
    <Menu positioning="below-end">
      <MenuTrigger disableButtonEnhancement>
        {(triggerProps: MenuButtonProps) => (
          <SplitButton
            size="small"
            icon={<LinkRegular />}
            disabled={copyLink.isPending}
            menuButton={{ ...triggerProps, 'aria-label': t('invite.moreOptions') }}
            primaryActionButton={{ onClick: () => copyLink.mutate(false) }}
          >
            {t('invite.copy')}
          </SplitButton>
        )}
      </MenuTrigger>

      <MenuPopover>
        <MenuList>
          <MenuItem
            icon={<ArrowSyncRegular />}
            onClick={async () => {
              if (await openDialog(ResetInviteDialog, {})) copyLink.mutate(true);
            }}
          >
            {t('invite.reset.action')}
          </MenuItem>
        </MenuList>
      </MenuPopover>
    </Menu>
  );
}
