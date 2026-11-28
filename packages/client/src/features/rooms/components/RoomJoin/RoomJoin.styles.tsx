import { makeStyles, tokens } from '@fluentui/react-components';

const MOBILE = '@media (max-width: 600px)';

export const useRoomJoinStyles = makeStyles({
  page: {
    display: 'grid',
    gridTemplateRows: 'auto 1fr',
    height: '100dvh',
    backgroundColor: tokens.colorNeutralBackground2,
    color: tokens.colorNeutralForeground1,
  },
  main: {
    overflowY: 'auto',
  },
  content: {
    boxSizing: 'border-box',
    maxWidth: '760px',
    margin: '0 auto',
    padding: `${tokens.spacingVerticalXXL} 24px 64px`,
    [MOBILE]: {
      padding: `${tokens.spacingVerticalL} 16px 48px`,
    },
  },
  centered: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: tokens.spacingVerticalM,
    paddingTop: '96px',
    textAlign: 'center',
  },

  panel: {
    overflow: 'hidden',
    borderRadius: tokens.borderRadiusXLarge,
    backgroundColor: tokens.colorNeutralBackground1,
    boxShadow: tokens.shadow4,
  },
  cover: {
    display: 'block',
    width: '100%',
    aspectRatio: '2 / 1',
    objectFit: 'cover',
  },
  placeholder: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    height: '200px',
    fontSize: '6rem',
    backgroundColor: tokens.colorNeutralBackground3,
    color: tokens.colorNeutralForeground4,
    [MOBILE]: {
      height: '140px',
      fontSize: '4rem',
    },
  },
  body: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalL,
    padding: `${tokens.spacingVerticalXL} ${tokens.spacingHorizontalXXL} ${tokens.spacingVerticalXXL}`,
    [MOBILE]: {
      padding: tokens.spacingHorizontalL,
    },
  },
  intro: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalS,
  },
  title: {
    margin: 0,
  },
  nextGame: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalXS,
    color: tokens.colorBrandForeground1,
  },
  description: {
    margin: 0,
    whiteSpace: 'pre-wrap',
    color: tokens.colorNeutralForeground2,
  },
  muted: {
    color: tokens.colorNeutralForeground3,
  },
  players: {
    display: 'flex',
    flexDirection: 'column',
    maxWidth: '320px',
    width: '100%',
    margin: '0 auto',
    // Fixed-width columns; `auto-fit` collapses unused ones so the cards stay centered.
    flexWrap: 'wrap',
    gap: tokens.spacingHorizontalM,
  },
  breadcrumbCurrent: {
    maxWidth: '40vw',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
});
