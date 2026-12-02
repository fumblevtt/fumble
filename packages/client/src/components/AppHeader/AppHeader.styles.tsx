import { makeStyles, tokens } from '@fluentui/react-components';

/** Below this width the header keeps only icons around a centered search box. */
const NARROW = '@media (max-width: 900px)';

export const useAppHeaderStyles = makeStyles({
  header: {
    backgroundColor: tokens.colorNeutralBackground1,
    borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    zIndex: 1,
  },
  inner: {
    boxSizing: 'border-box',
    maxWidth: '1200px',
    height: '56px',
    margin: '0 auto',
    padding: '0 24px',
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalM,
    '@media (max-width: 600px)': {
      padding: '0 16px',
    },
  },
  start: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalM,
    flex: '1 1 0',
    minWidth: 0,
  },
  center: {
    display: 'flex',
    justifyContent: 'center',
    flex: '0 1 480px',
    minWidth: 0,
  },
  balanced: {
    flex: '1 1 0',
    justifyContent: 'flex-end',
  },
  // Beside a search box, the brand never shrinks under it.
  startBalanced: {
    minWidth: 'auto',
  },
  brandNameBalanced: {
    [NARROW]: {
      display: 'none',
    },
  },
  brand: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    flexShrink: 0,
    color: tokens.colorNeutralForeground1,
    textDecorationLine: 'none',
    ':hover': {
      textDecorationLine: 'none',
    },
  },
  brandMark: {
    display: 'grid',
    placeItems: 'center',
    width: '32px',
    height: '32px',
    borderRadius: tokens.borderRadiusLarge,
    backgroundColor: tokens.colorBrandBackground,
    color: tokens.colorNeutralForegroundOnBrand,
  },
  brandName: {
    '@media (max-width: 600px)': {
      display: 'none',
    },
  },
  divider: {
    flexGrow: 0,
    height: '24px',
  },
  extra: {
    minWidth: 0,
  },
  actions: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalXS,
    flexShrink: 0,
  },
  pill: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    maxWidth: '200px',
    minWidth: 0,
    height: '32px',
    padding: `0 0 0 ${tokens.spacingHorizontalM}`,
    border: 'none',
    borderRadius: tokens.borderRadiusCircular,
    backgroundColor: tokens.colorSubtleBackground,
    color: tokens.colorNeutralForeground1,
    fontFamily: tokens.fontFamilyBase,
    fontSize: tokens.fontSizeBase300,
    cursor: 'pointer',
    ':hover': {
      backgroundColor: tokens.colorSubtleBackgroundHover,
    },
    ':active': {
      backgroundColor: tokens.colorSubtleBackgroundPressed,
    },
    ':focus-visible': {
      outline: `${tokens.strokeWidthThick} solid ${tokens.colorStrokeFocus2}`,
    },
    [NARROW]: {
      padding: 0,
    },
  },
  pillName: {
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    [NARROW]: {
      display: 'none',
    },
  },
  pillAvatar: {
    flexShrink: 0,
  },
  card: {
    width: '320px',
    maxWidth: 'calc(100vw - 16px)',
    boxSizing: 'border-box',
    padding: tokens.spacingVerticalS,
  },
  cardTop: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalS}`,
  },
  cardInstance: {
    fontWeight: tokens.fontWeightSemibold,
  },
  identity: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalM,
    padding: `${tokens.spacingVerticalM} ${tokens.spacingHorizontalS}`,
  },
  identityText: {
    display: 'flex',
    flexDirection: 'column',
    minWidth: 0,
  },
  truncate: {
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  role: {
    color: tokens.colorNeutralForeground3,
  },
});
