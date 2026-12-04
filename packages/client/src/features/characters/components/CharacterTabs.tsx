import { isRoomAdmin } from '@fumblevtt/shared';
import { useRoomModules } from '@client/api/modules';
import { usePlayerProfile } from '@client/api/player/useProfile';
import { useRoomId } from '@client/components/Room/RoomContext';
import { useSheetModule } from '@client/hooks/useSheetModule';
import { createLocalize, type LoadedSheetModule } from '@client/lib/sheetModule';
import { getActiveTab, useTabs } from '@client/stores/tabs';
import { makeStyles, mergeClasses, Spinner, tokens } from '@fluentui/react-components';
import { WarningFilled } from '@fluentui/react-icons';
import { useTranslation } from 'react-i18next';
import { useShallow } from 'zustand/shallow';
import { type CharacterDetail, useCharacter, useCharacterEvents } from '../api/characters';
import { useCharacterActions } from '../hooks/useCharacterActions';

const useStyles = makeStyles({
  area: { backgroundColor: tokens.colorNeutralBackground1 },
  hidden: { display: 'none' },
  // The padding keeps a sheet's page and its shadow clear of the drawer edges.
  tab: {
    width: '100%',
    height: '100%',
    overflow: 'auto',
    boxSizing: 'border-box',
    padding: '16px',
  },
  message: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: tokens.spacingVerticalM,
    height: '100%',
    padding: tokens.spacingHorizontalXXL,
    boxSizing: 'border-box',
    color: tokens.colorNeutralForeground3,
    textAlign: 'center',
  },
  warning: { fontSize: '32px', color: tokens.colorStatusWarningForeground1 },
});

export function CharacterTabs({ className }: { className?: string }) {
  const classes = useStyles();
  useCharacterEvents(useRoomId());
  const characterIds = useTabs(
    useShallow((state) =>
      state.tabs.filter((tab) => tab.kind === 'character').map((tab) => tab.id),
    ),
  );
  const active = useTabs(getActiveTab);
  return (
    <div
      className={mergeClasses(
        className,
        classes.area,
        active?.kind !== 'character' && classes.hidden,
      )}
    >
      {characterIds.map((characterId) => (
        <div
          key={characterId}
          className={mergeClasses(
            classes.tab,
            (active?.kind !== 'character' || active.id !== characterId) && classes.hidden,
          )}
        >
          <CharacterView characterId={characterId} />
        </div>
      ))}
    </div>
  );
}

function Message({ children, warning = false }: { children: string; warning?: boolean }) {
  const classes = useStyles();
  return (
    <div className={classes.message}>
      {warning && <WarningFilled className={classes.warning} />}
      <span>{children}</span>
    </div>
  );
}

export function CharacterView({ characterId }: { characterId: string }) {
  const { t } = useTranslation();
  const roomId = useRoomId();
  const character = useCharacter(roomId, characterId);
  const { data: modules } = useRoomModules(roomId);
  const moduleId = character.data?.moduleId;
  const module = modules?.find((candidate) => candidate.moduleId === moduleId);
  const sheetModule = useSheetModule(character.data?.disabled ? undefined : module);

  if (character.isError) return <Message>{character.error.message}</Message>;
  if (!character.data || !modules) return <Spinner className="mt-8" />;
  if (character.data.disabled || !module?.enabled) {
    return (
      <Message warning>
        {t('characters.disabled.text', { module: module?.title ?? moduleId ?? '?' })}
      </Message>
    );
  }
  if (sheetModule.isError) {
    return (
      <Message warning>{t('modules.loadFailed', { message: sheetModule.error.message })}</Message>
    );
  }
  if (!sheetModule.data) return <Spinner className="mt-8" />;
  return (
    <CharacterSheet
      character={character.data}
      sheetModule={sheetModule.data}
    />
  );
}

function CharacterSheet({
  character,
  sheetModule,
}: {
  character: CharacterDetail;
  sheetModule: LoadedSheetModule;
}) {
  const { i18n } = useTranslation();
  const { data: me } = usePlayerProfile(useRoomId());
  const { onChange, roll } = useCharacterActions(character.id, sheetModule);
  const readOnly = !me || (!isRoomAdmin(me.permission) && character.playerId !== me.id);

  const { Sheet } = sheetModule;
  return (
    <Sheet
      data={character.data}
      onChange={onChange}
      roll={roll}
      readOnly={readOnly}
      localize={createLocalize(sheetModule.translations, i18n.resolvedLanguage ?? 'en-US')}
    />
  );
}
