import { usePlayerProfile } from '@client/api/player/useProfile';
import type { RoomScope } from '@client/api/room/roomApi';
import { useRoom } from '@client/api/room/useRoom';
import { useRoomId } from '@client/components/Room/RoomContext';
import { ModulesSection } from './ModulesSection';
import { useUserSettings } from '@client/features/user-settings/components/UserSettings';
import { Permission } from '@fumblevtt/shared';
import {
  Button,
  Caption1,
  Dialog,
  DialogSurface,
  DialogTitle,
  DialogTrigger,
  mergeClasses,
  Text,
} from '@fluentui/react-components';
import {
  Dismiss24Regular,
  People20Regular,
  PuzzlePiece20Regular,
  Settings20Regular,
  ShieldKeyhole20Regular,
} from '@fluentui/react-icons';
import {
  type ReactElement,
  type ReactNode,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import type { RoomManagementProps } from '../types/RoomManagement.types';
import { GeneralSection } from './GeneralSection';
import { InviteLinkButton } from './InviteLinkButton';
import { RolePermissionsTable } from './RolePermissionsTable';
import { useRoomManagementStyles } from './RoomManagement.styles';
import { type SaveSection, SECTIONS, type SectionId, SectionRegistryContext } from './sections';
import { type UserEditing, UsersSection } from './UsersTab';

export type RoomManagementDialogProps = {
  room: {
    id: string;
    name: string;
    description?: string | null;
    image?: string | null;
    nextGameAt?: Date | string | null;
  };
  scope: RoomScope;
  meId?: string;
  isGamemaster: boolean;
  isRoomAdmin: boolean;
  editUser?: UserEditing;
  /** Deletes the room: offered at the end of General. */
  onDelete?: () => void;
  onClose: () => void;
};

const SECTION_ICONS: Record<SectionId, ReactElement> = {
  general: <Settings20Regular />,
  users: <People20Regular />,
  permissions: <ShieldKeyhole20Regular />,
  modules: <PuzzlePiece20Regular />,
};

type ScrollPositions = Record<string, number>;

const SCROLLERS = '[data-scroll-memory]';

function scrollPositions(panel: HTMLElement): ScrollPositions {
  return Object.fromEntries(
    [...panel.querySelectorAll<HTMLElement>(SCROLLERS)].map((element) => [
      element.dataset.scrollMemory ?? '',
      element.scrollTop,
    ]),
  );
}

/**
 * Once the content has its final size, still before it is painted: a field that measures itself
 * on mount changes the height after this commit.
 */
function restoreScroll(panel: HTMLElement, positions: ScrollPositions) {
  for (const element of panel.querySelectorAll<HTMLElement>(SCROLLERS)) {
    const top = positions[element.dataset.scrollMemory ?? ''];
    if (!top) continue;
    const observer = new ResizeObserver(() => {
      element.scrollTop = top;
      observer.disconnect();
    });
    observer.observe(element);
  }
}

/** The same dialog in the room and on the start page; `scope` picks the API it acts through. */
export function RoomManagementDialog({
  room,
  scope,
  meId,
  isGamemaster,
  isRoomAdmin,
  editUser,
  onDelete,
}: RoomManagementDialogProps) {
  const { t, i18n } = useTranslation();
  const classes = useRoomManagementStyles();

  // In the room, only the gamemaster edits the room itself, as its creator does on the start page.
  const sections = SECTIONS.filter(
    (id) =>
      (id !== 'general' || scope === 'account' || isGamemaster) &&
      ((id !== 'permissions' && id !== 'modules') || isRoomAdmin),
  );
  const [section, setSection] = useState<SectionId>(sections[0] ?? 'users');
  const [dirty, setDirty] = useState<Partial<Record<SectionId, boolean>>>({});
  // A new key remounts a section: after saving it starts from the saved state, after discarding
  // from the unchanged one.
  const [versions, setVersions] = useState<Partial<Record<SectionId, number>>>({});
  const [saving, setSaving] = useState(false);
  const [selectedUser, setSelectedUser] = useState<string | null>(null);
  const saves = useRef<Partial<Record<SectionId, SaveSection>>>({});
  const panels = useRef<Partial<Record<SectionId, HTMLDivElement | null>>>({});
  // Remounted sections come back where they were scrolled to.
  const keptScroll = useRef<Partial<Record<SectionId, ScrollPositions>>>({});

  useLayoutEffect(() => {
    for (const id of SECTIONS) {
      const positions = keptScroll.current[id];
      const panel = panels.current[id];
      if (positions && panel) restoreScroll(panel, positions);
    }
    keptScroll.current = {};
  }, [versions]);

  const registry = useMemo(
    () => ({
      setDirty: (id: SectionId, value: boolean) =>
        setDirty((current) => (current[id] === value ? current : { ...current, [id]: value })),
      setSave: (id: SectionId, save: SaveSection | null) => {
        if (save) saves.current[id] = save;
        else delete saves.current[id];
      },
    }),
    [],
  );

  const label = (id: SectionId) => t(`roomManagement.sections.${id}.title`);
  const changed = sections.filter((id) => dirty[id]);
  const remount = (ids: SectionId[]) => {
    for (const id of ids) {
      const panel = panels.current[id];
      if (panel) keptScroll.current[id] = scrollPositions(panel);
    }
    setVersions((current) => ({
      ...current,
      ...Object.fromEntries(ids.map((id) => [id, (current[id] ?? 0) + 1])),
    }));
  };

  const saveAll = async () => {
    setSaving(true);
    try {
      for (const id of changed) {
        const saved = (await saves.current[id]?.()) ?? false;
        if (!saved) {
          // Shows the section that needs attention.
          setSection(id);
          return;
        }
        remount([id]);
      }
    } finally {
      setSaving(false);
    }
  };

  const panel = (id: SectionId, content: ReactNode) =>
    sections.includes(id) && (
      <div
        key={`${id}-${versions[id] ?? 0}`}
        ref={(element) => {
          panels.current[id] = element;
        }}
        className={id === section ? classes.panel : classes.hidden}
        role="tabpanel"
        aria-label={label(id)}
      >
        {content}
      </div>
    );

  return (
    <DialogSurface className={classes.surface}>
      <SectionRegistryContext value={registry}>
        <div className={classes.shell}>
          <DialogTrigger action="close">
            <Button
              className={classes.close}
              appearance="subtle"
              aria-label={t('common.close')}
              icon={<Dismiss24Regular />}
            />
          </DialogTrigger>
          <nav
            className={classes.nav}
            aria-label={t('roomManagement.title')}
          >
            <div className={classes.navHeader}>
              <DialogTitle
                className={classes.navTitle}
                action={null}
              >
                {t('roomManagement.title')}
              </DialogTitle>
              <Text
                weight="semibold"
                className={classes.roomName}
              >
                {room.name}
              </Text>
              {isGamemaster && (
                <span className={classes.invite}>
                  <InviteLinkButton
                    roomId={room.id}
                    scope={scope}
                  />
                </span>
              )}
            </div>
            <div
              className={classes.navItems}
              role="tablist"
              aria-orientation="vertical"
            >
              {sections.map((id) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={id === section}
                  className={mergeClasses(classes.navItem, id === section && classes.navItemActive)}
                  onClick={() => setSection(id)}
                >
                  <span
                    className={classes.navIcon}
                    aria-hidden
                  >
                    {SECTION_ICONS[id]}
                  </span>
                  <span className={classes.navLabel}>{label(id)}</span>
                  {dirty[id] && (
                    <span
                      className={mergeClasses(classes.dirtyDot, classes.navDot)}
                      role="img"
                      aria-label={t('roomManagement.unsaved')}
                    />
                  )}
                </button>
              ))}
            </div>
          </nav>

          <div className={classes.main}>
            {panel(
              'general',
              <GeneralSection
                room={room}
                scope={scope}
                title={label('general')}
                onDelete={onDelete}
              />,
            )}
            {panel(
              'users',
              <UsersSection
                title={label('users')}
                roomId={room.id}
                scope={scope}
                meId={meId}
                isGamemaster={isGamemaster}
                editUser={editUser}
                selectedKey={selectedUser}
                onSelect={setSelectedUser}
              />,
            )}
            {panel(
              'permissions',
              <RolePermissionsTable
                title={label('permissions')}
                roomId={room.id}
                scope={scope}
                isGamemaster={isGamemaster}
              />,
            )}
            {panel(
              'modules',
              <ModulesSection
                title={label('modules')}
                roomId={room.id}
                scope={scope}
              />,
            )}

            <footer className={classes.footer}>
              {changed.length > 0 && (
                <span
                  className={classes.footerStatus}
                  role="status"
                >
                  <span
                    className={classes.dirtyDot}
                    aria-hidden
                  />
                  <Caption1>
                    {t('roomManagement.unsavedIn', {
                      sections: new Intl.ListFormat(i18n.resolvedLanguage, {
                        type: 'conjunction',
                      }).format(changed.map(label)),
                    })}
                  </Caption1>
                </span>
              )}
              <span className={classes.footerActions}>
                {changed.length > 0 ? (
                  <>
                    <Button
                      appearance="secondary"
                      disabled={saving}
                      onClick={() => remount(changed)}
                    >
                      {t('roomManagement.discard')}
                    </Button>
                    <Button
                      appearance="primary"
                      disabled={saving}
                      onClick={() => void saveAll()}
                    >
                      {saving ? t('users.saving') : t('users.saveChanges')}
                    </Button>
                  </>
                ) : (
                  <DialogTrigger
                    disableButtonEnhancement
                    action="close"
                  >
                    <Button appearance="secondary">{t('common.close')}</Button>
                  </DialogTrigger>
                )}
              </span>
            </footer>
          </div>
        </div>
      </SectionRegistryContext>
    </DialogSurface>
  );
}

export function RoomManagement(props: RoomManagementProps) {
  const roomId = useRoomId();
  const { data: room } = useRoom(roomId);
  const { data: me } = usePlayerProfile(roomId);
  const userSettings = useUserSettings();
  const [open, setOpen] = useState(false);
  const isGamemaster = me?.permission === Permission.Gamemaster;

  return (
    <div>
      {typeof props.children === 'function' ? props.children({ open, setOpen }) : props.children}

      {room && (
        <Dialog
          modalType="non-modal"
          open={open}
          onOpenChange={(_event, data) => setOpen(data.open)}
        >
          <RoomManagementDialog
            room={room}
            scope="player"
            meId={me?.id}
            isGamemaster={isGamemaster}
            isRoomAdmin={isGamemaster || me?.permission === Permission.Assistant}
            editUser={userSettings}
            onClose={() => setOpen(false)}
          />
        </Dialog>
      )}
    </div>
  );
}
