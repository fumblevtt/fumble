import {
  createFocusOutlineStyle,
  makeStyles,
  shorthands,
  tokens,
} from '@fluentui/react-components';

const CONTENT_MAX_WIDTH = '1200px';
const PAGE_GUTTER = '24px';
const PAGE_GUTTER_MOBILE = '16px';
const FLOATING_SEARCH_SPACE = '96px';
export const MOBILE_QUERY = '(max-width: 600px)';
const MOBILE = `@media ${MOBILE_QUERY}`;
// Excludes phones, so the order of the two media rules never matters.
const TABLET = '@media (min-width: 601px) and (max-width: 900px)';
const pillFocusLine = (height: number) => ({
  '::after': {
    height: `${height / 2}px`,
    borderBottomLeftRadius: `${height / 2}px`,
    borderBottomRightRadius: `${height / 2}px`,
  },
});

export const useRoomLobbyStyles = makeStyles({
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
    maxWidth: CONTENT_MAX_WIDTH,
    margin: '0 auto',
    padding: `${tokens.spacingVerticalXXXL} ${PAGE_GUTTER} 64px`,
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXXL,
    [MOBILE]: {
      padding: `${tokens.spacingVerticalXL} ${PAGE_GUTTER_MOBILE} ${FLOATING_SEARCH_SPACE}`,
    },
  },
  layout: {
    boxSizing: 'border-box',
    maxWidth: CONTENT_MAX_WIDTH,
    margin: '0 auto',
    padding: `${tokens.spacingVerticalXXL} ${PAGE_GUTTER} 64px`,
    display: 'grid',
    // The sidebar stays beside the rooms down to phone width; only there it moves on top.
    gridTemplateColumns: '220px minmax(0, 1fr)',
    alignItems: 'start',
    gap: tokens.spacingHorizontalXXXL,
    [TABLET]: {
      gridTemplateColumns: '180px minmax(0, 1fr)',
      gap: tokens.spacingHorizontalXL,
    },
    [MOBILE]: {
      gridTemplateColumns: 'minmax(0, 1fr)',
      padding: `${tokens.spacingVerticalL} ${PAGE_GUTTER_MOBILE} ${FLOATING_SEARCH_SPACE}`,
      gap: tokens.spacingVerticalL,
    },
  },
  column: {
    minWidth: 0,
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalL,
  },

  muted: {
    color: tokens.colorNeutralForeground3,
  },

  headerSearch: {
    width: '100%',
    maxWidth: '480px',
    [MOBILE]: {
      position: 'fixed',
      left: PAGE_GUTTER_MOBILE,
      right: PAGE_GUTTER_MOBILE,
      bottom: `calc(${PAGE_GUTTER_MOBILE} + env(safe-area-inset-bottom))`,
      zIndex: 2,
      width: 'auto',
      maxWidth: 'none',
      height: '48px',
      borderRadius: tokens.borderRadiusCircular,
      backgroundColor: tokens.colorNeutralBackground1,
      boxShadow: tokens.shadow16,
      ...pillFocusLine(48),
    },
  },

  sidebar: {
    minWidth: 0,
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXL,
    [MOBILE]: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: tokens.spacingHorizontalS,
    },
  },
  filters: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXXS,
    [MOBILE]: {
      flexDirection: 'row',
      flexGrow: 1,
      minWidth: 0,
    },
  },
  filter: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacingHorizontalS,
    height: '36px',
    padding: `0 ${tokens.spacingHorizontalM}`,
    ...shorthands.borderStyle('none'),
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: 'transparent',
    color: tokens.colorNeutralForeground2,
    fontFamily: tokens.fontFamilyBase,
    fontSize: tokens.fontSizeBase300,
    textAlign: 'start',
    cursor: 'pointer',
    whiteSpace: 'nowrap',
    ':hover': {
      backgroundColor: tokens.colorSubtleBackgroundHover,
      color: tokens.colorNeutralForeground1,
    },
    ':disabled': {
      color: tokens.colorNeutralForegroundDisabled,
      backgroundColor: 'transparent',
      cursor: 'default',
    },
    ...createFocusOutlineStyle(),
    [MOBILE]: {
      flex: '1 1 0',
      minWidth: 0,
      justifyContent: 'center',
      gap: tokens.spacingHorizontalXS,
      padding: `0 ${tokens.spacingHorizontalS}`,
    },
  },
  filterLabel: {
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
  },
  headerActions: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
  },
  filterActive: {
    backgroundColor: tokens.colorBrandBackground2,
    color: tokens.colorBrandForeground2,
    fontWeight: tokens.fontWeightSemibold,
    ':hover': {
      backgroundColor: tokens.colorBrandBackground2Hover,
      color: tokens.colorBrandForeground2,
    },
  },
  filterCount: {
    fontSize: tokens.fontSizeBase200,
    color: 'inherit',
    opacity: 0.8,
  },
  agenda: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXXS,
    [MOBILE]: {
      display: 'none',
    },
  },
  agendaTitle: {
    margin: `0 0 ${tokens.spacingVerticalXS}`,
    padding: `0 ${tokens.spacingHorizontalM}`,
    color: tokens.colorNeutralForeground3,
    textTransform: 'uppercase',
    letterSpacing: '0.06em',
  },
  agendaItem: {
    display: 'flex',
    flexDirection: 'column',
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalM}`,
    borderRadius: tokens.borderRadiusMedium,
    color: tokens.colorNeutralForeground1,
    textDecorationLine: 'none',
    ':hover': {
      backgroundColor: tokens.colorSubtleBackgroundHover,
    },
    ...createFocusOutlineStyle(),
  },
  agendaWhen: {
    color: tokens.colorBrandForeground1,
    fontWeight: tokens.fontWeightSemibold,
  },
  agendaName: {
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },

  contentHeader: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacingHorizontalM,
    marginTop: tokens.spacingVerticalS,
  },

  toolbar: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalM,
    marginBottom: `calc(${tokens.spacingVerticalXXL} * -1 + ${tokens.spacingVerticalL})`,
  },
  titleRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacingHorizontalM,
  },
  sectionTitle: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    margin: 0,
  },
  filterRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacingHorizontalM,
    minHeight: '44px',
    paddingBottom: tokens.spacingVerticalXS,
    borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
  },
  search: {
    width: '260px',
    flexShrink: 0,
    [MOBILE]: {
      position: 'fixed',
      left: PAGE_GUTTER_MOBILE,
      right: PAGE_GUTTER_MOBILE,
      bottom: `calc(${PAGE_GUTTER_MOBILE} + env(safe-area-inset-bottom))`,
      zIndex: 2,
      width: 'auto',
      maxWidth: 'none',
      height: '44px',
      borderRadius: tokens.borderRadiusCircular,
      boxShadow: tokens.shadow16,
      ...pillFocusLine(44),
    },
  },
  searchEnd: {
    marginLeft: 'auto',
  },

  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
    gap: tokens.spacingHorizontalL,
    [MOBILE]: {
      gridTemplateColumns: '1fr',
      gap: tokens.spacingVerticalL,
    },
  },
  skeletonCard: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalS,
    padding: tokens.spacingHorizontalM,
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground1,
  },
  skeletonCover: {
    width: '100%',
    height: 'auto',
    aspectRatio: '16 / 9',
  },

  banner: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalXL,
    padding: tokens.spacingHorizontalM,
    borderRadius: tokens.borderRadiusXLarge,
    backgroundColor: tokens.colorNeutralBackground1,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    color: tokens.colorNeutralForeground1,
    textDecorationLine: 'none',
    transitionProperty: 'background-color, border-color',
    transitionDuration: tokens.durationFaster,
    ':hover': {
      backgroundColor: tokens.colorNeutralBackground1Hover,
      border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke1Hover}`,
    },
    ':active': {
      backgroundColor: tokens.colorNeutralBackground1Pressed,
    },
    ...createFocusOutlineStyle(),
  },
  bannerCover: {
    width: '200px',
    flexShrink: 0,
    borderRadius: tokens.borderRadiusLarge,
    [TABLET]: {
      width: '128px',
    },
    [MOBILE]: {
      display: 'none',
    },
  },
  bannerText: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXXS,
    flexGrow: 1,
    minWidth: 0,
  },
  bannerEyebrow: {
    color: tokens.colorBrandForeground2,
    textTransform: 'uppercase',
    letterSpacing: '0.06em',
  },
  bannerTitle: {
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  bannerChevron: {
    flexShrink: 0,
    marginRight: tokens.spacingHorizontalS,
    color: tokens.colorNeutralForeground3,
    [MOBILE]: {
      display: 'none',
    },
  },

  empty: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    textAlign: 'center',
    gap: tokens.spacingVerticalM,
    padding: `64px ${tokens.spacingHorizontalXL}`,
    borderRadius: tokens.borderRadiusXLarge,
    border: `${tokens.strokeWidthThin} dashed ${tokens.colorNeutralStroke1}`,
    backgroundColor: tokens.colorNeutralBackground1,
  },
  emptyIcon: {
    display: 'grid',
    placeItems: 'center',
    width: '64px',
    height: '64px',
    borderRadius: tokens.borderRadiusCircular,
    backgroundColor: tokens.colorBrandBackground2,
    color: tokens.colorBrandForeground2,
    fontSize: '32px',
  },
  emptyText: {
    maxWidth: '380px',
  },
});
