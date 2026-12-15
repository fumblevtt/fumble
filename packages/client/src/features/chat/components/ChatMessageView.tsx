import type { ChatMessage, ChatRollProps, Roll } from '@fumblevtt/sdk';
import { useRoomModules } from '@client/api/modules';
import { usePlayerProfile } from '@client/api/player/useProfile';
import { useRoomUsers } from '@client/api/room/useRoomUsers';
import { useRoomId } from '@client/components/Room/RoomContext';
import { useCharacter, useCharacterTrees } from '@client/features/characters/api/characters';
import { useCharacterActions } from '@client/features/characters/hooks/useCharacterActions';
import { useOpenCharacter } from '@client/features/characters/hooks/useOpenCharacter';
import { useSheetModule } from '@client/hooks/useSheetModule';
import { createLocalize, type LoadedSheetModule } from '@client/lib/sheetModule';
import { formatDate, formatTime, useDateTimeFormatStore } from '@client/stores/dateTimeFormat';
import { userCssColor } from '@client/utils/userAppearance';
import { Caption1, makeStyles, mergeClasses, tokens, Tooltip } from '@fluentui/react-components';
import { LockClosed12Regular } from '@fluentui/react-icons';
import { type ComponentType, Fragment, memo, useMemo } from 'react';
import { audienceLabel } from '../utils/audience';
import { renderChatMarkdown } from '../utils/markdown';
import { useTranslation } from 'react-i18next';
import { ChatUserCard } from './ChatUserCard';

