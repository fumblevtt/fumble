import { useRoomUsers } from '@client/api/room/useRoomUsers';
import { useRoomId } from '@client/components/Room/RoomContext';
import { fullName, OWNER_KEY, ownerOf } from '@fumblevtt/shared';
import { Field, Select } from '@fluentui/react-components';
import type { PropertyEditorProps } from '@neo-excalidraw/ui';
import { useTranslation } from 'react-i18next';

const NOBODY = '';

export function OwnerProperties({ editor, elements }: PropertyEditorProps) {
  const roomId = useRoomId();
  const { t } = useTranslation();
  const { data: users = [] } = useRoomUsers(roomId);
  const owners = new Set(elements.map((element) => ownerOf(element) ?? NOBODY));
  const value = owners.size === 1 ? ([...owners][0] ?? NOBODY) : undefined;
  const canChange = elements.every((element) =>
    editor.permissions.can('core.edit.data', element.id),
  );
  if (!canChange) return null;

  const setOwner = (owner: string) =>
    editor.transact(
      (transaction) => {
        for (const element of elements) {
          const { [OWNER_KEY]: _previous, ...data } = element.data ?? {};
          transaction.elements.update(element.id, {
            data: owner === NOBODY ? data : { ...data, [OWNER_KEY]: owner },
          });
        }
      },
      { label: 'Change owner' },
    );

  return (
    <Field label={t('board.stats.owner')}>
      <Select
        value={value ?? NOBODY}
        onChange={(_, data) => setOwner(data.value)}
      >
        <option value={NOBODY}>{t('board.owner.nobody')}</option>
        {users.map((user) => (
          <option
            key={user.id}
            value={user.id}
          >
            {fullName(user)}
          </option>
        ))}
      </Select>
    </Field>
  );
}
