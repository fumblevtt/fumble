import { createFocusOutlineStyle, makeStyles, tokens } from '@fluentui/react-components';
import { transition } from '@client/lib/motion';

export const MOBILE_QUERY = '(max-width: 600px)';
const MOBILE = `@media ${MOBILE_QUERY}`;
const FLOATING_SEARCH_SPACE = '104px';
const pillFocusLine = (height: number) => ({
  '::after': {
    height: `${height / 2}px`,
    borderBottomLeftRadius: `${height / 2}px`,
    borderBottomRightRadius: `${height / 2}px`,
  },
});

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
  body: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalL,
    padding: `${tokens.spacingVerticalXL} ${tokens.spacingHorizontalXXL} ${tokens.spacingVerticalXXL}`,
    [MOBILE]: {
      padding: tokens.spacingHorizontalL,
    },
  },
  title: {
    margin: 0,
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

  stagePage: {
    position: 'relative',
    isolation: 'isolate',
  },
  backdrop: {
    position: 'fixed',
    inset: 0,
    zIndex: -1,
    backgroundPosition: 'center',
    backgroundSize: 'cover',
    filter: 'blur(18px)',
    transform: 'scale(1.1)',
    // Tints the image toward the theme's background, so text stays readable in light and dark.
    '::after': {
      content: '""',
      position: 'absolute',
      inset: 0,
      backgroundColor: tokens.colorNeutralBackground2,
      opacity: 0.78,
    },
  },
  stage: {
    boxSizing: 'border-box',
    maxWidth: '1040px',
    margin: '0 auto',
    padding: `${tokens.spacingVerticalXXXL} 24px 64px`,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: tokens.spacingVerticalXXXL,
    textAlign: 'center',
    [MOBILE]: {
      padding: `${tokens.spacingVerticalL} 20px ${FLOATING_SEARCH_SPACE}`,
      gap: tokens.spacingVerticalXL,
    },
  },
  hero: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: tokens.spacingVerticalM,
    maxWidth: '820px',
  },
  heroTitle: {
    margin: `${tokens.spacingVerticalS} 0 0`,
    textAlign: 'center',
    display: '-webkit-box',
    WebkitLineClamp: 2,
    WebkitBoxOrient: 'vertical',
    overflow: 'hidden',
    overflowWrap: 'anywhere',
    [MOBILE]: {
      fontSize: tokens.fontSizeBase600,
      lineHeight: tokens.lineHeightBase600,
      WebkitLineClamp: 3,
    },
  },
  chip: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalM}`,
    borderRadius: tokens.borderRadiusCircular,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    backgroundColor: tokens.colorNeutralBackground2,
    boxShadow: tokens.shadow4,
    color: tokens.colorNeutralForeground1,
    '& svg': {
      color: tokens.colorBrandForeground1,
    },
  },
  heroDescription: {
    margin: 0,
    maxWidth: '640px',
    whiteSpace: 'pre-wrap',
    color: tokens.colorNeutralForeground2,
  },
  clamped: {
    display: '-webkit-box',
    WebkitLineClamp: 3,
    WebkitBoxOrient: 'vertical',
    overflow: 'hidden',
  },
  picker: {
    width: '100%',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: tokens.spacingVerticalL,
  },
  pickerTitle: {
    margin: 0,
  },
  search: {
    width: '360px',
    maxWidth: '100%',
    borderRadius: tokens.borderRadiusCircular,
    ...pillFocusLine(32),
  },
  inlinePassword: {
    position: 'relative',
    width: '100%',
    maxWidth: '480px',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: tokens.spacingVerticalXS,
    marginTop: tokens.spacingVerticalS,
  },
  inlinePasswordRow: {
    width: '100%',
    display: 'flex',
    // The buttons line up with the input, not with the message under it.
    alignItems: 'flex-start',
    gap: tokens.spacingHorizontalS,
    [MOBILE]: {
      flexDirection: 'column',
      alignItems: 'stretch',
    },
  },
  visuallyHidden: {
    position: 'absolute',
    width: '1px',
    height: '1px',
    margin: '-1px',
    padding: 0,
    overflow: 'hidden',
    clipPath: 'inset(50%)',
    whiteSpace: 'nowrap',
    border: 0,
  },
  inlinePasswordField: {
    flexGrow: 1,
    minWidth: 0,
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXXS,
  },
  inlinePasswordInput: {
    minWidth: 0,
    borderRadius: tokens.borderRadiusCircular,
    ...pillFocusLine(40),
  },
  inlinePasswordError: {
    minHeight: tokens.lineHeightBase200,
    color: tokens.colorPaletteRedForeground1,
  },
  floatingSearch: {
    position: 'fixed',
    left: '16px',
    right: '16px',
    bottom: 'calc(24px + env(safe-area-inset-bottom))',
    zIndex: 2,
    maxWidth: 'none',
    height: '48px',
    borderRadius: tokens.borderRadiusCircular,
    backgroundColor: tokens.colorNeutralBackground3,
    ...pillFocusLine(48),
    boxShadow: tokens.shadow28,
  },
  groupTitle: {
    margin: `${tokens.spacingVerticalS} 0 0`,
    color: tokens.colorNeutralForeground3,
    textTransform: 'uppercase',
    letterSpacing: '0.08em',
  },
  seats: {
    width: '100%',
    display: 'flex',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: `${tokens.spacingVerticalXL} ${tokens.spacingHorizontalXL}`,
    [MOBILE]: {
      display: 'grid',
      gridTemplateColumns: 'repeat(auto-fit, minmax(96px, 110px))',
      justifyContent: 'center',
      gap: `${tokens.spacingVerticalL} ${tokens.spacingHorizontalS}`,
    },
  },
  seat: {
    width: '120px',
    minWidth: 0,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: tokens.spacingVerticalXS,
    padding: tokens.spacingVerticalXS,
    border: 'none',
    borderRadius: tokens.borderRadiusLarge,
    backgroundColor: 'transparent',
    color: tokens.colorNeutralForeground1,
    fontFamily: tokens.fontFamilyBase,
    cursor: 'pointer',
    ...transition('opacity'),
    ':hover .fui-Avatar': {
      boxShadow: `0 0 0 3px ${tokens.colorNeutralBackground1}, 0 0 0 6px ${tokens.colorNeutralForeground1}`,
    },
    ...createFocusOutlineStyle(),
    [MOBILE]: {
      width: 'auto',
    },
  },
  seatAvatar: {
    borderRadius: tokens.borderRadiusCircular,
    ...transition('box-shadow'),
  },
  seatAvatarSelected: {
    boxShadow: `0 0 0 3px ${tokens.colorNeutralBackground1}, 0 0 0 6px ${tokens.colorBrandStroke1}`,
  },
  seatDimmed: {
    opacity: 0.45,
    ':hover': {
      opacity: 1,
    },
  },
  seatName: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalXS,
    maxWidth: '100%',
    marginTop: tokens.spacingVerticalXS,
    fontSize: tokens.fontSizeBase400,
    fontWeight: tokens.fontWeightSemibold,
    [MOBILE]: {
      fontSize: tokens.fontSizeBase300,
    },
  },
  seatLock: {
    flexShrink: 0,
    color: tokens.colorNeutralForeground3,
  },
  seatCaption: {
    maxWidth: '100%',
    color: tokens.colorNeutralForeground3,
  },
  truncate: {
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  moreAvatar: {
    display: 'grid',
    placeItems: 'center',
    boxSizing: 'border-box',
    width: '72px',
    height: '72px',
    borderRadius: tokens.borderRadiusCircular,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke1}`,
    backgroundColor: tokens.colorNeutralBackgroundAlpha,
    fontSize: tokens.fontSizeBase500,
    fontWeight: tokens.fontWeightSemibold,
  },
  playingNow: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    minHeight: '44px',
    padding: `0 ${tokens.spacingHorizontalL} 0 ${tokens.spacingHorizontalS}`,
    borderRadius: tokens.borderRadiusCircular,
    backgroundColor: tokens.colorNeutralBackgroundAlpha2,
  },
  playingDot: {
    width: '8px',
    height: '8px',
    borderRadius: tokens.borderRadiusCircular,
    backgroundColor: tokens.colorPaletteGreenForeground3,
  },
});