const useStyles = makeStyles({
  article: { minWidth: 0 },
  // The name, who may read it and the time on one line, above the message.
  header: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    columnGap: tokens.spacingHorizontalXS,
  },
  // An emote reads as a sentence, so its name runs inline with the text.
  emoteHeader: { display: 'inline', marginRight: tokens.spacingHorizontalXS },
  time: {
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase100,
    lineHeight: tokens.lineHeightBase300,
    whiteSpace: 'nowrap',
  },
  name: {
    fontSize: tokens.fontSizeBase300,
    fontWeight: tokens.fontWeightSemibold,
    lineHeight: tokens.lineHeightBase300,
    overflowWrap: 'anywhere',
  },
  muted: { color: tokens.colorNeutralForeground3 },
  // A small pill after the name: who else reads it.
  audience: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '3px',
    padding: `0 ${tokens.spacingHorizontalS}`,
    borderRadius: tokens.borderRadiusCircular,
    backgroundColor: tokens.colorPaletteBerryBackground2,
    color: tokens.colorPaletteBerryForeground2,
    fontSize: tokens.fontSizeBase100,
    lineHeight: '18px',
    fontWeight: tokens.fontWeightSemibold,
    verticalAlign: '1px',
    // Wraps inside a narrow chat rather than running out of it.
    maxWidth: '100%',
    boxSizing: 'border-box',
  },
  nameButton: {
    padding: 0,
    border: 'none',
    background: 'none',
    font: 'inherit',
    cursor: 'pointer',
    textAlign: 'left',
    ':hover': { textDecorationLine: 'underline' },
    ':focus-visible': { outline: `2px solid ${tokens.colorStrokeFocus2}`, borderRadius: '2px' },
  },
  emote: { fontStyle: 'italic' },
  edited: { marginLeft: tokens.spacingHorizontalXS, color: tokens.colorNeutralForeground3 },
  // Title, dice and total on one row; the dice wrap below the title when the chat is narrow.
  rollCard: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: tokens.spacingHorizontalM,
    rowGap: tokens.spacingVerticalXXS,
    marginTop: '2px',
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalM}`,
    borderRadius: tokens.borderRadiusLarge,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    backgroundColor: tokens.colorNeutralBackground1,
  },
  rollTitle: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    columnGap: tokens.spacingHorizontalS,
    fontWeight: tokens.fontWeightSemibold,
  },
  rollResult: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: tokens.spacingHorizontalXS,
  },
  die: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: '24px',
    height: '24px',
    padding: '0 4px',
    boxSizing: 'border-box',
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground3,
    fontVariantNumeric: 'tabular-nums',
    fontWeight: tokens.fontWeightSemibold,
  },
  dropped: { opacity: 0.45, textDecorationLine: 'line-through' },
  explodedDie: {
    color: tokens.colorPaletteMarigoldForeground2,
    backgroundColor: tokens.colorPaletteMarigoldBackground1,
  },
  total: {
    marginLeft: 'auto',
    fontSize: tokens.fontSizeBase500,
    lineHeight: tokens.lineHeightBase500,
    fontWeight: tokens.fontWeightBold,
    fontVariantNumeric: 'tabular-nums',
  },
  exploded: {
    color: tokens.colorPaletteMarigoldForeground2,
    fontWeight: tokens.fontWeightSemibold,
  },
  // Inline, so its first paragraph continues the name's line; later blocks start their own.
  text: {
    display: 'inline',
    '& > p:first-child': { display: 'inline' },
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

function TextBody({ text, editedAt, emote }: { text: string; editedAt?: number; emote?: boolean }) {
  const classes = useStyles();
  const { t } = useTranslation();
  const html = useMemo(() => renderChatMarkdown(text), [text]);
  return (
    <>
      <div
        className={mergeClasses(classes.text, emote && classes.emote)}
        // Sanitized: only formatting tags and links survive.
        dangerouslySetInnerHTML={{ __html: html }}
      />
      {editedAt && (
        <Caption1
          italic
          className={classes.edited}
        >
          {t('chat.edited')}
        </Caption1>
      )}
    </>
  );
}

/** The message's time; its date shows on hover. */
export function MessageTime({ at, className }: { at: number; className?: string }) {
  const classes = useStyles();
  const dateFormat = useDateTimeFormatStore((state) => state.dateFormat);
  const timeFormat = useDateTimeFormatStore((state) => state.timeFormat);
  return (
    <Tooltip
      content={`${formatDate(at, dateFormat)} ${formatTime(at, timeFormat)}`}
      relationship="description"
    >
      <time
        className={mergeClasses(classes.time, className)}
        dateTime={new Date(at).toISOString()}
      >
        {formatTime(at, timeFormat)}
      </time>
    </Tooltip>
  );
}

const isEmote = (message: ChatMessage) => message.kind === 'text' && !!message.emote;

/** Whether the message shows its time beside its sender's name; otherwise the chat shows it. */
export const showsTime = (message: ChatMessage, grouped: boolean) => !grouped && !isEmote(message);

function ChatHeader({ message, emote }: { message: ChatMessage; emote: boolean }) {
  const classes = useStyles();
  const { t } = useTranslation();
  const roomId = useRoomId();
  // The tree lists exactly the characters this user may open.
  const { data: trees } = useCharacterTrees(roomId);
  const { data: users } = useRoomUsers(roomId);
  const openCharacter = useOpenCharacter();
  const character = useMemo(
    () =>
      message.characterId
        ? trees?.flatMap((tree) => tree.entries).find((entry) => entry.id === message.characterId)
        : undefined,
    [trees, message.characterId],
  );
  const sender = users?.find((user) => user.id === message.playerId);
  const name = message.characterName ?? message.playerName;
  const label = audienceLabel(message, t);
  // A player who left the room keeps a neutral name.
  const style = sender ? { color: userCssColor(sender) } : undefined;

  const nameElement = (
    <span
      className={classes.name}
      style={style}
    >
      {name}
    </span>
  );
  // A player who left the room is only a name.
  const named = sender ? (
    <ChatUserCard
      user={sender}
      character={
        character && message.characterName
          ? { name: message.characterName, open: () => openCharacter(character) }
          : undefined
      }
    >
      <button
        type="button"
        className={mergeClasses(classes.name, classes.nameButton)}
        style={style}
      >
        {name}
      </button>
    </ChatUserCard>
  ) : (
    nameElement
  );

  return (
    <header className={emote ? classes.emoteHeader : classes.header}>
      {message.characterName && message.characterName !== message.playerName ? (
        // Who sent it: a gamemaster may roll for another player's character.
        <Tooltip
          content={message.playerName}
          relationship="description"
        >
          {named}
        </Tooltip>
      ) : (
        named
      )}
      {label !== null && (
        <>
          {' '}
          <Caption1 className={classes.audience}>
            <LockClosed12Regular aria-hidden />
            {label}
          </Caption1>
        </>
      )}
      {!emote && (
        <>
          <span
            className={classes.time}
            aria-hidden
          >
            ·
          </span>
          <MessageTime at={message.at} />
        </>
      )}
    </header>
  );
}

function RollBody({ roll, newest }: { roll: Roll; newest: boolean }) {
  const { i18n } = useTranslation();
  const roomId = useRoomId();
  const { data: me } = usePlayerProfile(roomId);
  const { data: modules } = useRoomModules(roomId);
  const module = roll.moduleId
    ? modules?.find((candidate) => candidate.enabled && candidate.moduleId === roll.moduleId)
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
  return <RollCard roll={roll} />;
}

/** The host's own look for rolls no module renders. */
function RollCard({ roll }: { roll: Roll }) {
  const classes = useStyles();
  const { t } = useTranslation();
  return (
    <div className={classes.rollCard}>
      <div className={classes.rollTitle}>
        <span>{roll.label}</span>
        {roll.label !== roll.formula && (
          <Caption1 className={classes.muted}>{roll.formula}</Caption1>
        )}
      </div>
      <div className={classes.rollResult}>
        {roll.dice.map((die, index) => {
          const exploded = roll.exploded?.includes(index);
          const chip = (
            <span
              key={index}
              className={mergeClasses(
                classes.die,
                roll.dropped?.includes(index) && classes.dropped,
                exploded && classes.explodedDie,
              )}
            >
              {die}
            </span>
          );
          return exploded ? (
            <Tooltip
              key={index}
              content={t('chat.exploded')}
              relationship="description"
            >
              {chip}
            </Tooltip>
          ) : (
            chip
          );
        })}
      </div>
      <span
        className={classes.total}
        data-roll-total
      >
        {roll.total}
      </span>
    </div>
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
  const classes = useStyles();
  return (
    <article className={classes.article}>
      {/* An emote says what its sender does, so it always starts with their name. */}
      {(!grouped || isEmote(message)) && (
        <ChatHeader
          message={message}
          emote={isEmote(message)}
        />
      )}
      {message.kind === 'text' ? (
        <TextBody
          text={message.text}
          editedAt={message.editedAt}
          emote={message.emote}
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
