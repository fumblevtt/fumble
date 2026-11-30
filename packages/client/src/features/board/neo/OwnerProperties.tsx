import { useRoomUsers } from '@client/api/room/useRoomUsers';
import { useRoomId } from '@client/components/Room/RoomContext';
import { userAvatarProps } from '@client/utils/userAppearance';
import { fullName, OWNER_KEY, ownerOf } from '@fumblevtt/shared';
import { AvatarGroup, AvatarGroupItem, Field, Tooltip } from '@fluentui/react-components';
import type { PropertyEditorProps } from '@drawback/ui';
import { useTranslation } from 'react-i18next';

/**
 * Owner of the selected elements as a group of room member avatars (a radio group); the
 * owner has a ring. Clicking the owner again leaves the elements without an owner.
 */
export function OwnerProperties({ editor, elements }: PropertyEditorProps) {
  const roomId = useRoomId();
  const { t } = useTranslation();
  const { data: users = [] } = useRoomUsers(roomId);
  const owners = new Set(elements.map((element) => ownerOf(element)));
  const owner = owners.size === 1 ? [...owners][0] : undefined;
  const canChange = elements.every((element) =>
    editor.permissions.can('core.edit.data', element.id),
  );
  if (!canChange) return null;

  const setOwner = (next: string | undefined) =>
    editor.transact(
      (transaction) => {
        for (const element of elements) {
          const { [OWNER_KEY]: _previous, ...data } = element.data ?? {};
          transaction.elements.update(element.id, {
            data: next === undefined ? data : { ...data, [OWNER_KEY]: next },
          });
        }
      },
      { label: 'Change owner' },
    );
  const pick = (userId: string) => setOwner(userId === owner ? undefined : userId);

  return (
    <Field label={t('board.stats.owner')}>
      <AvatarGroup
        layout="spread"
        size={32}
        role="radiogroup"
        aria-label={t('board.stats.owner')}
        // Room for the owner's ring, so selecting an owner does not overflow the panel.
        style={{ padding: 4 }}
      >
        {users.map((user) => {
          const isOwner = user.id === owner;
          return (
            <Tooltip
              key={user.id}
              withArrow
              content={fullName(user)}
              relationship="label"
              positioning="below"
            >
              <AvatarGroupItem
                {...userAvatarProps(user)}
                active={isOwner ? 'active' : 'inactive'}
                activeAppearance="ring"
                role="radio"
                aria-checked={isOwner}
                tabIndex={0}
                style={{ cursor: 'pointer' }}
                onClick={() => pick(user.id)}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter' && event.key !== ' ') return;
                  event.preventDefault();
                  pick(user.id);
                }}
              />
            </Tooltip>
          );
        })}
      </AvatarGroup>
    </Field>
  );
}
