import { showToast } from '@client/components/Toast/toast.service';
import { MenuItem } from '@fluentui/react-components';
import { LinkRegular } from '@fluentui/react-icons';
import { appLink, type AppLinkKind } from '@fumblevtt/shared';
import { useTranslation } from 'react-i18next';

export function CopyLinkMenuItem({ kind, id }: { kind: AppLinkKind; id: string }) {
  const { t } = useTranslation();
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(appLink(kind, id));
      showToast({
        intent: 'success',
        title: t('explorer.linkCopied'),
        text: t('explorer.linkHint'),
      });
    } catch (error) {
      showToast({
        intent: 'error',
        title: t('explorer.copyLinkFailed'),
        text: error instanceof Error ? error.message : undefined,
      });
    }
  };
  return (
    <MenuItem
      icon={<LinkRegular />}
      onClick={() => void copy()}
    >
      {t('explorer.copyLink')}
    </MenuItem>
  );
}
