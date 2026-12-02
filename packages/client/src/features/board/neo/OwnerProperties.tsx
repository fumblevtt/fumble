import { useRoomUsers } from '@client/api/room/useRoomUsers';
import { useRoomId } from '@client/components/Room/RoomContext';
import { userAvatarProps } from '@client/utils/userAppearance';
import { displayName, OWNER_KEY, ownerOf, Permission } from '@fumblevtt/shared';
import { Avatar, Caption1, makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import { Checkmark16Regular } from '@fluentui/react-icons';
import type { KeyboardEvent } from 'react';
import { type PropertyEditorProps, Section } from '@drawback/ui';
import type { PlayerDTO } from '@server/modules/player/model';
import { useTranslation } from 'react-i18next';

const ROW_HEIGHT = 32;
/** Rows shown before the list scrolls. */
const VISIBLE_ROWS = 6;

const useStyles = makeStyles({
  list: {
    display: 'flex',
    flexDirection: 'column',
    gap: '1px',
    maxHeight: `${ROW_HEIGHT * VISIBLE_ROWS}px`,
    overflowY: 'auto',
    margin: `0 calc(-1 * ${tokens.spacingHorizontalXS})`,
  },
  row: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    minHeight: `${ROW_HEIGHT}px`,
    padding: `0 ${tokens.spacingHorizontalXS}`,
    border: 'none',
    borderRadius: tokens.borderRadiusMedium,
    background: 'none',
    color: tokens.colorNeutralForeground1,
    font: 'inherit',
    textAlign: 'start',
    cursor: 'pointer',
    ':hover': { backgroundColor: tokens.colorNeutralBackground1Hover },
    ':focus-visible': { outline: `2px solid ${tokens.colorStrokeFocus2}`, outlineOffset: '-2px' },
  },
  checked: {
    backgroundColor: tokens.colorBrandBackground2,
    ':hover': { backgroundColor: tokens.colorBrandBackground2Hover },
  },
  name: {
    flex: '1 1 auto',
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  muted: { color: tokens.colorNeutralForeground3, whiteSpace: 'nowrap' },
  check: { flexShrink: 0, color: tokens.colorBrandForeground1 },
});

/** The room's first gamemaster, who owns whatever has no owner in the room. */
export const mainGamemaster = (users: PlayerDTO[]) =>
  users.find((user) => user.permission === Permission.Gamemaster);

/**
 * Who an element belongs to. Every element has an owner: one without, or whose owner left the
 * room, belongs to the main gamemaster.
 */
export const effectiveOwner = (ownerId: string | undefined, users: PlayerDTO[]) =>
  users.find((user) => user.id === ownerId) ?? mainGamemaster(users);

/** The owner of the selected elements, picked from the room's users. */
export function OwnerProperties({ editor, elements }: PropertyEditorProps) {
  const roomId = useRoomId();
  const { t } = useTranslation();
  const classes = useStyles();
  const { data: users = [] } = useRoomUsers(roomId);
  const canChange = elements.every((element) =>
    editor.permissions.can('core.edit.data', element.id),
  );
  if (!canChange) return null;

  const owners = new Set(elements.map((element) => effectiveOwner(ownerOf(element), users)?.id));
  const owner = owners.size === 1 ? users.find((user) => owners.has(user.id)) : undefined;

  const setOwner = (userId: string) => {
    if (userId === owner?.id) return;
    editor.transact(
      (transaction) => {
        for (const element of elements) {
          transaction.elements.update(element.id, {
            data: { ...element.data, [OWNER_KEY]: userId },
          });
        }
      },
      { label: 'Change owner' },
    );
  };

  // A radio group: arrow keys pick the next or previous user, as they do in any other.
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key];
    if (!step || users.length === 0) return;
    event.preventDefault();
    const index = users.findIndex((user) => user.id === owner?.id);
    const next = users[(index + step + users.length) % users.length];
    if (!next) return;
    setOwner(next.id);
    event.currentTarget.querySelector<HTMLElement>(`[data-user="${next.id}"]`)?.focus();
  };

  return (
    <Section title={t('board.stats.owner')}>
      {/* One click picks the owner: every user is in view, the owner marked. */}
      <div
        className={classes.list}
        role="radiogroup"
        aria-label={t('board.stats.owner')}
        onKeyDown={onKeyDown}
      >
        {users.map((user, index) => {
          const checked = user.id === owner?.id;
          return (
            <button
              key={user.id}
              type="button"
              role="radio"
              aria-checked={checked}
              data-user={user.id}
              // Tab reaches the owner, or the first user when the selection has several.
              tabIndex={checked || (!owner && index === 0) ? 0 : -1}
              className={mergeClasses(classes.row, checked && classes.checked)}
              onClick={() => setOwner(user.id)}
            >
              <Avatar
                {...userAvatarProps(user)}
                size={20}
              />
              <span className={classes.name}>{displayName(user)}</span>
              <Caption1 className={classes.muted}>{t(`roles.${user.permission}`)}</Caption1>
              {checked && <Checkmark16Regular className={classes.check} />}
            </button>
          );
        })}
      </div>
    </Section>
  );
}
