import { roomModuleDownloads, useModuleMutations, useRoomModules } from '@client/api/modules';
import type { RoomScope } from '@client/api/room/roomApi';
import { showToast } from '@client/components/Toast/toast.service';
import { SectionLayout } from './SectionLayout';
import { useSectionSave } from './sections';
import { Caption1 } from '@fluentui/react-components';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  downloadIds,
  emptyModuleSelection,
  hasModuleChanges,
  moduleChanges,
  type ModuleRow,
  toggleModule,
  uploadModuleChanges,
} from '@client/features/modules/moduleSelection';
import { useModuleRows } from '@client/features/modules/useModuleRows';
import { ModuleTable } from '@client/features/modules/components/ModuleTable';
import { RemoveModuleDialog } from '@client/features/modules/components/RemoveModuleDialog';

/** The room's modules; changes wait for the room management's Save, except removing one. */
export function ModulesSection({
  title,
  roomId,
  scope,
}: {
  title: string;
  roomId: string;
  scope: RoomScope;
}) {
  const { t } = useTranslation();
  const modules = useRoomModules(roomId, scope);
  const installed = modules.data ?? [];
  const { apply } = useModuleMutations(roomId, scope);
  const [selection, setSelection] = useState(emptyModuleSelection);
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState<ModuleRow | null>(null);
  const downloads = roomModuleDownloads(roomId, scope);
  const rows = useModuleRows(installed, selection);
  const changes = moduleChanges(rows);

  const showError = (error: unknown) =>
    showToast({
      intent: 'error',
      title: t('modules.applyFailed'),
      text: error instanceof Error ? error.message : undefined,
    });

  const remove = ({ key }: ModuleRow) => {
    setRemoving(null);
    apply.mutate(
      { install: [], remove: [key], enabled: {} },
      {
        onSuccess: () => setSelection((current) => toggleModule(current, key, false)),
        onError: showError,
      },
    );
  };

  useSectionSave('modules', hasModuleChanges(changes), async () => {
    setSaving(true);
    try {
      // Picked folders upload only now, then everything is applied at once.
      await apply.mutateAsync(await uploadModuleChanges(changes, downloads.upload));
      void downloads.discard(downloadIds(selection));
      return true;
    } catch (error) {
      showError(error);
      return false;
    } finally {
      setSaving(false);
    }
  });

  return (
    <ModuleTable
      rows={rows}
      selection={selection}
      onChange={setSelection}
      downloads={downloads}
      onRemove={setRemoving}
      // Unknown installed modules would read as off: wait for them.
      disabled={!modules.isSuccess || saving || apply.isPending}
      layout={({ add, list }) => (
        <SectionLayout
          title={title}
          subtitle={t('roomManagement.sections.modules.subtitle')}
          actions={add}
        >
          {modules.isError && <Caption1>{modules.error.message}</Caption1>}
          {list}
          {removing && (
            <RemoveModuleDialog
              title={removing.title}
              onConfirm={() => remove(removing)}
              onClose={() => setRemoving(null)}
            />
          )}
        </SectionLayout>
      )}
    />
  );
}
