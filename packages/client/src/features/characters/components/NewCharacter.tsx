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
import type { ReactElement } from 'react';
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

type ModulePickerProps = {
  icon: ReactElement;
  label: string;
  labelOf: (module: string) => string;
  onPick: (moduleId: string) => void;
};

export function ModuleMenuItems({ icon, label, labelOf, onPick }: ModulePickerProps) {
  const modules = useCharacterModules();
  return modules.map((module) => (
    <MenuItem
      key={module.moduleId}
      icon={icon}
      onClick={() => onPick(module.moduleId)}
    >
      {modules.length === 1 ? label : labelOf(module.title)}
    </MenuItem>
  ));
}

export function ModuleAction(props: ModulePickerProps) {
  const modules = useCharacterModules();
  const [only] = modules;
  if (!only) return null;
  if (modules.length === 1) {
    return (
      <IconAction
        label={props.label}
        icon={props.icon}
        onClick={() => props.onPick(only.moduleId)}
      />
    );
  }
  return (
    <Menu>
      <MenuTrigger disableButtonEnhancement>
        <Tooltip
          content={props.label}
          relationship="label"
        >
          <Button
            appearance="subtle"
            size="small"
            icon={props.icon}
          />
        </Tooltip>
      </MenuTrigger>
      <MenuPopover>
        <MenuList>
          <ModuleMenuItems {...props} />
        </MenuList>
      </MenuPopover>
    </Menu>
  );
}

export function NewCharacterMenuItems({ onCreate }: { onCreate: (moduleId: string) => void }) {
  const { t } = useTranslation();
  return (
    <ModuleMenuItems
      icon={<PersonAddRegular />}
      label={t('characters.newCharacter')}
      labelOf={(module) => t('characters.newCharacterOf', { module })}
      onPick={onCreate}
    />
  );
}

export function NewCharacterAction({ onCreate }: { onCreate: (moduleId: string) => void }) {
  const { t } = useTranslation();
  return (
    <ModuleAction
      icon={<PersonAddRegular />}
      label={t('characters.newCharacter')}
      labelOf={(module) => t('characters.newCharacterOf', { module })}
      onPick={onCreate}
    />
  );
}
