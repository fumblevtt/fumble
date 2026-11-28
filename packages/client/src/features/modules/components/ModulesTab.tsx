import { roomModuleDownloads, useModuleMutations, useRoomModules } from '@client/api/modules';
import type { RoomScope } from '@client/api/room/roomApi';
import { showToast } from '@client/components/Toast/toast.service';
import {
  Button,
  Caption1,
  DialogActions,
  DialogContent,
  DialogTrigger,
  makeStyles,
  tokens,
} from '@fluentui/react-components';
import { useMutation } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  downloadIds,
  emptyModuleSelection,
  hasModuleChanges,
  moduleChanges,
  uploadModuleChanges,
} from '../moduleSelection';
import { useModuleRows } from '../useModuleRows';
import { ModuleTable } from './ModuleTable';
import { RemoveModulesDialog, useConfirmModuleRemoval } from './RemoveModulesDialog';

const useStyles = makeStyles({
  content: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalM },
});

export function ModulesTab({
  tabs,
  roomId,
  scope,
}: {
  tabs: ReactNode;
  roomId: string;
  scope: RoomScope;
}) {
  const { t } = useTranslation();
  const classes = useStyles();
  const modules = useRoomModules(roomId, scope);
  const installed = modules.data ?? [];
  const { apply } = useModuleMutations(roomId, scope);
  const [selection, setSelection] = useState(emptyModuleSelection);
  const removal = useConfirmModuleRemoval();
  const downloads = roomModuleDownloads(roomId, scope);
  const rows = useModuleRows(installed, selection);
  const changes = moduleChanges(rows);

  // Picked folders upload only now, then everything is applied at once.
  const saving = useMutation({
    mutationFn: async () => apply.mutateAsync(await uploadModuleChanges(changes, downloads.upload)),
    onSuccess: () => {
      void downloads.discard(downloadIds(selection));
      setSelection(emptyModuleSelection);
      showToast({ intent: 'success', title: t('modules.applied') });
    },
    onError: (error) =>
      showToast({ intent: 'error', title: t('modules.applyFailed'), text: error.message }),
  });

  const save = async () => {
    if (await removal.confirm(changes.remove.map((row) => row.title))) saving.mutate();
  };

  return (
    <>
      <DialogContent>
        {tabs}
        <div className={classes.content}>
          {modules.isError && <Caption1>{modules.error.message}</Caption1>}
          <ModuleTable
            rows={rows}
            selection={selection}
            onChange={setSelection}
            downloads={downloads}
            // Unknown installed modules would read as unchecked: wait for them.
            disabled={!modules.isSuccess || saving.isPending}
          />
        </div>
        <RemoveModulesDialog {...removal.dialogProps} />
      </DialogContent>
      <DialogActions>
        <DialogTrigger
          disableButtonEnhancement
          action="close"
        >
          <Button appearance="secondary">{t('common.cancel')}</Button>
        </DialogTrigger>
        <Button
          appearance="primary"
          disabled={!hasModuleChanges(changes) || saving.isPending}
          onClick={() => void save()}
        >
          {t('common.save')}
        </Button>
      </DialogActions>
    </>
  );
}
