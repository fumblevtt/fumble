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
import {
  Caption1,
  Link,
  makeStyles,
  mergeClasses,
  tokens,
  Tooltip,
} from '@fluentui/react-components';
import { LockClosedRegular } from '@fluentui/react-icons';
import { type ComponentType, Fragment, memo, useMemo } from 'react';
import { audienceLabel } from '../utils/audience';
import { renderChatMarkdown } from '../utils/markdown';
import { useTranslation } from 'react-i18next';

const useStyles = makeStyles({
  article: { display: 'flex', flexDirection: 'column', gap: '2px', minWidth: 0 },
  // One line: name, time and audience, wrapping only when narrow.
  header: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    columnGap: tokens.spacingHorizontalS,
    minWidth: 0,
  },
  name: {
    fontSize: tokens.fontSizeBase300,
    fontWeight: tokens.fontWeightSemibold,
    lineHeight: tokens.lineHeightBase300,
    overflowWrap: 'anywhere',
  },
  muted: { color: tokens.colorNeutralForeground3 },
  audience: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '2px',
    color: tokens.colorPaletteBerryForeground1,
  },
  rollCard: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXXS,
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
    fontSize: tokens.fontSizeHero700,
    lineHeight: tokens.lineHeightHero700,
    fontWeight: tokens.fontWeightBold,
    fontVariantNumeric: 'tabular-nums',
  },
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
  const timeFormat = useDateTimeFormatStore((state) => state.timeFormat);
  const dateFormat = useDateTimeFormatStore((state) => state.dateFormat);
  const name = message.characterName ?? message.playerName;
  const label = audienceLabel(message, t);
  // A player who left the room keeps a neutral name.
  const style = sender ? { color: userCssColor(sender) } : undefined;

  return (
    <header className={classes.header}>
      {character ? (
        <Link
          className={classes.name}
          style={style}
          onClick={() => openCharacter(character)}
        >
          {name}
        </Link>
      ) : (
        <span
          className={classes.name}
          style={style}
        >
          {name}
        </span>
      )}
      <Tooltip
        content={`${formatDate(message.at, dateFormat)} ${formatTime(message.at, timeFormat)}`}
        relationship="description"
      >
        <Caption1 className={classes.muted}>
          <time dateTime={new Date(message.at).toISOString()}>
            {formatTime(message.at, timeFormat, false)}
          </time>
        </Caption1>
      </Tooltip>
      {label !== null && (
        <Caption1 className={classes.audience}>
          <LockClosedRegular aria-hidden />
          {label}
        </Caption1>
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
        <span className={classes.total}>{roll.total}</span>
      </div>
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
