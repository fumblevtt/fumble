import type { ChatMessage, ChatRollProps, Roll } from '@fumblevtt/sdk';
import { useRoomModules } from '@client/api/modules';
import { usePlayerProfile } from '@client/api/player/useProfile';
import { useRoomId } from '@client/components/Room/RoomContext';
import { useCharacter, useCharacterTrees } from '@client/features/characters/api/characters';
import { useCharacterActions } from '@client/features/characters/hooks/useCharacterActions';
import { useOpenCharacter } from '@client/features/characters/hooks/useOpenCharacter';
import { useSheetModule } from '@client/hooks/useSheetModule';
import { createLocalize, type LoadedSheetModule } from '@client/lib/sheetModule';
import { formatDate, formatTime, useDateTimeFormatStore } from '@client/stores/dateTimeFormat';
import {
  Caption1,
  Link,
  makeStyles,
  Persona,
  Text,
  tokens,
  Tooltip,
} from '@fluentui/react-components';
import { type ComponentType, Fragment, memo, useMemo } from 'react';
import { renderChatMarkdown } from '../utils/markdown';
import { useTranslation } from 'react-i18next';

// Without an avatar, only the "below" layout stacks the two lines; it centers them otherwise.
const useStyles = makeStyles({
  persona: { justifyItems: 'start' },
  exploded: {
    color: tokens.colorPaletteMarigoldForeground2,
    fontWeight: tokens.fontWeightSemibold,
  },
  text: {
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    '& p, & ul, & ol, & pre, & blockquote': { margin: 0 },
    '& ul, & ol': { paddingLeft: '20px' },
    '& blockquote': {
      paddingLeft: tokens.spacingHorizontalS,
      borderLeft: `3px solid ${tokens.colorNeutralStroke1}`,
      color: tokens.colorNeutralForeground2,
    },
    '& code': {
      fontFamily: tokens.fontFamilyMonospace,
      backgroundColor: tokens.colorNeutralBackground3,
      borderRadius: tokens.borderRadiusSmall,
      padding: '0 2px',
    },
    '& pre': { whiteSpace: 'pre-wrap' },
    '& .mention': {
      color: tokens.colorBrandForeground1,
      backgroundColor: tokens.colorBrandBackground2,
      borderRadius: tokens.borderRadiusSmall,
      padding: '0 2px',
      fontWeight: tokens.fontWeightSemibold,
    },
  },
});

function TextBody({ text, editedAt }: { text: string; editedAt?: number }) {
  const classes = useStyles();
  const { t } = useTranslation();
  const html = useMemo(() => renderChatMarkdown(text), [text]);
  return (
    <>
      <div
        className={classes.text}
        // Sanitized: only formatting tags and links survive.
        dangerouslySetInnerHTML={{ __html: html }}
      />
      {editedAt && <Caption1 italic>{t('chat.edited')}</Caption1>}
    </>
  );
}

function ChatHeader({ message }: { message: ChatMessage }) {
  const classes = useStyles();
  const roomId = useRoomId();
  // The tree lists exactly the characters this user may open.
  const { data: trees } = useCharacterTrees(roomId);
  const openCharacter = useOpenCharacter();
  const character = useMemo(
    () =>
      message.characterId
        ? trees?.flatMap((tree) => tree.entries).find((entry) => entry.id === message.characterId)
        : undefined,
    [trees, message.characterId],
  );
  const timeFormat = useDateTimeFormatStore((state) => state.timeFormat);
  const dateFormat = useDateTimeFormatStore((state) => state.dateFormat);
  const name = message.characterName ?? message.playerName;

  return (
    <header className="flex items-start justify-between gap-2">
      <Persona
        className={classes.persona}
        avatar={null}
        textPosition="below"
        name={name}
        primaryText={
          character ? <Link onClick={() => openCharacter(character)}>{name}</Link> : undefined
        }
        // Who sent it: a gamemaster may roll for another player's character.
        secondaryText={message.characterName ? message.playerName : undefined}
      />
      <Tooltip
        content={`${formatDate(message.at, dateFormat)} ${formatTime(message.at, timeFormat)}`}
        relationship="description"
      >
        <Caption1>
          <time dateTime={new Date(message.at).toISOString()}>
            {formatTime(message.at, timeFormat)}
          </time>
        </Caption1>
      </Tooltip>
    </header>
  );
}

function RollBody({ roll, newest }: { roll: Roll; newest: boolean }) {
  const { i18n } = useTranslation();
  const roomId = useRoomId();
  const { data: me } = usePlayerProfile(roomId);
  const { data: modules } = useRoomModules(roomId);
  const module = roll.moduleId
    ? modules?.find((candidate) => candidate.moduleId === roll.moduleId)
    : undefined;
  const { data: sheetModule } = useSheetModule(module);

  if (sheetModule?.ChatRoll) {
    const { ChatRoll } = sheetModule;
    const props: ChatRollProps = {
      roll,
      localize: createLocalize(sheetModule.translations, i18n.resolvedLanguage ?? 'en-US'),
      children: (
        <>
          {roll.formula}: <DiceTotal roll={roll} />
        </>
      ),
    };
    return newest && roll.characterId && roll.playerId === me?.id ? (
      <SheetChatRoll
        {...props}
        ChatRoll={ChatRoll}
        characterId={roll.characterId}
        sheetModule={sheetModule}
      />
    ) : (
      <ChatRoll {...props} />
    );
  }
  return (
    <Text>
      {roll.label}: <DiceTotal roll={roll} />
    </Text>
  );
}

function SheetChatRoll({
  ChatRoll,
  characterId,
  sheetModule,
  ...props
}: ChatRollProps & {
  ChatRoll: ComponentType<ChatRollProps>;
  characterId: string;
  sheetModule: LoadedSheetModule;
}) {
  const character = useCharacter(useRoomId(), characterId);
  const actions = useCharacterActions(characterId, sheetModule);
  const data = character.data && !character.data.disabled ? character.data.data : undefined;
  return (
    <ChatRoll
      {...props}
      {...(data && { sheet: { data, ...actions } })}
    />
  );
}

function DiceTotal({ roll }: { roll: Roll }) {
  const classes = useStyles();
  const { t } = useTranslation();
  return (
    <>
      {roll.dice.map((die, index) => {
        const value = roll.dropped?.includes(index) ? <s>{die}</s> : die;
        return (
          <Fragment key={index}>
            {index > 0 && ' + '}
            {roll.exploded?.includes(index) ? (
              <Tooltip
                content={t('chat.exploded')}
                relationship="description"
              >
                <span className={classes.exploded}>{value}!</span>
              </Tooltip>
            ) : (
              value
            )}
          </Fragment>
        );
      })}{' '}
      = <strong>{roll.total}</strong>
    </>
  );
}

// Memoized: the chat re-renders on every scroll frame, its messages need not.
export const ChatMessageView = memo(function ChatMessageView({
  message,
  newest = false,
  grouped = false,
}: {
  message: ChatMessage;
  newest?: boolean;
  /** Follows a message of the same sender, whose header it shares. */
  grouped?: boolean;
}) {
  return (
    <article className="flex flex-col">
      {!grouped && <ChatHeader message={message} />}
      {message.kind === 'text' ? (
        <TextBody
          text={message.text}
          editedAt={message.editedAt}
        />
      ) : (
        <RollBody
          roll={message}
          newest={newest}
        />
      )}
    </article>
  );
});
