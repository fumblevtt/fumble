import { useCan, useIsRoomAdmin } from '@client/api/permissions';
import { useRoomModules } from '@client/api/modules';
import { IconAction } from '@client/components/IconAction';
import { useRoomId } from '@client/components/Room/RoomContext';
import { RolePermission } from '@fumblevtt/shared';
import {
  Button,
  Menu,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  Tooltip,
} from '@fluentui/react-components';
import { PersonAddRegular } from '@fluentui/react-icons';
import { useTranslation } from 'react-i18next';

export function useCanManageCharacters() {
  const roomId = useRoomId();
  const can = useCan(roomId);
  return useIsRoomAdmin(roomId) || can(RolePermission.CreateCharacters);
}

export function useCharacterModules() {
  const roomId = useRoomId();
  const canManage = useCanManageCharacters();
  const { data: modules = [] } = useRoomModules(roomId);
  return canManage ? modules : [];
}

export function NewCharacterMenuItems({ onCreate }: { onCreate: (moduleId: string) => void }) {
  const { t } = useTranslation();
  const modules = useCharacterModules();
  return modules.map((module) => (
    <MenuItem
      key={module.moduleId}
      icon={<PersonAddRegular />}
      onClick={() => onCreate(module.moduleId)}
    >
      {modules.length === 1
        ? t('characters.newCharacter')
        : t('characters.newCharacterOf', { module: module.title })}
    </MenuItem>
  ));
}

export function NewCharacterAction({ onCreate }: { onCreate: (moduleId: string) => void }) {
  const { t } = useTranslation();
  const modules = useCharacterModules();
  const [only] = modules;
  if (!only) return null;
  if (modules.length === 1) {
    return (
      <IconAction
        label={t('characters.newCharacter')}
        icon={<PersonAddRegular />}
        onClick={() => onCreate(only.moduleId)}
      />
    );
  }
  return (
    <Menu>
      <MenuTrigger disableButtonEnhancement>
        <Tooltip
          content={t('characters.newCharacter')}
          relationship="label"
        >
          <Button
            appearance="subtle"
            size="small"
            icon={<PersonAddRegular />}
          />
        </Tooltip>
      </MenuTrigger>
      <MenuPopover>
        <MenuList>
          <NewCharacterMenuItems onCreate={onCreate} />
        </MenuList>
      </MenuPopover>
    </Menu>
  );
}
