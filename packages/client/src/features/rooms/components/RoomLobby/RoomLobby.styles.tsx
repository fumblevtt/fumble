import { createFocusOutlineStyle, makeStyles, tokens } from '@fluentui/react-components';

const CONTENT_MAX_WIDTH = '1200px';
const PAGE_GUTTER = '24px';
const PAGE_GUTTER_MOBILE = '16px';
const MOBILE = '@media (max-width: 600px)';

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
      padding: `${tokens.spacingVerticalXL} ${PAGE_GUTTER_MOBILE} 48px`,
    },
  },

  muted: {
    color: tokens.colorNeutralForeground3,
  },

  sectionHeader: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: tokens.spacingVerticalS,
    marginBottom: `calc(${tokens.spacingVerticalXXL} * -1 + ${tokens.spacingVerticalM})`,
  },
  sectionActions: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    [MOBILE]: {
      width: '100%',
    },
  },
  sectionTitle: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    margin: 0,
  },
  search: {
    width: '260px',
    [MOBILE]: {
      flexGrow: 1,
      width: 'auto',
    },
  },

  roomSection: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalM,
  },
  roomSectionHeading: {
    margin: 0,
  },
  roomSectionToggle: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    padding: `${tokens.spacingVerticalXXS} ${tokens.spacingHorizontalXS}`,
    marginLeft: `calc(${tokens.spacingHorizontalXS} * -1)`,
    border: 'none',
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: 'transparent',
    color: tokens.colorNeutralForeground2,
    font: 'inherit',
    cursor: 'pointer',
    ':hover': {
      color: tokens.colorNeutralForeground1,
      backgroundColor: tokens.colorSubtleBackgroundHover,
    },
    ...createFocusOutlineStyle(),
  },

  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))',
    gap: tokens.spacingHorizontalXL,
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
    height: '200px',
  },

  banner: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalL,
    padding: `${tokens.spacingVerticalL} ${tokens.spacingHorizontalXL}`,
    borderRadius: tokens.borderRadiusXLarge,
    backgroundColor: tokens.colorBrandBackground2,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorBrandStroke2}`,
    [MOBILE]: {
      flexWrap: 'wrap',
      padding: tokens.spacingHorizontalL,
    },
  },
  bannerIcon: {
    display: 'grid',
    placeItems: 'center',
    flexShrink: 0,
    width: '48px',
    height: '48px',
    borderRadius: tokens.borderRadiusLarge,
    backgroundColor: tokens.colorBrandBackground,
    color: tokens.colorNeutralForegroundOnBrand,
    fontSize: '24px',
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
    fontWeight: tokens.fontWeightSemibold,
  },
  bannerTitle: {
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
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
